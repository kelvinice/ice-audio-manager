<script lang="ts">
  import { beatPulse } from "../lib/beatPulse";
  import type { Track } from "../lib/types";
  import HeartButton from "./HeartButton.svelte";
  import Icon from "./Icon.svelte";

  /** Now Playing cover (square, or a spinning vinyl; the experimental beat pulse swells it) with title and actions. */
  interface Props {
    track: Track;
    artworkUrl: string | null;
    liked: boolean;
    playing: boolean;
    spinning: boolean;
    pulse: boolean;
    onToggleLike: (track: Track) => void;
    onAddToPlaylist: (track: Track) => void;
  }

  let { track, artworkUrl, liked, playing, spinning, pulse, onToggleLike, onAddToPlaylist }: Props = $props();
</script>

<div
  class="cover-wrap"
  class:spinning
  class:paused={!playing}
  use:beatPulse={pulse && playing}
>
  {#if artworkUrl}
    <img src={artworkUrl} alt={track.title} />
  {:else}
    <div class="cover-empty"><Icon name="music" size={48} /></div>
  {/if}
  {#if spinning}
    <span class="vinyl-hole" aria-hidden="true"></span>
  {/if}
</div>

<div class="track-head">
  <div class="track-titles">
    <h2>{track.title}</h2>
    <p>{track.artist}{track.album ? ` • ${track.album}` : ""}</p>
  </div>
  <div class="track-btns">
    <HeartButton {liked} size={22} buttonClass="btn-icon" keep onToggle={() => onToggleLike(track)} />
    <button
      class="like-btn"
      title="Add to Playlist"
      aria-label="Add to Playlist"
      onclick={() => onAddToPlaylist(track)}
    >
      <Icon name="playlist-add" size={18} />
    </button>
  </div>
</div>

<style>
  .cover-wrap {
    position: relative;
    width: min(100%, var(--col));
    aspect-ratio: 1;
    border-radius: 22px;
    overflow: hidden;
    box-shadow: 0 26px 64px rgba(0, 0, 0, 0.55), 0 0 40px var(--p-glow-1);
    background: var(--p-fill);
    /* `scale` is the experimental beat pulse (lib/beatPulse.ts); its short transition smooths the 30 Hz steps. */
    transition: border-radius 0.35s ease, scale 90ms linear;
  }

  .cover-wrap.spinning {
    border-radius: 50%;
    border: 3px solid rgba(255, 255, 255, 0.14);
    animation: vinylSpin 20s linear infinite;
  }

  .cover-wrap.spinning.paused {
    animation-play-state: paused;
  }

  .vinyl-hole {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 34px;
    height: 34px;
    margin: -17px 0 0 -17px;
    border-radius: 50%;
    background: #0b0d14;
    border: 4px solid rgba(255, 255, 255, 0.28);
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.65);
    pointer-events: none;
  }

  @keyframes vinylSpin {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }

  .cover-wrap img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .cover-empty {
    width: 100%;
    height: 100%;
    display: grid;
    place-items: center;
    font-size: 56px;
    color: var(--p-text-dim);
  }

  .track-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .track-titles h2 {
    margin: 0;
    font-size: 22px;
    font-weight: 750;
  }

  .track-titles p {
    margin: 4px 0 0;
    font-size: 13px;
    color: var(--p-text-muted);
  }

  .track-btns {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .like-btn {
    font-size: 22px;
    color: var(--p-text-muted);
    padding: 6px;
  }
</style>
