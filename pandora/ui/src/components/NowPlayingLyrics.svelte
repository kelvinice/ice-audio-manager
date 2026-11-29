<script lang="ts">
  import { audioEngine, playerStore } from "../lib/audio";
  import { lyricTime, seekForLine } from "../lib/lyricOffset";
  import type { LyricsStyle } from "../lib/types";
  import Icon from "./Icon.svelte";
  import LyricsFisheye from "./LyricsFisheye.svelte";
  import LyricsRain from "./LyricsRain.svelte";

  /**
   * Now Playing lyrics pane in the chosen style. Fisheye and Rain have their own components; Default is the scrolling
   * list here. Rendered as siblings (no wrapper), so the Sync pill is placed against the overlay's right column.
   */
  interface Props {
    /** Whether Now Playing is open; reopening starts in follow mode again. */
    open: boolean;
    style: LyricsStyle;
    showRomaji: boolean;
    reduceMotion: boolean;
    /** This song's lyrics timing (`lib/lyricOffset.ts`): every style reads the shifted time. */
    offsetMs: number;
  }

  let { open, style, showRomaji, reduceMotion, offsetMs }: Props = $props();

  /** The play position as lyrics see it. */
  let timeMs = $derived(lyricTime($playerStore.currentTimeMs, offsetMs));
  const seekToLine = (lineMs: number) => audioEngine.seekMs(seekForLine(lineMs, offsetMs));

  let lyricsContainer = $state<HTMLDivElement | null>(null);

  let activeLineIdx = $derived.by(() => {
    const lyr = $playerStore.lyrics;
    if (!lyr || lyr.lines.length === 0) return -1;
    const t = timeMs;
    let idx = -1;
    for (let i = 0; i < lyr.lines.length; i++) {
      if (lyr.lines[i].timeMs <= t) idx = i;
      else break;
    }
    return idx;
  });

  /**
   * Lyrics follow the song (current line kept mid-pane) until the listener scrolls them with the wheel or touch; then
   * they stay where they were put, however the song moves on, until the Sync button is pressed. A different song or
   * reopening Now Playing starts in follow mode again.
   */
  let following = $state(true);
  // Only the id: reading the whole store here re-ran this on every time update and switched following back on.
  let trackId = $derived($playerStore.currentTrack?.id ?? null);

  $effect(() => {
    void trackId;
    void open;
    following = true;
  });

  function centerCurrentLine(behavior: ScrollBehavior) {
    const box = lyricsContainer;
    if (!box || activeLineIdx < 0) return;
    const el = box.querySelector(`[data-line="${activeLineIdx}"]`) as HTMLElement | null;
    if (!el) return;
    const top = el.offsetTop - box.clientHeight / 2 + el.offsetHeight / 2;
    box.scrollTo({ top: Math.max(0, top), behavior: reduceMotion ? "auto" : behavior });
  }

  function syncLyrics() {
    following = true;
    centerCurrentLine("smooth");
  }

  // Scrolls only the lyrics pane (`scrollIntoView` also moved the page), and never sideways.
  $effect(() => {
    void activeLineIdx;
    if (!open || !following || !lyricsContainer) return;
    centerCurrentLine("smooth");
  });
</script>

{#if style === "fisheye" && $playerStore.lyrics?.status === "synced"}
  <LyricsFisheye
    lines={$playerStore.lyrics.lines}
    activeIdx={activeLineIdx}
    {timeMs}
    {showRomaji}
    onSeek={seekToLine}
  />
{:else if style === "rain" && $playerStore.lyrics?.status === "synced"}
  <LyricsRain
    lines={$playerStore.lyrics.lines}
    activeIdx={activeLineIdx}
    {timeMs}
    {showRomaji}
  />
{:else}
  <div
    class="lyrics-scroll"
    role="region"
    aria-label="Lyrics"
    bind:this={lyricsContainer}
    onwheel={() => (following = false)}
    ontouchmove={() => (following = false)}
  >
    {#if !$playerStore.lyrics || $playerStore.lyrics.status === "loading"}
      <div class="lyr-state">Loading lyrics…</div>
    {:else if $playerStore.lyrics.status === "synced"}
      {#each $playerStore.lyrics.lines as line, idx (idx)}
        {@const isActive = idx === activeLineIdx}
        <button
          data-line={idx}
          class="lyr-line"
          class:active={isActive}
          class:past={idx < activeLineIdx}
          onclick={() => seekToLine(line.timeMs)}
        >
          <div class="lyr-words">
            {#if line.words.length > 0 && isActive}
              {#each line.words as w, wi (wi)}
                {@const wLit = timeMs >= w.startMs}
                <span class="word" class:lit={wLit}>{w.text}{" "}</span>
              {/each}
            {:else}
              {line.text}
            {/if}
          </div>
          {#if showRomaji && (line.romaji || line.subtitle)}
            <div class="lyr-sub">{line.romaji ?? line.subtitle}</div>
          {/if}
        </button>
      {/each}
    {:else if $playerStore.lyrics.plainText}
      <pre class="plain-lyr">{$playerStore.lyrics.plainText}</pre>
    {:else if $playerStore.lyrics.status === "instrumental"}
      <div class="lyr-state">Instrumental — no lyrics.</div>
    {:else}
      <div class="lyr-state">No lyrics available.</div>
    {/if}
  </div>
  {#if !following && $playerStore.lyrics?.status === "synced" && activeLineIdx >= 0}
    <button class="sync" onclick={syncLyrics}>
      <Icon name="refresh" size={15} />
      <span>Sync</span>
    </button>
  {/if}
{/if}

<style>
  /* Bottom-middle pill shown once the listener scrolls away from the current line. */
  .sync {
    position: absolute;
    left: 50%;
    bottom: 24px;
    translate: -50% 0;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: 38px;
    padding: 0 18px;
    border-radius: 999px;
    background: var(--p-text);
    color: var(--p-bg);
    font-size: 13px;
    font-weight: 700;
    box-shadow: 0 8px 24px rgb(0 0 0 / 0.35);
    animation: sync-in 0.18s ease both;
    transition: scale 0.12s ease;
  }

  .sync:hover {
    scale: 1.04;
  }

  .sync:active {
    scale: 0.97;
  }

  @keyframes sync-in {
    from {
      opacity: 0;
      translate: -50% 8px;
    }
  }

  /* Lyrics: one column that only scrolls up and down. Lines wrap (never overflow sideways); the current line is set
     apart by colour, not size, so nothing grows past the pane. The edges fade so lines drift in and out. */
  .lyrics-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    scrollbar-width: none;
    /* Room above and below so the first and last lines can sit mid-pane (vh: % padding follows the width). */
    padding: 40vh 16px 40vh 0;
    mask-image: linear-gradient(transparent, #000 14%, #000 82%, transparent);
  }

  .lyrics-scroll::-webkit-scrollbar {
    display: none;
  }

  .lyr-state {
    margin-top: -20%;
    color: var(--p-text-muted);
    font-size: 16px;
  }

  .lyr-line {
    display: block;
    width: 100%;
    margin: 0 0 6px;
    padding: 6px 10px 6px 0;
    text-align: left;
    font-size: clamp(22px, 2.3vw, 34px);
    font-weight: 800;
    line-height: 1.22;
    letter-spacing: -0.02em;
    overflow-wrap: anywhere;
    color: var(--p-text);
    opacity: 0.4;
    transition: color 0.3s ease, opacity 0.3s ease;
  }

  .lyr-line:hover {
    opacity: 0.9;
  }

  .lyr-line.past {
    opacity: 0.28;
  }

  .lyr-line.active {
    color: var(--p-text);
    opacity: 1;
  }

  .word {
    color: color-mix(in srgb, var(--p-text) 45%, transparent);
    transition: color 0.14s ease;
  }

  .word.lit {
    color: var(--p-text);
  }

  .lyr-sub {
    margin-top: 4px;
    font-size: 0.5em;
    font-weight: 600;
    letter-spacing: 0;
    color: var(--p-text-muted);
  }

  .plain-lyr {
    margin: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-family: inherit;
    font-size: 20px;
    font-weight: 700;
    line-height: 1.6;
    color: var(--p-text-muted);
  }
</style>
