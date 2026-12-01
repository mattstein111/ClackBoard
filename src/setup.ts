// Setup screen: Home Assistant address, token and entity, entered with the TV remote
// (or a phone keyboard) and saved in localStorage on the TV.
import { testConnection } from "./ha";
import { isSpeed, isStyle, Speed, SPEEDS, Style, STYLES } from "./transitions";

export interface Settings {
  haUrl: string;
  token: string;
  entity: string;
}

export const DEFAULT_ENTITY = "input_text.clackboard_message";
const KEY = "clackboard.settings";
const LOOK_KEY = "clackboard.look";

export interface Look {
  transition: Style;
  speed: Speed;
}

// Tizen remote and IME key codes.
const KEY_BACK = 10009;
const KEY_IME_DONE = 65376;

export function loadSettings(): Partial<Settings> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    return {};
  }
}

export function loadLook(): Look {
  let l: Partial<Look> = {};
  try {
    l = JSON.parse(localStorage.getItem(LOOK_KEY) || "{}");
  } catch {}
  return { transition: isStyle(l.transition) ? l.transition : "classic", speed: isSpeed(l.speed) ? l.speed : "normal" };
}

function saveLook(l: Look): void {
  try {
    localStorage.setItem(LOOK_KEY, JSON.stringify(l));
  } catch {}
}

const title = (s: string) => s[0].toUpperCase() + s.slice(1);
const cycle = <T>(list: readonly T[], cur: T, step: number) =>
  list[(list.indexOf(cur) + step + list.length) % list.length];

function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
}

export function normaliseUrl(url: string): string {
  url = url.trim().replace(/\/+$/, "");
  return url && !/^https?:\/\//i.test(url) ? `http://${url}` : url;
}

export class Setup {
  isOpen = false;
  private el = document.getElementById("setup")!;
  private url = document.getElementById("ha-url") as HTMLInputElement;
  private token = document.getElementById("ha-token") as HTMLInputElement;
  private entity = document.getElementById("ha-entity") as HTMLInputElement;
  private button = document.getElementById("connect") as HTMLButtonElement;
  private transition = document.getElementById("transition") as HTMLButtonElement;
  private speed = document.getElementById("speed") as HTMLButtonElement;
  look = loadLook();
  private msg = document.getElementById("setup-msg")!;
  private canCancel = false;
  private busy = false;

  constructor(private onSave: (s: Settings) => void) {
    this.button.addEventListener("click", () => this.submit());
    // Transition and speed apply straight away, without reconnecting; OK or a tap cycles them.
    this.transition.addEventListener("click", () => this.change("transition", 1));
    this.speed.addEventListener("click", () => this.change("speed", 1));
    this.showLook();
    // A tap outside the panel closes it; stopPropagation keeps the board's tap handler from reopening it.
    this.el.addEventListener("click", (e) => {
      if (e.target !== this.el || !this.canCancel) return;
      e.stopPropagation();
      this.hide();
    });
  }

  show(s: Partial<Settings>, error = "", canCancel = false): void {
    this.url.value = s.haUrl ?? "";
    this.token.value = s.token ?? "";
    this.entity.value = s.entity || DEFAULT_ENTITY;
    this.msg.textContent = error;
    this.canCancel = canCancel;
    this.el.hidden = false;
    this.isOpen = true;
    const empty = [this.url, this.token].find((f) => !f.value);
    (empty ?? this.button).focus();
  }

  private change(which: keyof Look, step: number): void {
    if (which === "transition") this.look.transition = cycle(STYLES, this.look.transition, step);
    else this.look.speed = cycle(SPEEDS, this.look.speed, step);
    saveLook(this.look);
    this.showLook();
  }

  private showLook(): void {
    this.transition.textContent = `Transition: ${title(this.look.transition)}`;
    this.speed.textContent = `Speed: ${title(this.look.speed)}`;
  }

  hide(): void {
    this.el.hidden = true;
    this.isOpen = false;
    (document.activeElement as HTMLElement | null)?.blur();
  }

  // Up/down move between fields because TV browsers have no Tab key; left/right and OK keep
  // their defaults so the caret and the on-screen keyboard still work.
  key(e: KeyboardEvent): void {
    const items: HTMLElement[] = [this.url, this.token, this.entity, this.transition, this.speed, this.button];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const lookKey = i === 3 ? "transition" : i === 4 ? "speed" : null;
    if (lookKey && (e.keyCode === 37 || e.keyCode === 39)) {
      this.change(lookKey, e.keyCode === 39 ? 1 : -1);
      e.preventDefault();
    } else if (e.keyCode === 40 || e.keyCode === KEY_IME_DONE) {
      items[Math.min(i + 1, items.length - 1)].focus();
      e.preventDefault();
    } else if (e.keyCode === 38) {
      items[Math.max(i - 1, 0)].focus();
      e.preventDefault();
    } else if ((e.keyCode === 27 || e.keyCode === KEY_BACK) && this.canCancel) {
      this.hide();
      e.preventDefault();
    }
  }

  private async submit(): Promise<void> {
    if (this.busy) return;
    const s: Settings = {
      haUrl: normaliseUrl(this.url.value),
      token: this.token.value.trim(),
      entity: this.entity.value.trim() || DEFAULT_ENTITY,
    };
    if (!s.haUrl) return this.fail("Enter your Home Assistant address.", this.url);
    if (!s.token) return this.fail("Enter a long-lived access token.", this.token);
    this.busy = true;
    this.msg.textContent = "Connecting...";
    const err = await testConnection(s.haUrl, s.token, s.entity);
    this.busy = false;
    if (err) return this.fail(err, this.button);
    saveSettings(s);
    this.hide();
    this.onSave(s);
  }

  private fail(text: string, focus: HTMLElement): void {
    this.msg.textContent = text;
    focus.focus();
  }
}
