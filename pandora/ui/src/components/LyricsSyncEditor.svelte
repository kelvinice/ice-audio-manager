<script lang="ts">
  import { tick } from "svelte";
  import { audioEngine, playerStore } from "../lib/audio";
  import { formatTrackDuration } from "../lib/format";
  import { lyricsKey, TapSession, type LyricsSync } from "../lib/lyricSync";
  import Icon from "./Icon.svelte";

  /**
   * Tap-to-sync (plan F5), in place of the lyrics pane: play the song and tap (or press Enter) as each line starts;
   * Backspace undoes; clicking a line goes back there to tap again. Save keeps the taps for this song
   * (`lib/lyricSync.ts`). Taps read the exact play position (`audioEngine.positionMs`), no timer.
   */
  interface Props {
    texts: string[];
    /** The song already has saved timing (Remove is offered). */
    hasSaved: boolean;
    onSave: (sync: LyricsSync | null) => void;
    onClose: () => void;
  }

  let { texts, hasSaved, onSave, onClose }: Props = $props();

  // A fresh session per editor; `texts` don't change while it is open (a new song closes it). The session is a plain
  // object, so `rev` tells Svelte when it changed.
  // svelte-ignore state_referenced_locally
  const session = new TapSession(texts.length);
  let rev = $state(0);
  let taps = $derived((void rev, [...session.taps]));
  let cursor = $derived((void rev, session.cursor));
  let list = $state<HTMLOListElement | null>(null);

  function changed() {
    rev += 1;
    void follow();
  }

  async function follow() {
    await tick();
    list?.querySelector<HTMLElement>(`[data-line="${cursor}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  function tap() {
    if (!$playerStore.playing || session.done) return;
    session.tap(audioEngine.positionMs());
    changed();
  }

  function undo() {
    session.undo();
    changed();
  }

  /** Back to line `i`: its taps and later ones go, and the song jumps a little before where line `i - 1` was tapped. */
  function goTo(i: number) {
    const before = i > 0 ? session.taps[i - 1] : null;
    session.rewindTo(i);
    audioEngine.seekMs(before === null ? 0 : Math.max(0, before - 1_000));
    changed();
  }

  function startOver() {
    session.rewindTo(0);
    audioEngine.seekMs(0);
    if (!$playerStore.playing) void audioEngine.togglePlayPause();
    changed();
  }

  function save() {
    onSave({ key: lyricsKey(texts), timesMs: [...session.taps] });
  }

  function onKey(e: KeyboardEvent) {
    const typing = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    if (typing || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Enter" && !e.repeat) {
      e.preventDefault();
      tap();
    } else if (e.key === "Backspace") {
      e.preventDefault();
      undo();
    }
  }

  let tapped = $derived(taps.filter((t) => t !== null).length);
</script>

<svelte:window onkeydown={onKey} />

<div class="editor">
  <div class="top">
    <div>
      <strong>Tap to sync</strong>
      <p>Play the song and tap <kbd>Enter</kbd> as each line starts. <kbd>Backspace</kbd> undoes; click a line to go back.</p>
    </div>
    <div class="actions">
      {#if hasSaved}
        <button class="btn-ghost" onclick={() => onSave(null)}>Remove my timing</button>
      {/if}
      <button class="btn-ghost" onclick={onClose}>Cancel</button>
      <button class="btn-primary" disabled={tapped === 0} onclick={save}>Save</button>
    </div>
  </div>

  <ol class="lines" bind:this={list}>
    {#each texts as text, i (i)}
      <li data-line={i} class:current={i === cursor} class:done={taps[i] !== null}>
        <button class="line" onclick={() => goTo(i)} title="Tap again from this line">
          <span class="time">{taps[i] !== null ? formatTrackDuration(Math.max(1, taps[i] ?? 0)) : ""}</span>
          <span class="text">{text}</span>
        </button>
      </li>
    {/each}
  </ol>

  <div class="bottom">
    <button class="btn-ghost" onclick={startOver}>
      <Icon name="refresh" size={14} />
      <span>From the start</span>
    </button>
    <button class="btn-ghost" disabled={cursor === 0} onclick={undo}>Undo</button>
    <button
      class="tap"
      tabindex="-1"
      disabled={!$playerStore.playing || cursor >= texts.length}
      onpointerdown={(e) => e.preventDefault()}
      onclick={tap}
    >
      {cursor >= texts.length ? "All lines tapped" : $playerStore.playing ? "Tap" : "Play to tap"}
    </button>
    <span class="count">{tapped} / {texts.length}</span>
  </div>
</div>

<style>
  .editor {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 8px 16px 16px 0;
  }

  .top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  .top p {
    margin: 4px 0 0;
    font-size: 12.5px;
    color: var(--p-text-muted);
  }

  .actions {
    display: flex;
    gap: 6px;
    flex-shrink: 0;
  }

  kbd {
    padding: 0 5px;
    border-radius: 4px;
    border: 1px solid var(--p-border);
    font-family: inherit;
    font-size: 11px;
  }

  .lines {
    flex: 1;
    min-height: 0;
    margin: 0;
    padding: 0;
    list-style: none;
    overflow-y: auto;
    overflow-x: hidden;
  }

  .line {
    width: 100%;
    display: flex;
    align-items: baseline;
    gap: 12px;
    padding: 6px 8px;
    border-radius: 8px;
    text-align: left;
    color: var(--p-text-muted);
  }

  .line:hover {
    background: var(--p-fill);
  }

  li.done .line {
    color: var(--p-text);
  }

  li.current .line {
    background: var(--p-accent-soft);
    color: var(--p-text);
    font-weight: 700;
  }

  .time {
    width: 44px;
    flex-shrink: 0;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--p-text-dim);
  }

  .text {
    font-size: 16px;
    overflow-wrap: anywhere;
  }

  .bottom {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .tap {
    flex: 1;
    height: 44px;
    border-radius: 999px;
    background: var(--p-accent);
    color: var(--p-on-accent);
    font-size: 15px;
    font-weight: 750;
    transition: transform 0.1s ease, background 0.14s ease;
  }

  .tap:hover:not(:disabled) {
    background: var(--p-accent-bright);
  }

  .tap:active:not(:disabled) {
    transform: scale(0.97);
  }

  .tap:disabled {
    opacity: 0.55;
  }

  .count {
    min-width: 56px;
    text-align: right;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--p-text-muted);
  }
</style>
