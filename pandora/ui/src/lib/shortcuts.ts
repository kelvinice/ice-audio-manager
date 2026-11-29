/**
 * In-app keyboard shortcuts (plan F6). Read from the app window's own `keydown` only, never a global hook (project
 * rule). Typing in a field, a focused slider or button (which use these keys themselves) and open dialogs win over a
 * shortcut. Alt+←/→ stays Back / Forward and Ctrl+K, Ctrl+L and / stay "search" (`App.svelte`, `TitleBar.svelte`).
 */

export type ShortcutAction =
  | "playPause"
  | "seekBack"
  | "seekForward"
  | "previous"
  | "next"
  | "volumeUp"
  | "volumeDown"
  | "mute"
  | "like"
  | "nowPlaying"
  | "help";

/** How far ← / → seek, and ↑ / ↓ change the volume. */
export const SEEK_STEP_MS = 5_000;
export const VOLUME_STEP = 0.05;

/** For the "?" sheet, in the order shown. */
export const SHORTCUT_LIST: { keys: string[]; label: string }[] = [
  { keys: ["Space"], label: "Play / pause" },
  { keys: ["←", "→"], label: "Back / forward 5 seconds" },
  { keys: ["Ctrl", "←", "→"], label: "Previous / next song" },
  { keys: ["Ctrl", "↑", "↓"], label: "Volume up / down" },
  { keys: ["M"], label: "Mute" },
  { keys: ["L"], label: "Like the playing song" },
  { keys: ["N"], label: "Open Now Playing" },
  { keys: ["Ctrl", "K"], label: "Search" },
  { keys: ["Alt", "←", "→"], label: "Back / forward a page" },
  { keys: ["?"], label: "This list" },
];

export interface KeyLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  repeat: boolean;
}

/** Just what `ownsKeys` reads, so tests can pass plain objects. */
export interface TargetLike {
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
}

/** Elements that use these keys themselves: text fields, selects, sliders, and buttons (Space clicks them). */
export function ownsKeys(target: TargetLike | null, key: string): boolean {
  if (!target || typeof target.tagName !== "string") return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName.toUpperCase();
  const role = target.getAttribute?.("role") ?? "";
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (role === "slider" || role === "textbox" || role === "combobox" || role === "tab") return true;
  return key === " " && (tag === "BUTTON" || role === "button" || role === "radio" || role === "menuitem");
}

/** The action for a key press, or null when it isn't a shortcut here. */
export function shortcutFor(e: KeyLike, target: TargetLike | null, dialogOpen: boolean): ShortcutAction | null {
  if (e.altKey || e.metaKey || dialogOpen || ownsKeys(target, e.key)) return null;
  const ctrl = e.ctrlKey;
  switch (e.key) {
    case " ":
      return ctrl || e.repeat ? null : "playPause";
    case "ArrowLeft":
      return ctrl ? "previous" : "seekBack";
    case "ArrowRight":
      return ctrl ? "next" : "seekForward";
    case "ArrowUp":
      return ctrl ? "volumeUp" : null;
    case "ArrowDown":
      return ctrl ? "volumeDown" : null;
  }
  if (ctrl || e.repeat) return null;
  switch (e.key.toLowerCase()) {
    case "m":
      return "mute";
    case "l":
      return "like";
    case "n":
      return "nowPlaying";
    case "?":
      return "help";
  }
  return null;
}
