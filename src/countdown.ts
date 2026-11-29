// Live countdown for a Home Assistant timer helper. HA reports only when a timer starts,
// pauses, resumes or ends, so the board works out the remaining seconds itself from
// `finishes_at`. That relies on the TV clock being roughly right, which network time gives us.
import type { EntityState } from "./ha";

const DONE_MS = 30000; // how long "TIME'S UP" stays before the message returns

function seconds(hms: string | undefined): number {
  return (hms ?? "0").split(":").reduce((acc, part) => acc * 60 + (parseFloat(part) || 0), 0);
}

export function format(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n: number) => (n < 10 ? "0" : "") + n;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export class Countdown {
  private endsAt = 0;
  private paused: number | null = null;
  private running = false;
  private doneUntil = 0;

  update(st: EntityState, now = Date.now()): void {
    if (st.state === "active" && st.attributes.finishes_at) {
      this.endsAt = Date.parse(st.attributes.finishes_at);
      this.paused = null;
      this.running = true;
    } else if (st.state === "paused") {
      this.paused = Math.ceil(seconds(st.attributes.remaining));
      this.running = true;
    } else {
      // Idle covers both finishing and cancelling; only a timer that ran out says so.
      const finished = this.running && this.paused === null && now >= this.endsAt - 2000;
      this.doneUntil = finished ? now + DONE_MS : 0;
      this.running = false;
      this.paused = null;
    }
  }

  /** What the board should show for the timer right now, or null to show the message. */
  text(now = Date.now()): string | null {
    if (this.paused !== null) return `TIMER PAUSED\n${format(this.paused)}`;
    if (this.running) return `TIMER\n${format(Math.max(0, Math.ceil((this.endsAt - now) / 1000)))}`;
    if (now < this.doneUntil) return "TIME'S UP";
    return null;
  }
}
