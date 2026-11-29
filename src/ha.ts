// Home Assistant WebSocket API client. The board connects out to HA and watches one entity,
// because TV app platforms can open connections but cannot reliably accept them.

export type Status = "connecting" | "connected" | "auth_failed" | "disconnected";

function wsUrl(url: string): string {
  return url.replace(/^http/, "ws").replace(/\/$/, "") + "/api/websocket";
}

export class HomeAssistant {
  private ws: WebSocket | null = null;
  private nextId = 1;
  private retryMs = 1000;
  private ping: number | undefined;
  private stopped = false;

  constructor(
    private url: string,
    private token: string,
    private entityId: string,
    private onMessage: (text: string) => void,
    private onCommand: (data: Record<string, unknown>) => void,
    private onStatus: (s: Status) => void = () => {},
  ) {
    this.connect();
  }

  close(): void {
    this.stopped = true;
    window.clearInterval(this.ping);
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }

  private connect(): void {
    if (this.stopped) return;
    this.onStatus("connecting");
    const ws = new WebSocket(wsUrl(this.url));
    this.ws = ws;
    ws.onmessage = (ev) => this.handle(JSON.parse(ev.data as string));
    ws.onclose = () => {
      window.clearInterval(this.ping);
      if (this.ws !== ws) return;
      this.onStatus("disconnected");
      window.setTimeout(() => this.connect(), this.retryMs);
      this.retryMs = Math.min(this.retryMs * 2, 60000);
    };
  }

  private send(msg: Record<string, unknown>): number {
    const id = this.nextId++;
    this.ws?.send(JSON.stringify({ id, ...msg }));
    return id;
  }

  private statesId = 0;
  private triggerId = 0;
  private commandsId = 0;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private handle(msg: any): void {
    switch (msg.type) {
      case "auth_required":
        this.ws?.send(JSON.stringify({ type: "auth", access_token: this.token }));
        break;
      case "auth_invalid":
        this.onStatus("auth_failed");
        this.ws = null; // stop reconnecting with a bad token
        break;
      case "auth_ok":
        this.retryMs = 1000;
        this.onStatus("connected");
        this.statesId = this.send({ type: "get_states" });
        this.triggerId = this.send({
          type: "subscribe_trigger",
          trigger: { platform: "state", entity_id: this.entityId },
        });
        // Commands (timers) arrive as clackboard_timer events fired from HA scripts or automations.
        // HA lets only admin users subscribe to custom events; without admin, timers just never arrive.
        this.commandsId = this.send({ type: "subscribe_events", event_type: "clackboard_timer" });
        this.ping = window.setInterval(() => this.send({ type: "ping" }), 30000);
        break;
      case "result":
        if (msg.id === this.statesId && msg.success) {
          const st = (msg.result as { entity_id: string; state: string }[])
            .find((s) => s.entity_id === this.entityId);
          if (st) this.deliver(st.state);
        }
        break;
      case "event":
        if (msg.id === this.triggerId) {
          this.deliver(msg.event?.variables?.trigger?.to_state?.state);
        } else if (msg.id === this.commandsId && msg.event?.data) {
          this.onCommand(msg.event.data);
        }
        break;
    }
  }

  private deliver(state: string | undefined): void {
    if (state && state !== "unknown" && state !== "unavailable") this.onMessage(state);
  }
}

// One-shot check for the setup screen. Resolves to null when the token works and the
// entity exists, otherwise to a message for the user.
export function testConnection(url: string, token: string, entityId: string): Promise<string | null> {
  return new Promise((resolve) => {
    let ws: WebSocket | undefined;
    const done = (err: string | null) => {
      window.clearTimeout(timer);
      if (ws) ws.onclose = ws.onerror = null;
      ws?.close();
      resolve(err);
    };
    const timer = window.setTimeout(() => done("Home Assistant did not answer. Check the address."), 10000);
    try {
      ws = new WebSocket(wsUrl(url));
    } catch {
      return done("That address is not valid.");
    }
    ws.onerror = ws.onclose = () => done("Could not reach Home Assistant at that address.");
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data as string);
      if (m.type === "auth_required") ws!.send(JSON.stringify({ type: "auth", access_token: token }));
      else if (m.type === "auth_invalid") done("Home Assistant rejected the token.");
      else if (m.type === "auth_ok") ws!.send(JSON.stringify({ id: 1, type: "get_states" }));
      else if (m.type === "result" && m.id === 1) {
        const found = m.success && (m.result as { entity_id: string }[]).some((s) => s.entity_id === entityId);
        done(found ? null : `Connected, but ${entityId} does not exist in Home Assistant.`);
      }
    };
  });
}
