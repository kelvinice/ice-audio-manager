<script lang="ts">
  import { untrack } from "svelte";
  import { ytmSearch } from "../lib/ipc";
  import {
    isCollectionFilter,
    isSearchPending,
    pushRecentSearch,
    readRecentSearches,
    removeRecentSearch,
    SEARCH_FILTERS,
    searchKey,
    shouldScheduleSearch,
    writeRecentSearches,
    type SearchFilter,
  } from "../lib/search";
  import { resolveArtworkUrl } from "../lib/theme";
  import type { CollectionCard, Track } from "../lib/types";
  import CoverTile from "./CoverTile.svelte";
  import Icon from "./Icon.svelte";
  import SongRow from "./SongRow.svelte";
  import TrackTable from "./TrackTable.svelte";

  /** Results for the title bar's search field: songs, albums, artists, playlists, videos and local files. */
  interface Props {
    query: string;
    /** Bumped by Enter in the search field to skip the typing pause. */
    submitSeq: number;
    localTracks: Track[];
    history: Track[];
    likedIds: Set<string>;
    cachedIds: Set<string>;
    currentTrackId: string | null;
    isPlaying: boolean;
    proxyPort: number;
    onPlay: (track: Track, list: Track[]) => void;
    onToggleLike: (track: Track) => void;
    onDownload: (track: Track) => void;
    onOpenPlaylistPicker: (track: Track) => void;
    onOpenCollection: (card: CollectionCard) => void;
    onPlayCollection: (card: CollectionCard) => void;
    onSelectQuery: (query: string) => void;
    onFocusSearch: () => void;
  }

  let {
    query,
    submitSeq,
    localTracks,
    history,
    likedIds,
    cachedIds,
    currentTrackId,
    isPlaying,
    proxyPort,
    onPlay,
    onToggleLike,
    onDownload,
    onOpenPlaylistPicker,
    onOpenCollection,
    onPlayCollection,
    onSelectQuery,
    onFocusSearch,
  }: Props = $props();

  const TYPING_PAUSE_MS = 320;

  let filter = $state<SearchFilter>("songs");
  let searching = $state(false);
  let debouncing = $state(false);
  let tracks = $state<Track[]>([]);
  let collections = $state<CollectionCard[]>([]);
  let error = $state<string | null>(null);
  let completedKey = $state("");
  let recentSearches = $state<string[]>(readRecentSearches());
  let request = 0;
  let lastSubmit = untrack(() => submitSeq);
  let immediateNext = untrack(() => query.trim().length >= 2);

  let trimmed = $derived(query.trim());
  let recents = $derived(history.slice(0, 6));

  let localMatches = $derived.by(() => {
    const q = trimmed.toLowerCase();
    if (!q) return localTracks;
    return localTracks.filter((t) => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(q));
  });

  let pending = $derived(
    isSearchPending({
      query: trimmed,
      filter,
      completedKey,
      searching,
      debouncing,
      hasError: Boolean(error),
    }),
  );

  function rememberQuery(q: string) {
    const next = pushRecentSearch(recentSearches, q);
    recentSearches = next;
    writeRecentSearches(next);
  }

  function dropRecent(term: string) {
    const next = removeRecentSearch(recentSearches, term);
    recentSearches = next;
    writeRecentSearches(next);
  }

  function clearRecents() {
    recentSearches = [];
    writeRecentSearches([]);
  }

  async function run(q: string, kind: SearchFilter) {
    const seq = ++request;
    const key = searchKey(kind, q);
    debouncing = false;
    searching = true;
    error = null;
    try {
      const res = await ytmSearch(q, kind);
      if (seq !== request) return;
      tracks = res.tracks;
      collections = res.collections ?? [];
      error = res.error;
      completedKey = res.error ? "" : key;
    } catch (e) {
      if (seq === request) {
        error = e instanceof Error ? e.message : String(e);
        completedKey = "";
      }
    } finally {
      if (seq === request) searching = false;
    }
  }

  // Remote search follows the query and filter, after a short typing pause (or at once on Enter / tab switch).
  $effect(() => {
    const q = trimmed;
    const kind = filter;
    const submitted = submitSeq !== lastSubmit;
    lastSubmit = submitSeq;
    const immediate = submitted || immediateNext;
    immediateNext = false;

    if (submitted && q.length >= 2) {
      untrack(() => rememberQuery(q));
    }

    if (kind === "local" || !q) {
      request++;
      searching = false;
      debouncing = false;
      if (!q) {
        tracks = [];
        collections = [];
        completedKey = "";
        error = null;
      }
      return;
    }

    const shouldRun = untrack(() =>
      shouldScheduleSearch({ query: q, filter: kind, completedKey, hasError: Boolean(error), immediate }),
    );
    if (!shouldRun) return;

    if (immediate) {
      void run(q, kind);
      return;
    }

    debouncing = true;
    const timer = window.setTimeout(() => void run(q, kind), TYPING_PAUSE_MS);
    return () => {
      window.clearTimeout(timer);
      debouncing = false;
    };
  });

  let shownTracks = $derived(filter === "local" ? localMatches : tracks);

  function selectFilter(next: SearchFilter) {
    if (filter === next) return;
    immediateNext = true;
    filter = next;
  }

  function playFromSearch(track: Track, list: Track[]) {
    if (trimmed) rememberQuery(trimmed);
    onPlay(track, list);
  }

  function openCollection(card: CollectionCard) {
    if (trimmed) rememberQuery(trimmed);
    onOpenCollection(card);
  }

  function playCollection(card: CollectionCard) {
    if (trimmed) rememberQuery(trimmed);
    onPlayCollection(card);
  }
</script>

<div class="page">
  <nav class="filters" aria-label="Search categories">
    {#each SEARCH_FILTERS as item (item.id)}
      <button
        class="filter"
        class:active={filter === item.id}
        aria-pressed={filter === item.id}
        onclick={() => selectFilter(item.id)}
      >
        {item.label}
        {#if item.id === "local"}<span class="n">{localMatches.length}</span>{/if}
      </button>
    {/each}
    {#if pending}
      <span class="status"><Icon name="loader" size={14} spin /> Searching…</span>
    {/if}
  </nav>

  {#if error}
    <div class="error-row">
      <p class="error">{error}</p>
      {#if trimmed && filter !== "local"}
        <button class="btn-ghost" onclick={() => void run(trimmed, filter)}>Try again</button>
      {/if}
    </div>
  {/if}

  {#if !trimmed && filter !== "local"}
    <button type="button" class="prompt" onclick={onFocusSearch}>
      <span class="prompt-icon"><Icon name="search" size={20} /></span>
      <span class="prompt-body">
        <strong>Find your next song</strong>
        <span>Search songs, albums, artists, playlists, or your local files.</span>
      </span>
      <span class="prompt-keys" aria-hidden="true"><kbd>Ctrl+K</kbd><kbd>/</kbd></span>
    </button>

    {#if recentSearches.length > 0}
      <section class="section">
        <div class="sec-head">
          <h2>Recent searches</h2>
          <button class="btn-ghost" onclick={clearRecents}>Clear</button>
        </div>
        <div class="chips">
          {#each recentSearches as term (term)}
            <div class="chip">
              <button class="chip-main" onclick={() => onSelectQuery(term)}>
                <Icon name="search" size={13} />
                <span>{term}</span>
              </button>
              <button class="chip-rm" aria-label={`Remove ${term}`} title="Remove" onclick={() => dropRecent(term)}>
                <Icon name="x" size={12} />
              </button>
            </div>
          {/each}
        </div>
      </section>
    {/if}

    {#if recents.length > 0}
      <section class="section">
        <div class="sec-head">
          <h2>Recently played</h2>
        </div>
        <div class="recent-grid">
          {#each recents as track (track.id)}
            <SongRow
              {track}
              artworkUrl={resolveArtworkUrl(track.artworkUrl, proxyPort)}
              isLiked={likedIds.has(track.id)}
              isCurrent={currentTrackId === track.id}
              {isPlaying}
              onPlay={() => onPlay(track, history)}
              onToggleLike={() => onToggleLike(track)}
              onAddToPlaylist={() => onOpenPlaylistPicker(track)}
            />
          {/each}
        </div>
      </section>
    {/if}
  {:else if isCollectionFilter(filter)}
    {#if pending && collections.length === 0}
      <div class="grid" aria-hidden="true">
        {#each Array(6) as _, i (i)}<div class="skel-tile" class:round={filter === "artists"}></div>{/each}
      </div>
    {:else if collections.length === 0}
      <p class="empty">No {filter} found for “{trimmed}”.</p>
    {:else}
      <div class="grid">
        {#each collections as card (card.browseId)}
          {@const cover = resolveArtworkUrl(card.artworkUrl, proxyPort)}
          <CoverTile
            title={card.title}
            subtitle={card.subtitle || card.kind[0].toUpperCase() + card.kind.slice(1)}
            covers={cover ? [cover] : []}
            round={card.kind === "artist"}
            onOpen={() => openCollection(card)}
            onPlay={card.kind === "artist" ? undefined : () => playCollection(card)}
          />
        {/each}
      </div>
    {/if}
  {:else if pending && shownTracks.length === 0}
    <div class="skel-rows" aria-hidden="true">
      {#each Array(6) as _, i (i)}<div class="skel-row"></div>{/each}
    </div>
  {:else}
    <TrackTable
      tracks={shownTracks}
      {likedIds}
      {cachedIds}
      {currentTrackId}
      {isPlaying}
      {proxyPort}
      filterFrom={0}
      emptyText={filter === "local" ? "No local songs match." : `No results for “${trimmed}”.`}
      onPlay={playFromSearch}
      {onToggleLike}
      onAddToPlaylist={onOpenPlaylistPicker}
      {onDownload}
    />
  {/if}
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: 18px;
    padding: 22px 24px 48px;
  }

  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 0 8px;
  }

  .filter {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: 32px;
    padding: 0 14px;
    border-radius: 999px;
    background: var(--p-fill);
    font-size: 13px;
    font-weight: 600;
    transition: background 0.14s ease, color 0.14s ease;
  }

  .filter:hover {
    background: color-mix(in srgb, var(--p-text) 14%, var(--p-fill));
  }

  .filter.active {
    background: var(--p-text);
    color: var(--p-bg);
  }

  .n {
    font-size: 11.5px;
    opacity: 0.6;
    font-variant-numeric: tabular-nums;
  }

  .status {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-left: 6px;
    font-size: 12.5px;
    color: var(--p-text-dim);
  }

  .error-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    padding: 0 8px;
  }

  .error {
    margin: 0;
    color: var(--p-danger);
    font-size: 13px;
  }

  .prompt {
    display: flex;
    align-items: center;
    gap: 14px;
    margin: 4px 8px 0;
    padding: 18px 20px;
    border-radius: 12px;
    background: var(--p-fill);
    text-align: left;
    transition: background 0.14s ease;
  }

  .prompt:hover {
    background: color-mix(in srgb, var(--p-text) 10%, var(--p-fill));
  }

  .prompt-icon {
    width: 42px;
    height: 42px;
    flex-shrink: 0;
    display: grid;
    place-items: center;
    border-radius: 10px;
    background: var(--p-accent-soft);
    color: var(--p-accent-bright);
  }

  .prompt-body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-size: 13px;
    color: var(--p-text-muted);
  }

  .prompt-body strong {
    font-size: 15px;
    font-weight: 750;
    color: var(--p-text);
  }

  .prompt-keys {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  kbd {
    padding: 3px 8px;
    border-radius: 6px;
    border: 1px solid var(--p-border);
    background: var(--p-surface-solid);
    font-family: inherit;
    font-size: 11.5px;
    font-weight: 650;
    color: var(--p-text-muted);
  }

  .section {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 0 8px;
  }

  .sec-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .sec-head h2 {
    margin: 0;
    font-size: 17px;
    font-weight: 750;
    letter-spacing: -0.015em;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    border-radius: 999px;
    background: var(--p-fill);
    transition: background 0.14s ease;
  }

  .chip:hover {
    background: color-mix(in srgb, var(--p-text) 10%, var(--p-fill));
  }

  .chip-main {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 32px;
    padding: 0 8px 0 13px;
    font-size: 13px;
    font-weight: 600;
    color: var(--p-text);
  }

  .chip-rm {
    width: 26px;
    height: 32px;
    padding-right: 4px;
    display: grid;
    place-items: center;
    color: var(--p-text-dim);
  }

  .chip-rm:hover {
    color: var(--p-text);
  }

  .recent-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
    gap: 4px 12px;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
    gap: 4px;
  }

  .empty {
    margin: 0;
    padding: 24px 8px;
    color: var(--p-text-dim);
    font-size: 13px;
  }

  .skel-rows {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px;
  }

  .skel-row,
  .skel-tile {
    border-radius: 8px;
    background: var(--p-fill);
    animation: pulse 1.2s ease-in-out infinite alternate;
  }

  .skel-row {
    height: 52px;
  }

  .skel-tile {
    aspect-ratio: 1;
    margin: 10px;
  }

  .skel-tile.round {
    border-radius: 50%;
  }

  @keyframes pulse {
    to {
      opacity: 0.45;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .skel-row,
    .skel-tile {
      animation: none;
    }
  }

  @media (max-width: 680px) {
    .prompt-keys {
      display: none;
    }
  }
</style>
