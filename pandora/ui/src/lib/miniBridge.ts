import { emitTo, listen, type UnlistenFn } from "@tauri-apps/api/event";
import { get } from "svelte/store";
import { audioEngine, playerStore } from "./audio";
import { isTauriEnv } from "./ipc";
import { shouldSend, toMiniState, type MiniCommand, type MiniState } from "./miniState";
import type { PandoraTheme, Track } from "./types";

/**
 * The main window's side of the mini player (`mini.rs`, `MiniPlayer.svelte`). Sends `mini://state/v1` only while the
 * mini window is open (it says `hello` when it loads and `bye` when it goes; Rust sends `closed` when it is
 * destroyed), and runs the commands it sends back. Event-driven: no timers.
 */
export interface MiniHost {
  likedIds: () => ReadonlySet<string>;
  theme: () => PandoraTheme;
  proxyPort: () => number;
  toggleLike: (track: Track) => void;
  showMain: () => void;
}

export interface MiniBridge {
  /** Liked songs or the theme changed (they aren't in the player store). */
  refresh: () => void;
  stop: () => void;
}

export async function startMiniBridge(host: MiniHost): Promise<MiniBridge> {
  if (!isTauriEnv()) return { refresh: () => {}, stop: () => {} };
  let open = false;
  let last: MiniState | null = null;
  let lastSentMs = 0;

  const send = (force = false) => {
    if (!open) return;
    const next = toMiniState(get(playerStore), host.likedIds(), host.theme(), host.proxyPort());
    const now = performance.now();
    if (!force && !shouldSend(last, next, lastSentMs, now)) return;
    last = next;
    lastSentMs = now;
    void emitTo("mini", "mini://state/v1", next).catch(() => {});
  };

  const run = (cmd: MiniCommand) => {
    const track = get(playerStore).currentTrack;
    if (cmd.action === "playPause") void audioEngine.togglePlayPause();
    else if (cmd.action === "previous") void audioEngine.previous();
    else if (cmd.action === "next") void audioEngine.next();
    else if (cmd.action === "like" && track) host.toggleLike(track);
    else if (cmd.action === "showMain") host.showMain();
  };

  const offs: UnlistenFn[] = await Promise.all([
    listen("mini://hello/v1", () => {
      open = true;
      last = null;
      send(true);
    }),
    listen("mini://bye/v1", () => (open = false)),
    listen("mini://closed/v1", () => (open = false)),
    listen<MiniCommand>("mini://command/v1", (e) => run(e.payload)),
  ]);
  const unsubscribe = playerStore.subscribe(() => send());

  return {
    refresh: () => send(),
    stop: () => {
      unsubscribe();
      for (const off of offs) off();
    },
  };
}
