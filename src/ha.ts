// Home Assistant WebSocket API client. The board connects out to HA and watches one entity,
// because TV app platforms can open connections but cannot reliably accept them.

export type Status = "connecting" | "connected" | "auth_failed" | "disconnected";

export class HomeAssistant {
  private ws: WebSocket | null = null;
  private nextId = 1;
  private retryMs = 1000;
  private ping: number | undefined;

  constructor(
    private url: string,
    private token: string,
    private entityId: string,
    private onMessage: (text: string) => void,
    private onStatus: (s: Status) => void = () => {},
  ) {
    this.connect();
  }

  private connect(): void {
    const wsUrl = this.url.replace(/^http/, "ws").replace(/\/$/, "") + "/api/websocket";
    this.onStatus("connecting");
    const ws = new WebSocket(wsUrl);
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
        }
        break;
    }
  }

  private deliver(state: string | undefined): void {
    if (state && state !== "unknown" && state !== "unavailable") this.onMessage(state);
  }
}
