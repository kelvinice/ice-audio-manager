<script lang="ts">
  import { formatOffset, LYRICS_OFFSET_MAX_MS, LYRICS_NUDGE_MS, nudgeOffset } from "../lib/lyricOffset";

  /**
   * Now Playing lyrics timing for this song: "Later" / "Sooner" nudge the lyrics a quarter second, the middle shows
   * the offset and resets it. Saved per song (`lib/lyricOffset.ts`).
   */
  interface Props {
    offsetMs: number;
    onChange: (offsetMs: number) => void;
  }

  let { offsetMs, onChange }: Props = $props();

  const step = `${LYRICS_NUDGE_MS / 1000} s`;
</script>

<div class="timing" role="group" aria-label="Lyrics timing for this song">
  <button
    class="nudge"
    title={`Lyrics later by ${step} (they run ahead of the voice)`}
    aria-label="Show lyrics later"
    disabled={offsetMs <= -LYRICS_OFFSET_MAX_MS}
    onclick={() => onChange(nudgeOffset(offsetMs, -1))}
  >
    −
  </button>
  <button
    class="value"
    class:set={offsetMs !== 0}
    title={offsetMs === 0 ? "Lyrics timing for this song" : "Reset lyrics timing for this song"}
    aria-label={offsetMs === 0 ? "Lyrics in sync" : `Lyrics timing ${formatOffset(offsetMs)}, reset`}
    disabled={offsetMs === 0}
    onclick={() => onChange(0)}
  >
    {formatOffset(offsetMs)}
  </button>
  <button
    class="nudge"
    title={`Lyrics sooner by ${step} (they lag behind the voice)`}
    aria-label="Show lyrics sooner"
    disabled={offsetMs >= LYRICS_OFFSET_MAX_MS}
    onclick={() => onChange(nudgeOffset(offsetMs, 1))}
  >
    +
  </button>
</div>

<style>
  .timing {
    display: inline-flex;
    align-items: center;
    height: 32px;
    padding: 0 2px;
    border-radius: 999px;
    background: var(--p-fill);
  }

  .nudge {
    width: 28px;
    height: 28px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    font-size: 16px;
    font-weight: 700;
    color: var(--p-text-muted);
    transition: background 0.14s ease, color 0.14s ease;
  }

  .nudge:hover:not(:disabled) {
    background: var(--p-fill);
    color: var(--p-text);
  }

  .value {
    min-width: 64px;
    padding: 0 6px;
    font-size: 12.5px;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
    color: var(--p-text-muted);
  }

  .value.set {
    color: var(--p-accent-bright);
  }

  .value:disabled {
    cursor: default;
  }
</style>
