<script lang="ts">
  import { audioEngine } from "../lib/audio";
  import { formatAddedDate, formatTrackDuration } from "../lib/format";
  import { resolveArtworkUrl } from "../lib/theme";
  import { nextColumnSort, sortTracks, type ColumnSort, type SortColumn } from "../lib/trackSort";
  import type { Track } from "../lib/types";
  import HeartButton from "./HeartButton.svelte";
  import Icon from "./Icon.svelte";
  import MoreMenu from "./MoreMenu.svelte";

  /**
   * The one track list used by playlists, collections and the library tabs: `#`, title + artist, album, date added
   * (playlists), time, and row actions. Title, album, date added and time headers sort the view (click again for the
   * other way, a third time for the list's own order); reordering waits until it's back in order. that appear on hover (favourite stays visible once set).
   */
  interface Props {
    tracks: Track[];
    likedIds: Set<string>;
    cachedIds?: Set<string>;
    currentTrackId: string | null;
    isPlaying: boolean;
    proxyPort: number;
    showAlbum?: boolean;
    /** Shown in the album column instead (e.g. play counts on "Your top"). */
    detail?: { label: string; value: (track: Track) => string };
    /** Adds a "Date added" column (playlists): when each song was added, in ms. */
    addedAt?: (track: Track) => number;
    /** A filter the page owns (e.g. `FilterToggle` in its action row); set, the table draws no filter box. */
    filter?: string;
    /** Show the filter box from this many tracks (0 = never). */
    filterFrom?: number;
    emptyText?: string;
    onPlay: (track: Track, list: Track[]) => void;
    onToggleLike: (track: Track) => void;
    onAddToPlaylist: (track: Track) => void;
    onDownload?: (track: Track) => void;
    onRemove?: (track: Track) => void;
    removeLabel?: string;
    /** Lets the listener reorder rows (drag, or Alt+↑ / ↓ on a row); off while the filter is in use. */
    onReorder?: (from: number, to: number) => void;
  }

  let {
    tracks,
    likedIds,
    cachedIds = new Set<string>(),
    currentTrackId,
    isPlaying,
    proxyPort,
    showAlbum = true,
    detail,
    addedAt,
    filter,
    filterFrom = 12,
    emptyText = "Nothing here yet.",
    onPlay,
    onToggleLike,
    onAddToPlaylist,
    onDownload,
    onRemove,
    removeLabel = "Remove",
    onReorder,
  }: Props = $props();

  /** Drag to reorder: the row being dragged and where it would land (an index between rows, 0…length). */
  let dragFrom = $state<number | null>(null);
  let dropAt = $state<number | null>(null);

  function onDragOver(e: DragEvent, idx: number) {
    if (dragFrom === null) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    dropAt = e.clientY < box.top + box.height / 2 ? idx : idx + 1;
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    if (dragFrom !== null && dropAt !== null && onReorder) {
      const to = dropAt > dragFrom ? dropAt - 1 : dropAt;
      if (to !== dragFrom) onReorder(dragFrom, to);
    }
    dragFrom = null;
    dropAt = null;
  }

  function onMoveKey(e: KeyboardEvent, idx: number) {
    if (!canReorder || !onReorder || !e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    const to = idx + (e.key === "ArrowUp" ? -1 : 1);
    if (to >= 0 && to < tracks.length) onReorder(idx, to);
  }

  let ownQuery = $state("");
  let query = $derived(filter ?? ownQuery);
  let sort = $state<ColumnSort | null>(null);

  let canReorder = $derived(Boolean(onReorder) && !query.trim() && !sort);

  /** The songs in the header's order; playing one plays on in this order. */
  let ordered = $derived(sort ? sortTracks(tracks, sort.column, sort.descending, addedAt) : tracks);

  let visible = $derived.by(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ordered;
    return ordered.filter((t) => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(q));
  });

  function sortLabel(name: string, column: SortColumn): string {
    if (sort?.column !== column) return `Sort by ${name.toLowerCase()}`;
    return `Sorted by ${name.toLowerCase()}, ${sort.descending ? "descending" : "ascending"}. Click to change`;
  }
</script>

{#snippet header(name: string, column: SortColumn, cls = "")}
  <span class={cls}>
    <button
      class="sort"
      class:on={sort?.column === column}
      title={sortLabel(name, column)}
      aria-label={sortLabel(name, column)}
      onclick={() => (sort = nextColumnSort(sort, column))}
    >
      {name}
      <span class="arrow" class:down={sort?.column === column && sort.descending} aria-hidden="true">
        <Icon name="chevron-right" size={12} />
      </span>
    </button>
  </span>
{/snippet}

{#if filter === undefined && filterFrom > 0 && tracks.length >= filterFrom}
  <label class="filter">
    <Icon name="search" size={14} />
    <input type="text" placeholder="Filter by title, artist or album" bind:value={ownQuery} />
    {#if ownQuery}
      <button class="btn-icon sm" aria-label="Clear filter" onclick={() => (ownQuery = "")}>
        <Icon name="x" size={13} />
      </button>
    {/if}
  </label>
{/if}

{#if tracks.length === 0}
  <p class="empty">{emptyText}</p>
{:else if visible.length === 0}
  <p class="empty">No tracks match “{query}”.</p>
{:else}
  {@const now = Date.now()}
  <div class="table" class:no-album={!showAlbum} class:with-added={Boolean(addedAt)} role="list">
    <div class="row head">
      <span class="num" aria-hidden="true">#</span>
      {@render header("Title", "title")}
      {#if showAlbum}
        {#if detail}<span class="album">{detail.label}</span>{:else}{@render header("Album", "album", "album")}{/if}
      {/if}
      {#if addedAt}{@render header("Date added", "added", "added")}{/if}
      {@render header("Time", "duration", "time")}
      <span aria-hidden="true"></span>
    </div>

    {#each visible as track, idx (track.id)}
      {@const liked = likedIds.has(track.id)}
      {@const current = currentTrackId === track.id}
      {@const cached = cachedIds.has(track.id)}
      {@const art = resolveArtworkUrl(track.artworkUrl, proxyPort)}
      <div
        class="row"
        class:current
        class:movable={canReorder}
        class:dragging={dragFrom === idx}
        class:drop-before={dragFrom !== null && dropAt === idx}
        class:drop-after={dragFrom !== null && dropAt === idx + 1 && idx === visible.length - 1}
        role="listitem"
        draggable={canReorder}
        ondragstart={(e) => {
          dragFrom = idx;
          e.dataTransfer?.setData("text/plain", track.id);
          if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
        }}
        ondragover={(e) => onDragOver(e, idx)}
        ondrop={onDrop}
        ondragend={() => {
          dragFrom = null;
          dropAt = null;
        }}
        ondblclick={() => onPlay(track, ordered)}
      >
        {#if canReorder}<span class="grip" aria-hidden="true"><Icon name="grip" size={14} /></span>{/if}
        <button
          class="num"
          aria-label={`Play ${track.title}`}
          aria-keyshortcuts={canReorder ? "Alt+ArrowUp Alt+ArrowDown" : undefined}
          onclick={() => onPlay(track, ordered)}
          onkeydown={(e) => onMoveKey(e, idx)}
        >
          {#if current && isPlaying}
            <span class="bars" aria-hidden="true"><i></i><i></i><i></i></span>
          {:else}
            <span class="idx">{idx + 1}</span>
            <span class="play"><Icon name="play" size={13} /></span>
          {/if}
        </button>

        <button class="main" onclick={() => onPlay(track, ordered)} onkeydown={(e) => onMoveKey(e, idx)}>
          <span class="thumb">
            {#if art}
              <img src={art} alt="" loading="lazy" />
            {:else}
              <Icon name="music" size={16} />
            {/if}
          </span>
          <span class="meta">
            <span class="title">{track.title}</span>
            <span class="sub">
              {#if cached}<span class="saved" title="Downloaded"><Icon name="download" size={11} /></span>{/if}
              {track.artist}
            </span>
          </span>
        </button>

        {#if showAlbum}<span class="album">{detail ? detail.value(track) : track.album || "—"}</span>{/if}
        {#if addedAt}
          {@const added = addedAt(track)}
          <span class="added" title={new Date(added).toLocaleString()}>{formatAddedDate(added, now)}</span>
        {/if}
        <span class="time">{formatTrackDuration(track.durationMs)}</span>

        <span class="acts">
          <HeartButton {liked} size={16} onToggle={() => onToggleLike(track)} />
          <button class="btn-icon sm" title="Add to playlist" aria-label="Add to playlist" onclick={() => onAddToPlaylist(track)}>
            <Icon name="playlist-add" size={15} />
          </button>
          <MoreMenu
            label="Queue"
            icon="play-next"
            buttonClass="btn-icon sm"
            align="right"
            items={[
              { label: "Play next", icon: "play-next", onSelect: () => audioEngine.playNext(track) },
              { label: "Add to queue", icon: "queue-plus", onSelect: () => audioEngine.enqueue(track) },
            ]}
          />
          <!-- The download slot is always there, so every row's buttons line up whatever its state. -->
          {#if onDownload && track.source === "ytmusic" && !cached}
            <button class="btn-icon sm" title="Download" aria-label="Download" onclick={() => onDownload(track)}>
              <Icon name="download" size={15} />
            </button>
          {:else if onDownload && cached}
            <span class="btn-icon sm slot done" title="Downloaded" role="img" aria-label="Downloaded">
              <Icon name="check" size={15} />
            </span>
          {:else if onDownload}
            <span class="btn-icon sm slot" aria-hidden="true"></span>
          {/if}
          {#if onRemove}
            <button class="btn-icon sm" title={removeLabel} aria-label={removeLabel} onclick={() => onRemove(track)}>
              <Icon name="x" size={15} />
            </button>
          {/if}
        </span>
      </div>
    {/each}
  </div>
{/if}

<style>
  .filter {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 36px;
    max-width: 340px;
    margin-bottom: 12px;
    padding: 0 6px 0 12px;
    border-radius: 999px;
    background: var(--p-fill);
    color: var(--p-text-dim);
  }

  .filter input {
    flex: 1;
    min-width: 0;
    border: none;
    outline: none;
    background: transparent;
    font-size: 13px;
  }

  .filter:focus-within {
    outline: 2px solid var(--p-accent);
  }

  .empty {
    margin: 0;
    padding: 28px 4px;
    color: var(--p-text-dim);
    font-size: 13px;
  }

  /* The buttons start a clear step after the time, so the two don't read as one cluster. */
  .table {
    --acts: 168px;
    --cols: 40px minmax(0, 4fr) minmax(0, 3fr) 56px var(--acts);
    display: flex;
    flex-direction: column;
  }

  .table.no-album {
    --cols: 40px minmax(0, 1fr) 56px var(--acts);
  }

  .table.with-added {
    --cols: 40px minmax(0, 4fr) minmax(0, 3fr) 112px 56px var(--acts);
  }

  .table.with-added.no-album {
    --cols: 40px minmax(0, 1fr) 112px 56px var(--acts);
  }


  .row {
    display: grid;
    grid-template-columns: var(--cols);
    align-items: center;
    gap: 12px;
    min-height: 56px;
    padding: 0 8px;
    border-radius: 8px;
    font-size: 13px;
  }

  .row:not(.head):hover,
  .row:not(.head):focus-within {
    background: var(--p-fill);
  }

  .row.movable {
    position: relative;
    cursor: grab;
  }

  /* Drag handle: just left of the row, only on hover, so playlists look like every other list at rest. */
  .grip {
    position: absolute;
    left: -18px;
    top: 50%;
    translate: 0 -50%;
    display: grid;
    color: var(--p-text-dim);
    opacity: 0;
    transition: opacity 0.14s ease;
    pointer-events: none;
  }

  .row.movable:hover .grip,
  .row.dragging .grip {
    opacity: 1;
  }

  .row.dragging {
    opacity: 0.45;
  }

  /* Where a dragged row would land. */
  .row.drop-before {
    box-shadow: inset 0 2px 0 var(--p-accent);
  }

  .row.drop-after {
    box-shadow: inset 0 -2px 0 var(--p-accent);
  }

  .row.head {
    min-height: 34px;
    margin-bottom: 6px;
    border-bottom: 1px solid var(--p-border);
    border-radius: 0;
    color: var(--p-text-dim);
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .num {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    color: var(--p-text-dim);
    font-variant-numeric: tabular-nums;
  }

  .num .play {
    display: none;
    color: var(--p-text);
  }

  .row:hover .num .idx {
    display: none;
  }

  .row:hover .num .play {
    display: inline-flex;
  }

  .main {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    padding: 6px 0;
    text-align: left;
  }

  .thumb {
    width: 40px;
    height: 40px;
    border-radius: 6px;
    overflow: hidden;
    flex-shrink: 0;
    display: grid;
    place-items: center;
    background: var(--p-fill);
    color: var(--p-text-dim);
  }

  .thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .meta {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .title,
  .sub,
  .album,
  .added {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .title {
    font-size: 14px;
    font-weight: 600;
    color: var(--p-text);
  }

  .row.current .title {
    color: var(--p-accent-bright);
  }

  .sub {
    display: flex;
    align-items: center;
    gap: 5px;
    color: var(--p-text-muted);
    font-size: 12.5px;
  }

  .saved {
    display: inline-grid;
    place-items: center;
    width: 15px;
    height: 15px;
    border-radius: 50%;
    background: var(--p-accent);
    color: var(--p-on-accent);
  }

  .album {
    color: var(--p-text-muted);
  }

  .added {
    color: var(--p-text-dim);
    font-size: 13px;
  }

  .time {
    color: var(--p-text-dim);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .row.head .time {
    text-align: right;
  }

  /* Column headers sort the list; the arrow shows on hover and stays on the sorted column. */
  .sort {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    max-width: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    letter-spacing: inherit;
    text-transform: inherit;
    cursor: pointer;
    transition: color 0.14s ease;
  }

  .sort:hover,
  .sort:focus-visible {
    color: var(--p-text);
  }

  .sort.on {
    color: var(--p-accent-bright);
  }

  .arrow {
    display: inline-grid;
    opacity: 0;
    rotate: -90deg;
    transition:
      opacity 0.14s ease,
      rotate 0.18s ease;
  }

  .arrow.down {
    rotate: 90deg;
  }

  .sort:hover .arrow,
  .sort:focus-visible .arrow,
  .sort.on .arrow {
    opacity: 1;
  }

  .time .sort {
    flex-direction: row-reverse;
  }

  .acts {
    display: flex;
    justify-content: flex-end;
    gap: 2px;
    padding-left: 22px;
  }

  /* Placeholder / status in the download slot: same size as a button, not clickable. */
  .slot {
    pointer-events: none;
  }

  .slot.done {
    color: var(--p-accent-bright);
  }

  /* :global so the heart (a child component) follows the same show-on-hover rule. */
  .acts :global(.btn-icon:not(.keep)) {
    opacity: 0;
  }

  .row:hover .acts :global(.btn-icon),
  .row:focus-within .acts :global(.btn-icon) {
    opacity: 1;
  }

  .bars {
    display: inline-flex;
    align-items: flex-end;
    gap: 2px;
    height: 13px;
  }

  .bars i {
    width: 3px;
    border-radius: 1px;
    background: var(--p-accent-bright);
    animation: bar 0.8s ease-in-out infinite alternate;
  }

  .bars i:nth-child(2) {
    animation-delay: 0.2s;
  }

  .bars i:nth-child(3) {
    animation-delay: 0.4s;
  }

  @keyframes bar {
    from {
      height: 3px;
    }
    to {
      height: 13px;
    }
  }

  /* Narrow windows drop the date first, then the album. */
  @media (max-width: 1080px) {
    .table.with-added {
      --cols: 40px minmax(0, 4fr) minmax(0, 3fr) 56px var(--acts);
    }

    .table.with-added.no-album {
      --cols: 40px minmax(0, 1fr) 56px var(--acts);
    }

    .table .added {
      display: none;
    }
  }

  @media (max-width: 860px) {
    .table:not(.no-album),
    .table.with-added:not(.no-album) {
      --cols: 40px minmax(0, 1fr) 56px var(--acts);
    }

    .table .album {
      display: none;
    }
  }
</style>
