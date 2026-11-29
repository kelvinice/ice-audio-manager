<script lang="ts">
  import { emitTo, listen } from "@tauri-apps/api/event";
  import { availableMonitors, getCurrentWindow, PhysicalPosition } from "@tauri-apps/api/window";
  import { onDestroy, onMount } from "svelte";
  import { progress, type MiniCommand, type MiniState } from "../lib/miniState";
  import Icon from "./Icon.svelte";

  /**
   * The mini player window (`mini.html`, opened by `mini.rs`): cover, title, transport, like, back to Pandora. It
   * plays nothing itself: state comes from the main window on `mini://state/v1` and buttons send `mini://command/v1`
   * (`lib/miniBridge.ts`). Remembers where it was dragged to.
   */
  const POSITION_KEY = "pandora.miniPosition";

  let state = $state<MiniState | null>(null);
  const win = getCurrentWindow();
  let unlisten: (() => void) | null = null;
  let unmoved: (() => void) | null = null;

  const send = (action: MiniCommand["action"]) => void emitTo("main", "mini://command/v1", { action }).catch(() => {});
  const bye = () => void emitTo("main", "mini://bye/v1").catch(() => {});

  $effect(() => {
    if (state) document.documentElement.dataset.theme = state.theme;
  });

  /** Back to the last spot, if it is still on a screen. */
  async function restorePosition() {
    let saved: { x: number; y: number } | null = null;
    try {
      saved = JSON.parse(localStorage.getItem(POSITION_KEY) ?? "null");
    } catch {
      return;
    }
    if (!saved || !Number.isFinite(saved.x) || !Number.isFinite(saved.y)) return;
    const { x, y } = saved;
    const monitors = await availableMonitors().catch(() => []);
    const visible = monitors.some(
      (m) => x >= m.position.x && y >= m.position.y && x < m.position.x + m.size.width - 40 && y < m.position.y + m.size.height - 40,
    );
    if (visible) await win.setPosition(new PhysicalPosition(x, y)).catch(() => {});
  }

  onMount(async () => {
    unlisten = await listen<MiniState>("mini://state/v1", (e) => (state = e.payload));
    await restorePosition();
    unmoved = await win.onMoved(({ payload }) => {
      try {
        localStorage.setItem(POSITION_KEY, JSON.stringify({ x: payload.x, y: payload.y }));
      } catch {
        // Storage unavailable: it opens in the corner next time.
      }
    });
    await emitTo("main", "mini://hello/v1").catch(() => {});
    window.addEventListener("pagehide", bye);
  });

  onDestroy(() => {
    unlisten?.();
    unmoved?.();
    window.removeEventListener("pagehide", bye);
  });

  let fill = $derived(state ? progress(state) : 0);
</script>

<div class="mini" data-tauri-drag-region>
  <div class="cover" data-tauri-drag-region>
    {#if state?.artworkUrl}
      <img src={state.artworkUrl} alt="" draggable="false" data-tauri-drag-region />
    {:else}
      <Icon name="music" size={26} />
    {/if}
  </div>

  <div class="text" data-tauri-drag-region>
    <div class="title" data-tauri-drag-region>{state?.hasTrack ? state.title : "Nothing playing"}</div>
    <div class="artist" data-tauri-drag-region>{state?.hasTrack ? state.artist : "Pick a song in Pandora"}</div>
    <div class="controls">
      <button class="ctl" title="Previous" aria-label="Previous" disabled={!state?.hasTrack} onclick={() => send("previous")}>
        <Icon name="skip-back" size={16} />
      </button>
      <button
        class="ctl play"
        title={state?.playing ? "Pause" : "Play"}
        aria-label={state?.playing ? "Pause" : "Play"}
        disabled={!state?.hasTrack}
        onclick={() => send("playPause")}
      >
        <Icon name={state?.playing ? "pause" : "play"} size={16} />
      </button>
      <button class="ctl" title="Next" aria-label="Next" disabled={!state?.hasTrack} onclick={() => send("next")}>
        <Icon name="skip-forward" size={16} />
      </button>
      <button
        class="ctl"
        class:liked={state?.liked}
        title={state?.liked ? "Remove from Favorites" : "Add to Favorites"}
        aria-label={state?.liked ? "Remove from Favorites" : "Add to Favorites"}
        aria-pressed={state?.liked ?? false}
        disabled={!state?.hasTrack}
        onclick={() => send("like")}
      >
        <Icon name={state?.liked ? "heart-filled" : "heart"} size={15} />
      </button>
    </div>
  </div>

  <div class="side">
    <button class="ctl sm" title="Close mini player" aria-label="Close mini player" onclick={() => void win.close()}>
      <Icon name="x" size={14} />
    </button>
    <button class="ctl sm" title="Open Pandora" aria-label="Open Pandora" onclick={() => send("showMain")}>
      <Icon name="expand" size={14} />
    </button>
  </div>

  <div class="bar" aria-hidden="true"><span class:moving={state?.playing} style:width={`${fill * 100}%`}></span></div>
</div>

<style>
  :global(html),
  :global(body) {
    margin: 0;
    height: 100%;
    overflow: hidden;
    background: var(--p-bg);
  }

  .mini {
    position: relative;
    height: 100vh;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 10px 14px 12px;
    background: var(--p-bg);
    color: var(--p-text);
    user-select: none;
  }

  .cover {
    width: 68px;
    height: 68px;
    flex-shrink: 0;
    display: grid;
    place-items: center;
    overflow: hidden;
    border-radius: 10px;
    background: var(--p-fill);
    color: var(--p-text-dim);
  }

  .cover img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .text {
    flex: 1;
    min-width: 0;
  }

  .title,
  .artist {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .title {
    font-size: 13.5px;
    font-weight: 700;
  }

  .artist {
    margin-top: 1px;
    font-size: 12px;
    color: var(--p-text-muted);
  }

  .controls {
    margin-top: 6px;
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .ctl {
    width: 30px;
    height: 30px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    color: var(--p-text-muted);
    transition: background 0.14s ease, color 0.14s ease;
  }

  .ctl:hover:not(:disabled) {
    background: var(--p-fill);
    color: var(--p-text);
  }

  .ctl.play {
    background: var(--p-accent);
    color: var(--p-on-accent);
  }

  .ctl.play:hover:not(:disabled) {
    background: var(--p-accent-bright);
    color: var(--p-on-accent);
  }

  .ctl.liked {
    color: var(--p-love);
  }

  .ctl.sm {
    width: 26px;
    height: 26px;
  }

  .side {
    align-self: stretch;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }

  .bar {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 3px;
    background: var(--p-fill);
  }

  .bar span {
    display: block;
    height: 100%;
    background: var(--p-accent);
  }

  /* Updates come twice a second; easing over that time keeps the bar gliding. */
  .bar span.moving {
    transition: width 0.5s linear;
  }

  @media (prefers-reduced-motion: reduce) {
    .bar span.moving {
      transition: none;
    }
  }
</style>
