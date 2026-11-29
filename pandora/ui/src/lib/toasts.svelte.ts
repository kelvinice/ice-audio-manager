/**
 * Toasts: short notes at the bottom of the window ("Saved …", "Couldn't download …"). Kinds set the icon, the colour
 * and how long a toast stays: errors stay longer, and every toast waits while the pointer is on it. At most
 * `MAX_TOASTS` show; a toast with a `key` (e.g. download progress) replaces the one with the same key instead of
 * stacking. Timers are one-shot and end with the toast.
 */

export type ToastKind = "info" | "success" | "error";

export interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
  key: string | null;
  /** Fading out; removed right after. */
  leaving: boolean;
}

export interface ToastOptions {
  kind?: ToastKind;
  /** Replaces a showing toast with the same key (progress). */
  key?: string;
}

/** How long each kind stays, in ms. */
export const TOAST_MS: Record<ToastKind, number> = { info: 3_500, success: 3_500, error: 7_000 };
export const MAX_TOASTS = 3;
/** The fade-out before a toast is removed (matches `Toaster.svelte`). */
export const LEAVE_MS = 160;

interface Clock {
  timer: ReturnType<typeof setTimeout> | null;
  /** Time left when paused, or the full time before it starts. */
  remaining: number;
  startedAt: number;
}

export class Toasts {
  items = $state<Toast[]>([]);
  private nextId = 1;
  private clocks = new Map<number, Clock>();

  show(message: string, options: ToastOptions = {}): number {
    const kind = options.kind ?? "info";
    const key = options.key ?? null;
    const existing = key ? this.items.find((t) => t.key === key && !t.leaving) : undefined;
    if (existing) {
      this.items = this.items.map((t) => (t.id === existing.id ? { ...t, message, kind } : t));
      this.restart(existing.id, TOAST_MS[kind]);
      return existing.id;
    }
    const toast: Toast = { id: this.nextId++, kind, message, key, leaving: false };
    this.items = [...this.items, toast];
    const showing = this.items.filter((t) => !t.leaving);
    for (const old of showing.slice(0, Math.max(0, showing.length - MAX_TOASTS))) this.dismiss(old.id);
    this.restart(toast.id, TOAST_MS[kind]);
    return toast.id;
  }

  /** Fades a toast out, then removes it. */
  dismiss(id: number): void {
    const clock = this.clocks.get(id);
    if (clock?.timer) clearTimeout(clock.timer);
    this.clocks.delete(id);
    if (!this.items.some((t) => t.id === id && !t.leaving)) return;
    this.items = this.items.map((t) => (t.id === id ? { ...t, leaving: true } : t));
    setTimeout(() => (this.items = this.items.filter((t) => t.id !== id)), LEAVE_MS);
  }

  /** The pointer is on it (or it has focus): hold its timer. */
  pause(id: number): void {
    const clock = this.clocks.get(id);
    if (!clock?.timer) return;
    clearTimeout(clock.timer);
    clock.timer = null;
    clock.remaining = Math.max(0, clock.remaining - (Date.now() - clock.startedAt));
  }

  resume(id: number): void {
    const clock = this.clocks.get(id);
    if (!clock || clock.timer) return;
    this.restart(id, Math.max(1_000, clock.remaining));
  }

  private restart(id: number, ms: number): void {
    const old = this.clocks.get(id);
    if (old?.timer) clearTimeout(old.timer);
    this.clocks.set(id, { timer: setTimeout(() => this.dismiss(id), ms), remaining: ms, startedAt: Date.now() });
  }
}

/** The app's toasts (`Toaster.svelte` shows them). */
export const toasts = new Toasts();
