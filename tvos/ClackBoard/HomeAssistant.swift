// Port of src/ha.ts: Home Assistant WebSocket API client. The board connects out to HA and
// watches one entity, because TV app platforms can open connections but cannot reliably accept them.
import Foundation

enum HAStatus { case connecting, connected, authFailed, disconnected }

final class HomeAssistant {
  private let url: URL
  private let token: String
  private let entityId: String
  private let onMessage: (String) -> Void
  private let onCommand: ([String: Any]) -> Void
  private let onStatus: (HAStatus) -> Void
  private let session = URLSession(configuration: .default)
  private var ws: URLSessionWebSocketTask?
  private var nextId = 1
  private var retry = 1.0
  private var ping: Timer?
  private var statesId = 0
  private var triggerId = 0
  private var commandsId = 0

  /// Callbacks run on the main queue.
  init?(url: String, token: String, entityId: String,
        onMessage: @escaping (String) -> Void, onCommand: @escaping ([String: Any]) -> Void,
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
      statesId = send(["type": "get_states"])
      triggerId = send(["type": "subscribe_trigger",
                        "trigger": ["platform": "state", "entity_id": entityId]])
      // Commands (timers) arrive as clackboard_timer events fired from HA scripts or automations.
      // HA lets only admin users subscribe to custom events; without admin, timers just never arrive.
      commandsId = send(["type": "subscribe_events", "event_type": "clackboard_timer"])
      ping?.invalidate()
      ping = Timer.scheduledTimer(withTimeInterval: 30, repeats: true) { [weak self] _ in
        self?.send(["type": "ping"])
      }
    case "result":
      if msg["id"] as? Int == statesId, msg["success"] as? Bool == true,
         let states = msg["result"] as? [[String: Any]],
         let st = states.first(where: { $0["entity_id"] as? String == entityId }) {
        deliver(st["state"] as? String)
      }
    case "event":
      let ev = msg["event"] as? [String: Any]
      if msg["id"] as? Int == triggerId {
        let vars = ev?["variables"] as? [String: Any]
        let trig = vars?["trigger"] as? [String: Any]
        let to = trig?["to_state"] as? [String: Any]
        deliver(to?["state"] as? String)
      } else if msg["id"] as? Int == commandsId, let data = ev?["data"] as? [String: Any] {
        onCommand(data)
      }
    default:
      break
    }
  }

  private func deliver(_ state: String?) {
    if let state, !state.isEmpty, state != "unknown", state != "unavailable" { onMessage(state) }
  }
}
