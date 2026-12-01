// Port of src/ha.ts: Home Assistant WebSocket API client. The board connects out to HA and
// watches one entity, because TV app platforms can open connections but cannot reliably accept them.
import Foundation

enum HAStatus { case connecting, connected, authFailed, disconnected }
/// Timer kept by the ClackBoard integration: when it ends (epoch seconds), or seconds left while paused.
struct HATimer { let endsAt: Double; let paused: Double? }

final class HomeAssistant {
  private let url: URL
  private let token: String
  private let entityId: String
  private let onMessage: (String) -> Void
  private let onCommand: ([String: Any]) -> Void
  private let onTimer: (HATimer?) -> Void
  private var attrs: [String: Any] = [:]
  private let onStatus: (HAStatus) -> Void
  private let session = URLSession(configuration: .default)
  private var ws: URLSessionWebSocketTask?
  private var nextId = 1
  private var retry = 1.0
  private var ping: Timer?
  private var entitiesId = 0
  private var commandsId = 0

  /// Callbacks run on the main queue.
  init?(url: String, token: String, entityId: String,
        onMessage: @escaping (String) -> Void, onCommand: @escaping ([String: Any]) -> Void,
        onTimer: @escaping (HATimer?) -> Void,
        onStatus: @escaping (HAStatus) -> Void = { _ in }) {
    var s = url.trimmingCharacters(in: .whitespaces)
    if s.hasPrefix("http") { s = "ws" + s.dropFirst(4) }
    while s.hasSuffix("/") { s.removeLast() }
    guard let u = URL(string: s + "/api/websocket") else { return nil }
    self.url = u
    self.token = token
    self.entityId = entityId
    self.onMessage = onMessage
    self.onCommand = onCommand
    self.onTimer = onTimer
    self.onStatus = onStatus
    connect()
  }

  private func connect() {
    onStatus(.connecting)
    let task = session.webSocketTask(with: url)
    ws = task
    task.resume()
    receive(task)
  }

  private func receive(_ task: URLSessionWebSocketTask) {
    task.receive { [weak self] result in
      DispatchQueue.main.async {
        guard let self, self.ws === task else { return }
        switch result {
        case .success(.string(let text)):
          if let data = text.data(using: .utf8),
             let msg = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
            self.handle(msg)
          }
          if self.ws === task { self.receive(task) }
        case .success:
          self.receive(task)
        case .failure:
          self.closed(task)
        }
      }
    }
  }

  private func closed(_ task: URLSessionWebSocketTask) {
    ping?.invalidate()
    task.cancel(with: .goingAway, reason: nil)
    guard ws === task else { return }
    onStatus(.disconnected)
    DispatchQueue.main.asyncAfter(deadline: .now() + retry) { [weak self] in
      guard let self, self.ws === task else { return }
      self.connect()
    }
    retry = min(retry * 2, 60)
  }

  private func sendRaw(_ msg: [String: Any]) {
    guard let task = ws, let data = try? JSONSerialization.data(withJSONObject: msg),
          let text = String(data: data, encoding: .utf8) else { return }
    task.send(.string(text)) { _ in }
  }

  @discardableResult
  private func send(_ msg: [String: Any]) -> Int {
    let id = nextId
    nextId += 1
    sendRaw(msg.merging(["id": id]) { a, _ in a })
    return id
  }

  private func handle(_ msg: [String: Any]) {
    switch msg["type"] as? String {
    case "auth_required":
      sendRaw(["type": "auth", "access_token": token])
    case "auth_invalid":
      onStatus(.authFailed)
      let task = ws
      ws = nil // stop reconnecting with a bad token
      task?.cancel(with: .goingAway, reason: nil)
    case "auth_ok":
      retry = 1
      onStatus(.connected)
      // subscribe_entities sends the current state first, then changes, and works for non-admin
      // users (subscribe_trigger is admin-only).
      entitiesId = send(["type": "subscribe_entities", "entity_ids": [entityId]])
      // Commands (timers) arrive as clackboard_timer events fired from HA scripts or automations.
      // HA lets only admin users subscribe to custom events; without admin, timers just never arrive.
      commandsId = send(["type": "subscribe_events", "event_type": "clackboard_timer"])
      ping?.invalidate()
      ping = Timer.scheduledTimer(withTimeInterval: 30, repeats: true) { [weak self] _ in
        self?.send(["type": "ping"])
      }
    case "event":
      let ev = msg["event"] as? [String: Any]
      if msg["id"] as? Int == entitiesId {
        // "a" carries the full state on subscribe; "c" carries diffs: "+" what changed, "-" removed attributes.
        let added = (ev?["a"] as? [String: Any])?[entityId] as? [String: Any]
        let diff = (ev?["c"] as? [String: Any])?[entityId] as? [String: Any]
        if let added {
          attrs = added["a"] as? [String: Any] ?? [:]
          entity(added["s"] as? String, attrs)
        } else if let diff {
          let plus = diff["+"] as? [String: Any]
          for k in ((diff["-"] as? [String: Any])?["a"] as? [String]) ?? [] { attrs.removeValue(forKey: k) }
          let changed = plus?["a"] as? [String: Any] ?? [:]
          attrs.merge(changed) { _, new in new }
          entity(plus?["s"] as? String, changed)
        }
      } else if msg["id"] as? Int == commandsId, let data = ev?["data"] as? [String: Any] {
        onCommand(data)
      }
    default:
      break
    }
  }

  // The ClackBoard integration's sensor carries the message and timer in attributes (no 255-character
  // limit, and an empty message means a blank board); a text helper carries the message as its state.
  private func entity(_ state: String?, _ changed: [String: Any]) {
    if attrs["message"] != nil {
      if let m = changed["message"] { onMessage(m is NSNull ? "" : jsString(m)) }
      if let t = changed["timer"] { onTimer(Self.timer(t)) }
    } else {
      deliver(state)
    }
  }

  private static func timer(_ v: Any) -> HATimer? {
    guard let t = v as? [String: Any] else { return nil }
    let paused = t["paused"].flatMap { $0 is NSNull ? nil : jsNumber($0) }
    return HATimer(endsAt: jsNumber(t["ends_at"] ?? NSNull()), paused: paused)
  }

  private func deliver(_ state: String?) {
    if let state, !state.isEmpty, state != "unknown", state != "unavailable" { onMessage(state) }
  }
}
