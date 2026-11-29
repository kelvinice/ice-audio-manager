import type { PlayerState } from "./audio";
import { resolveArtworkUrl } from "./theme";
import type { PandoraTheme } from "./types";

/**
 * What the mini player (`MiniPlayer.svelte`, its own window) shows, sent by the main window (`lib/miniBridge.ts`) on
 * `mini://state/v1`. Kept small: no queue, no lyrics.
 */
export interface MiniState {
  hasTrack: boolean;
  title: string;
  artist: string;
  /** Already resolved to a loadable URL (proxy or data URL). */
  artworkUrl: string | null;
  playing: boolean;
  liked: boolean;
  positionMs: number;
  durationMs: number;
  theme: PandoraTheme;
}

/** What the mini player asks the main window for, on `mini://command/v1`. */
export type MiniCommand = { action: "playPause" | "previous" | "next" | "like" | "showMain" };

/** Position updates go out at most this often; anything else at once. */
export const MINI_POSITION_EVERY_MS = 500;

export function toMiniState(
  st: Pick<PlayerState, "currentTrack" | "playing" | "currentTimeMs" | "durationMs">,
  likedIds: ReadonlySet<string>,
  theme: PandoraTheme,
  proxyPort: number,
): MiniState {
  const t = st.currentTrack;
  return {
    hasTrack: t !== null,
    title: t?.title ?? "",
    artist: t?.artist ?? "",
    artworkUrl: t ? resolveArtworkUrl(t.artworkUrl, proxyPort) : null,
    playing: st.playing,
    liked: t ? likedIds.has(t.id) : false,
    positionMs: st.currentTimeMs,
    durationMs: st.durationMs,
    theme,
  };
}

/** Whether `next` is worth sending after `prev` (sent at `lastSentMs`): any change but the clock, or the clock 2×/s. */
export function shouldSend(prev: MiniState | null, next: MiniState, lastSentMs: number, nowMs: number): boolean {
  if (!prev) return true;
  const keys = Object.keys(next) as (keyof MiniState)[];
  const changed = keys.filter((k) => prev[k] !== next[k]);
  if (changed.length === 0) return false;
  if (changed.every((k) => k === "positionMs")) return nowMs - lastSentMs >= MINI_POSITION_EVERY_MS;
  return true;
}

/** The progress bar's fill, 0–1. */
export function progress(state: Pick<MiniState, "positionMs" | "durationMs">): number {
  return state.durationMs > 0 ? Math.max(0, Math.min(1, state.positionMs / state.durationMs)) : 0;
}
