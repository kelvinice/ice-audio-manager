<script lang="ts">
  import { audioEngine, playerStore } from "../lib/audio";
  import Icon from "./Icon.svelte";

  /**
   * Now Playing "Up next": the current song, then what will really play after it, in order (shuffle order and Magic
   * shuffle's coming pick included; see `lib/queue.ts`). Magic's pick is not in the queue yet, so it has no actions.
   */
  let current = $derived($playerStore.currentTrack);
</script>

<div class="queue-scroll">
  {#if current}
    <div class="q-row current">
      <button class="q-main" onclick={() => void audioEngine.togglePlayPause()}>
        <span class="q-idx"><Icon name={$playerStore.playing ? "pause" : "play"} size={12} /></span>
        <div class="q-meta">
          <div class="q-title">{current.title}</div>
          <div class="q-sub">{current.artist}</div>
        </div>
      </button>
    </div>
  {/if}
  {#each $playerStore.upNext as item, n (item.track.id + item.index)}
    <div class="q-row">
      <button
        class="q-main"
        disabled={item.index === null}
        onclick={() => void audioEngine.playTrack(item.track, $playerStore.queue)}
      >
        <span class="q-idx">{n + 1}</span>
        <div class="q-meta">
          <div class="q-title">{item.track.title}</div>
          <div class="q-sub">
            {#if item.index === null || $playerStore.magicIds.includes(item.track.id)}
              <span class="magic" title="Picked by Magic shuffle"><Icon name="sparkles" size={11} /></span>
            {/if}{item.track.artist}
          </div>
        </div>
      </button>
      {#if item.index !== null}
        {@const index = item.index}
        <button class="q-rm" aria-label="Remove from queue" onclick={() => audioEngine.removeFromQueue(index)}>
          <Icon name="x" size={14} />
        </button>
      {/if}
    </div>
  {:else}
    <p class="empty">Nothing plays after this song.</p>
  {/each}
</div>

<style>
  .queue-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 12px 16px 24px 0;
  }

  .q-row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 10px;
  }

  .q-row.current {
    background: var(--p-accent-soft);
  }

  .q-main {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 12px;
    text-align: left;
  }

  .q-idx {
    width: 22px;
    display: grid;
    place-items: center;
    font-size: 12px;
    color: var(--p-text-dim);
  }

  .q-title {
    font-size: 14px;
    font-weight: 600;
  }

  .q-sub {
    font-size: 12px;
    color: var(--p-text-muted);
  }

  .magic {
    margin-right: 4px;
    color: var(--p-accent-bright);
  }

  .q-rm {
    padding: 4px 8px;
    color: var(--p-text-dim);
  }

  .empty {
    margin: 12px 10px;
    font-size: 13px;
    color: var(--p-text-muted);
  }
</style>
