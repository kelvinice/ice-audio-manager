<script lang="ts">
  import type { ToastKind } from "../lib/toasts.svelte";
  import { formatCount, formatListened } from "../lib/format";
  import { clearListeningStats, listeningStats } from "../lib/ipc";
  import { resolveArtworkUrl } from "../lib/theme";
  import type { ArtistStat, ListeningStats, SongStat, StatsRange, Track } from "../lib/types";
  import ChipGroup from "./ChipGroup.svelte";
  import ConfirmModal from "./ConfirmModal.svelte";
  import Icon from "./Icon.svelte";
  import PageHero from "./PageHero.svelte";
  import TrackTable from "./TrackTable.svelte";

  /**
   * "Your top": the songs and artists played most (`stats.rs`), over the last 4 weeks, 3 months or all time.
   * Everything is counted on this PC only; a play counts after 30 seconds (`lib/listens.ts`).
   */
  interface Props {
    likedIds: Set<string>;
    cachedIds: Set<string>;
    currentTrackId: string | null;
    isPlaying: boolean;
    proxyPort: number;
    onPlay: (track: Track, list: Track[]) => void;
    onPlayShuffled: (list: Track[]) => void;
    onToggleLike: (track: Track) => void;
    onAddToPlaylist: (track: Track) => void;
    onDownload: (track: Track) => void;
    onNotify: (msg: string, kind?: ToastKind) => void;
  }

  let {
    likedIds,
    cachedIds,
    currentTrackId,
    isPlaying,
    proxyPort,
    onPlay,
    onPlayShuffled,
    onToggleLike,
    onAddToPlaylist,
    onDownload,
    onNotify,
  }: Props = $props();

  const RANGES: { id: StatsRange; label: string }[] = [
    { id: "month", label: "4 weeks" },
    { id: "quarter", label: "3 months" },
    { id: "all", label: "All time" },
  ];
  /** Remembered on this PC (a view preference). */
  const RANGE_KEY = "pandora.topRange";

  let range = $state<StatsRange>(readRange());
  let stats = $state<ListeningStats | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let confirmClear = $state(false);

  function readRange(): StatsRange {
    try {
      const saved = localStorage.getItem(RANGE_KEY);
      return RANGES.some((r) => r.id === saved) ? (saved as StatsRange) : "month";
    } catch {
      return "month";
    }
  }

  function setRange(next: StatsRange) {
    range = next;
    try {
      localStorage.setItem(RANGE_KEY, next);
    } catch {
      // Storage unavailable: the range still applies for now.
    }
  }

  async function load(r: StatsRange) {
    loading = true;
    error = null;
    try {
      const next = await listeningStats(r);
      if (r === range) stats = next;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      if (r === range) loading = false;
    }
  }

  $effect(() => {
    void load(range);
  });

  async function clear() {
    confirmClear = false;
    try {
      await clearListeningStats();
      onNotify("Listening stats cleared", "success");
      await load(range);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : String(e), "error");
    }
  }

  let songs = $derived(stats?.songs ?? []);
  let tracks = $derived(songs.map((s) => s.track));
  let byId = $derived(new Map(songs.map((s) => [s.track.id, s])));
  let covers = $derived(
    tracks
      .map((t) => resolveArtworkUrl(t.artworkUrl, proxyPort))
      .filter((u): u is string => Boolean(u))
      .filter((u, i, all) => all.indexOf(u) === i)
      .slice(0, 4),
  );

  let meta = $derived.by(() => {
    if (!stats || stats.totalPlays === 0) return "Nothing counted yet";
    const parts = [formatCount(stats.totalPlays, "play"), `${formatListened(stats.totalMs)} listened`];
    if (range === "all" && stats.sinceMs > 0) parts.push(`since ${new Date(stats.sinceMs).toLocaleDateString()}`);
    return parts.join(" · ");
  });

  function songDetail(track: Track): string {
    const s: SongStat | undefined = byId.get(track.id);
    return s ? `${formatCount(s.plays, "play")} · ${formatListened(s.listenedMs)}` : "";
  }

  /** An artist's songs from this range, best first. */
  function artistTracks(artist: ArtistStat): Track[] {
    const key = artist.name.toLowerCase();
    const own = tracks.filter((t) => t.artist.trim().toLowerCase() === key);
    return own.length > 0 ? own : [artist.topTrack];
  }
</script>

<div class="page">
  <PageHero covers={covers} label="Listening stats" title="Your top" {meta}>
    <button class="btn-play" aria-label="Play your top songs" disabled={tracks.length === 0} onclick={() => onPlay(tracks[0], tracks)}>
      <Icon name="play" size={22} />
    </button>
    <button class="btn-icon" title="Shuffle" aria-label="Shuffle your top songs" disabled={tracks.length === 0} onclick={() => onPlayShuffled(tracks)}>
      <Icon name="shuffle" size={17} />
    </button>
    <ChipGroup label="Time range" options={RANGES} value={range} onSelect={setRange} />
    <button class="btn-ghost clear" disabled={!stats || stats.songCount === 0} onclick={() => (confirmClear = true)}>
      <Icon name="trash" size={14} />
      <span>Clear stats</span>
    </button>
  </PageHero>

  {#if error}
    <p class="empty">Couldn't read your stats: {error}</p>
  {:else if loading && !stats}
    <p class="empty">Loading…</p>
  {:else if songs.length === 0}
    <p class="empty">
      {range === "all"
        ? "Listen to some music and your top songs and artists show up here. A song counts after 30 seconds."
        : "Nothing played in this range yet. Try All time."}
    </p>
  {:else}
    {#if stats && stats.artists.length > 0}
      <section>
        <h2>Top artists</h2>
        <div class="artists">
          {#each stats.artists.slice(0, 10) as artist, i (artist.name)}
            {@const art = resolveArtworkUrl(artist.artworkUrl, proxyPort)}
            <button
              class="artist"
              title={`Play ${artist.name}`}
              onclick={() => {
                const list = artistTracks(artist);
                onPlay(list[0], list);
              }}
            >
              <span class="artist-cover">
                {#if art}<img src={art} alt="" loading="lazy" />{:else}<Icon name="music" size={28} />{/if}
                <span class="rank">{i + 1}</span>
              </span>
              <span class="artist-name">{artist.name}</span>
              <span class="artist-sub">{formatCount(artist.plays, "play")} · {formatListened(artist.listenedMs)}</span>
            </button>
          {/each}
        </div>
      </section>
    {/if}

    <section>
      <h2>Top songs</h2>
      <TrackTable
        {tracks}
        {likedIds}
        {cachedIds}
        {currentTrackId}
        {isPlaying}
        {proxyPort}
        filterFrom={0}
        detail={{ label: "Played", value: songDetail }}
        {onPlay}
        {onToggleLike}
        {onAddToPlaylist}
        {onDownload}
      />
    </section>
  {/if}
</div>

<ConfirmModal
  open={confirmClear}
  title="Clear listening stats?"
  message="Play counts and listening time for every song are removed from this PC. Your library and history stay."
  confirmLabel="Clear"
  onConfirm={() => void clear()}
  onCancel={() => (confirmClear = false)}
/>

<style>
  .page {
    padding-bottom: 40px;
  }

  section {
    padding: 0 24px;
    margin-top: 22px;
  }

  h2 {
    margin: 0 0 12px;
    font-size: 20px;
    font-weight: 750;
  }

  .clear {
    margin-left: auto;
  }

  .empty {
    margin: 24px 32px;
    font-size: 14px;
    color: var(--p-text-muted);
  }

  .artists {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 148px;
    gap: 14px;
    overflow-x: auto;
    padding-bottom: 8px;
  }

  .artist {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 10px 8px 12px;
    border-radius: 12px;
    text-align: center;
    transition: background 0.15s ease;
  }

  .artist:hover,
  .artist:focus-visible {
    background: var(--p-fill);
  }

  .artist-cover {
    position: relative;
    width: 120px;
    height: 120px;
    margin-bottom: 6px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--p-fill);
    color: var(--p-text-dim);
  }

  .artist-cover img {
    width: 100%;
    height: 100%;
    border-radius: 50%;
    object-fit: cover;
  }

  .rank {
    position: absolute;
    left: 2px;
    bottom: 2px;
    min-width: 26px;
    height: 26px;
    padding: 0 7px;
    display: grid;
    place-items: center;
    border-radius: 999px;
    background: var(--p-surface-solid);
    color: var(--p-text);
    font-size: 12px;
    font-weight: 750;
    font-variant-numeric: tabular-nums;
  }

  .artist-name {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 14px;
    font-weight: 700;
  }

  .artist-sub {
    font-size: 12px;
    color: var(--p-text-muted);
  }
</style>
