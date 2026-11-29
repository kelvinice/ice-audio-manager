import { get } from "svelte/store";
import { audioEngine, playerStore } from "./audio";
import { SEEK_STEP_MS, shortcutFor, VOLUME_STEP, type ShortcutAction, type TargetLike } from "./shortcuts";
import type { Track } from "./types";

/** What a shortcut needs from the app shell beyond the player. */
export interface ShortcutHost {
  toggleLike: (track: Track) => void;
  toggleNowPlaying: () => void;
  showHelp: () => void;
}

function run(action: ShortcutAction, host: ShortcutHost): void {
  const st = get(playerStore);
  switch (action) {
    case "playPause":
      void audioEngine.togglePlayPause();
      return;
    case "seekBack":
    case "seekForward": {
      const step = action === "seekBack" ? -SEEK_STEP_MS : SEEK_STEP_MS;
      const end = st.durationMs > 0 ? st.durationMs - 500 : Number.POSITIVE_INFINITY;
      audioEngine.seekMs(Math.max(0, Math.min(end, st.currentTimeMs + step)));
      return;
    }
    case "previous":
      void audioEngine.previous();
      return;
    case "next":
      void audioEngine.next();
      return;
    case "volumeUp":
    case "volumeDown":
      audioEngine.setVolume(st.volume + (action === "volumeUp" ? VOLUME_STEP : -VOLUME_STEP));
      return;
    case "mute":
      audioEngine.toggleMute();
      return;
    case "like":
      if (st.currentTrack) host.toggleLike(st.currentTrack);
      return;
    case "nowPlaying":
      if (st.currentTrack) host.toggleNowPlaying();
      return;
    case "help":
      host.showHelp();
  }
}

/** The app window's `keydown`: runs the shortcut for `e`, if it is one (`lib/shortcuts.ts`). */
export function handleShortcutKey(e: KeyboardEvent, host: ShortcutHost): void {
  if (e.defaultPrevented) return;
  const target = e.target instanceof HTMLElement ? (e.target as TargetLike) : null;
  const dialogOpen = document.querySelector('[aria-modal="true"]') !== null;
  const action = shortcutFor(e, target, dialogOpen);
  if (!action) return;
  e.preventDefault();
  run(action, host);
}
