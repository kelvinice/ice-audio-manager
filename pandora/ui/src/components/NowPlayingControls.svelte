<script lang="ts">
  import { audioEngine, playerStore, SHUFFLE_TITLES } from "../lib/audio";
  import Icon from "./Icon.svelte";

  /** Now Playing transport: shuffle, previous, play / pause, next, repeat. */
</script>

<div class="controls">
  <button
    class="ctrl-sm"
    class:on={$playerStore.shuffle !== "off"}
    title={SHUFFLE_TITLES[$playerStore.shuffle]}
    aria-label={SHUFFLE_TITLES[$playerStore.shuffle]}
    onclick={() => audioEngine.cycleShuffle()}
  >
    <Icon name={$playerStore.shuffle === "magic" ? "shuffle-magic" : "shuffle"} size={17} />
  </button>
  <button class="ctrl-md" title="Previous track" aria-label="Previous track" onclick={() => void audioEngine.previous()}>
    <Icon name="skip-back" size={19} />
  </button>
  <button
    class="ctrl-lg"
    title={$playerStore.playing ? "Pause" : "Play"}
    aria-label={$playerStore.playing ? "Pause" : "Play"}
    onclick={() => void audioEngine.togglePlayPause()}
  >
    <Icon name={$playerStore.playing ? "pause" : "play"} size={22} />
  </button>
  <button class="ctrl-md" title="Next track" aria-label="Next track" onclick={() => void audioEngine.next()}>
    <Icon name="skip-forward" size={19} />
  </button>
  <button
    class="ctrl-sm"
    class:on={$playerStore.repeat !== "off"}
    title="Repeat mode"
    aria-label="Cycle repeat mode"
    onclick={() => audioEngine.cycleRepeat()}
  >
    <Icon name={$playerStore.repeat === "one" ? "repeat-1" : "repeat"} size={17} />
  </button>
</div>

<style>
  .controls {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 20px;
  }

  .ctrl-sm {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    color: var(--p-text-dim);
    transition: background 0.15s ease, color 0.15s ease, transform 0.12s ease;
  }

  .ctrl-sm:hover {
    background: var(--p-fill);
    color: var(--p-text);
  }

  .ctrl-sm.on {
    color: var(--p-accent-bright);
  }

  .ctrl-md {
    width: 42px;
    height: 42px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    transition: background 0.15s ease, transform 0.12s ease;
  }

  .ctrl-md:hover {
    background: var(--p-fill);
  }

  .ctrl-lg {
    width: 56px;
    height: 56px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--p-accent);
    color: var(--p-on-accent);
    transition: transform 0.14s ease, background 0.14s ease;
  }

  .ctrl-lg:hover {
    transform: scale(1.05);
    background: var(--p-accent-bright);
  }

  .ctrl-sm:active,
  .ctrl-md:active,
  .ctrl-lg:active {
    transform: scale(0.92);
  }
</style>
