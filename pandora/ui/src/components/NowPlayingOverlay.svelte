<script lang="ts">
  import { audioEngine, playerStore } from "../lib/audio";
  import { resolveArtworkUrl } from "../lib/theme";
  import type { BackdropMotion, LyricsStyle, Track } from "../lib/types";
  import Icon from "./Icon.svelte";
  import MoreMenu from "./MoreMenu.svelte";
  import NowPlayingBackdrop from "./NowPlayingBackdrop.svelte";
  import NowPlayingCover from "./NowPlayingCover.svelte";
  import NowPlayingControls from "./NowPlayingControls.svelte";
  import NowPlayingLyrics from "./NowPlayingLyrics.svelte";
  import NowPlayingQueue from "./NowPlayingQueue.svelte";
  import NowPlayingSpectrum from "./NowPlayingSpectrum.svelte";
  import LyricsTiming from "./LyricsTiming.svelte";
  import LyricsSyncEditor from "./LyricsSyncEditor.svelte";
  import { syncSource, withSync, type LyricsSync } from "../lib/lyricSync";
  import SeekBar from "./SeekBar.svelte";

  interface Props {
    open: boolean;
    proxyPort: number;
    likedIds: Set<string>;
    showRomaji: boolean;
    animatedCanvas: boolean;
    backdropMotion: BackdropMotion;
    /** Experimental: the cover pulses on bass kicks. */
    pulse?: boolean;
    wavyProgress?: boolean;
    spinningCover?: boolean;
    onClose: () => void;
    onToggleLike: (track: Track) => void;
    onAddToPlaylist: (track: Track) => void;
    onToggleRomaji: () => void;
    lyricsStyle: LyricsStyle;
    onSetLyricsStyle: (style: LyricsStyle) => void;
    /** This song's lyrics timing (ms added to the position for lyrics) and how to change it. */
    lyricsOffsetMs: number;
    onSetLyricsOffset: (offsetMs: number) => void;
    /** This song's tap-to-sync times, and how to save them (resolves to whether it saved). */
    lyricsSync: LyricsSync | null;
    onSaveLyricsSync: (sync: LyricsSync | null) => Promise<boolean>;
    onToggleCanvas: () => void;
  }

  let {
    open,
    proxyPort,
    likedIds,
    showRomaji,
    animatedCanvas,
    backdropMotion,
    pulse = false,
    wavyProgress = true,
    spinningCover = false,
    onClose,
    onToggleLike,
    onAddToPlaylist,
    onToggleRomaji,
    lyricsStyle,
    onSetLyricsStyle,
    lyricsOffsetMs,
    onSetLyricsOffset,
    lyricsSync,
    onSaveLyricsSync,
    onToggleCanvas,
  }: Props = $props();

  let rightTab = $state<"lyrics" | "queue">("lyrics");

  /** The lyrics as shown: tap-to-sync times applied when they match (`lib/lyricSync.ts`). */
  let lyrics = $derived(withSync($playerStore.lyrics, lyricsSync));
  /** What tap-to-sync works on (synced or plain lyrics), and whether the editor is open. */
  let syncTexts = $derived(syncSource($playerStore.lyrics)?.texts ?? null);
  let editingSync = $state(false);
  let editingTrackId = $derived($playerStore.currentTrack?.id ?? null);
  $effect(() => {
    void editingTrackId;
    editingSync = false;
  });

  async function saveSync(sync: LyricsSync | null) {
    if (await onSaveLyricsSync(sync)) editingSync = false;
  }

  const LYRIC_STYLES: { id: LyricsStyle; label: string; hint: string }[] = [
    { id: "default", label: "Default", hint: "Scrolling list" },
    { id: "fisheye", label: "Fisheye", hint: "A lens on the current line" },
    { id: "rain", label: "Rain", hint: "Letters drop in and fall away" },
  ];
  const reduceMotion =
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
</script>

<svelte:window onkeydown={(e) => open && e.key === "Escape" && onClose()} />

{#if open && $playerStore.currentTrack}
  {@const track = $playerStore.currentTrack}
  {@const isLiked = likedIds.has(track.id)}
  <div class="overlay">
    <NowPlayingBackdrop
      artworkUrl={resolveArtworkUrl(track.artworkUrl, proxyPort)}
      animated={animatedCanvas}
      motion={backdropMotion}
      playing={$playerStore.playing}
    />

    <div class="top-bar">
      <span class="top-label">Now playing</span>
      <div class="top-actions">
        <MoreMenu
          label={`Lyric style: ${LYRIC_STYLES.find((s) => s.id === lyricsStyle)?.label ?? "Default"}`}
          heading="Lyric style"
          icon="lyrics"
          align="right"
          active={lyricsStyle !== "default"}
          items={LYRIC_STYLES.map((style) => ({
            label: style.label,
            hint: style.hint,
            checked: lyricsStyle === style.id,
            onSelect: () => onSetLyricsStyle(style.id),
          }))}
        />
        <button
          class="btn-icon"
          class:on={animatedCanvas}
          aria-pressed={animatedCanvas}
          title={animatedCanvas ? "Animated background: on" : "Animated background: off"}
          aria-label="Animated background"
          onclick={onToggleCanvas}
        >
          <Icon name="sparkles" size={17} />
        </button>
        <button class="btn-icon solid" aria-label="Collapse Now Playing" title="Collapse (Esc)" onclick={onClose}>
          <Icon name="collapse" size={17} />
        </button>
      </div>
    </div>

    <div class="body-grid">
      <div class="left-col">
        <NowPlayingCover
          {track}
          artworkUrl={resolveArtworkUrl(track.artworkUrl, proxyPort)}
          liked={isLiked}
          playing={$playerStore.playing}
          spinning={spinningCover}
          {pulse}
          {onToggleLike}
          {onAddToPlaylist}
        />

        <NowPlayingSpectrum playing={$playerStore.playing} {reduceMotion} />

        <SeekBar
          positionMs={$playerStore.currentTimeMs}
          durationMs={$playerStore.durationMs}
          playing={$playerStore.playing}
          wavy={wavyProgress}
          size="large"
          times="below"
          onSeek={(ms) => audioEngine.seekMs(ms)}
        />

        <NowPlayingControls />
      </div>

      <div class="right-col">
        <div class="right-head">
          <div class="right-tabs" role="tablist">
            <button role="tab" aria-selected={rightTab === "lyrics"} class:active={rightTab === "lyrics"} onclick={() => (rightTab = "lyrics")}>
              Lyrics
            </button>
            <button role="tab" aria-selected={rightTab === "queue"} class:active={rightTab === "queue"} onclick={() => (rightTab = "queue")}>
              Up next <span class="n">{$playerStore.upNext.length}</span>
            </button>
          </div>
          {#if rightTab === "lyrics"}
            <div class="lyrics-tools">
              {#if lyrics?.status === "synced" && !editingSync}
                <LyricsTiming offsetMs={lyricsOffsetMs} onChange={onSetLyricsOffset} />
              {/if}
              {#if syncTexts && !editingSync}
                <button class="chip-toggle" title="Tap along to time each line" onclick={() => (editingSync = true)}>
                  Tap to sync
                </button>
              {/if}
              <button class="chip-toggle" class:on={showRomaji} aria-pressed={showRomaji} onclick={onToggleRomaji}>
                Romaji
              </button>
            </div>
          {/if}
        </div>

        {#if rightTab === "lyrics"}
          {#if editingSync && syncTexts}
            <LyricsSyncEditor
              texts={syncTexts}
              hasSaved={lyricsSync !== null}
              onSave={(sync) => void saveSync(sync)}
              onClose={() => (editingSync = false)}
            />
          {:else}
            <NowPlayingLyrics {open} style={lyricsStyle} {showRomaji} {reduceMotion} offsetMs={lyricsOffsetMs} {lyrics} />
          {/if}
        {:else}
          <NowPlayingQueue />
        {/if}
      </div>
    </div>
  </div>
{/if}
<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 40;
    isolation: isolate;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    padding: 20px 32px 28px;
  }

  .top-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 18px;
  }

  .top-label {
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--p-text-dim);
  }

  .top-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .body-grid {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: grid;
    grid-template-columns: minmax(320px, 440px) 1fr;
    /* One row exactly as tall as the overlay, so the lyrics pane scrolls inside it instead of the page growing. */
    grid-template-rows: minmax(0, 1fr);
    gap: 32px;
    align-items: stretch;
  }

  /* Cover, titles, spectrum, seek bar and controls share the cover's width, so their edges line up. */
  .left-col {
    --col: clamp(200px, calc(100dvh - 380px), 360px);
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    gap: 14px;
  }

  .left-col > :global(*) {
    width: min(100%, var(--col));
  }

  .right-col {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    padding: 18px 8px 0 24px;
    position: relative;
  }

  .lyrics-tools {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .right-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-right: 16px;
    margin-bottom: 6px;
  }

  .right-tabs {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .right-tabs button,
  .chip-toggle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 14px;
    border-radius: 999px;
    font-size: 13px;
    font-weight: 650;
    background: var(--p-fill);
    color: var(--p-text-muted);
    transition: background 0.14s ease, color 0.14s ease;
  }

  .right-tabs button:hover,
  .chip-toggle:hover {
    color: var(--p-text);
  }

  .right-tabs button.active {
    background: var(--p-text);
    color: var(--p-bg);
  }

  .chip-toggle.on {
    background: var(--p-accent);
    color: var(--p-on-accent);
  }

  .n {
    font-size: 11.5px;
    opacity: 0.65;
    font-variant-numeric: tabular-nums;
  }

</style>
