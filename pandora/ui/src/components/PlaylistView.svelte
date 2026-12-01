<script lang="ts">
  import { formatCount, formatTotalDuration } from "../lib/format";
  import { addedAt, fullOrder, moveItem, SORT_LABELS, sortedIds, type PlaylistSort } from "../lib/playlistEdit";
  import type { LibraryState, Playlist, Track } from "../lib/types";
  import ConfirmModal from "./ConfirmModal.svelte";
  import Icon from "./Icon.svelte";
  import MoreMenu from "./MoreMenu.svelte";
  import PageHero from "./PageHero.svelte";
  import PlaylistFolderModal from "./PlaylistFolderModal.svelte";
  import PlaylistRecommendations from "./PlaylistRecommendations.svelte";
  import SyncPlaylistModal from "./SyncPlaylistModal.svelte";
  import FilterToggle from "./FilterToggle.svelte";
  import TrackTable from "./TrackTable.svelte";

  /**
   * One playlist: play / shuffle, rename, sort, sync, download, duplicate, move to a folder, delete; its songs (drag or
   * Alt+↑ / ↓ to reorder) and recommendations. Edits go through `playlist_edit.rs`.
   */
  interface Props {
    playlist: Playlist;
    tracks: Track[];
    covers: string[];
    /** Folders in use, for "Move to folder". */
    folders: string[];
    likedIds: Set<string>;
    cachedIds: Set<string>;
    currentTrackId: string | null;
    isPlaying: boolean;
    proxyPort: number;
    onBack: () => void;
    onPlay: (track: Track, list: Track[]) => void;
    onPlayShuffled: (list: Track[]) => void;
    onToggleLike: (track: Track) => void;
    onOpenPlaylistPicker: (track: Track) => void;
    onDownload: (track: Track) => void;
    onDownloadAll: (tracks: Track[]) => void;
    onRename: (playlistId: string, name: string) => Promise<void>;
    onDelete: (playlistId: string) => void;
    onRemoveFrom: (playlistId: string, trackId: string) => void;
    onAddTo: (playlistId: string, track: Track) => void;
    onSynced: (library: LibraryState, message: string) => void;
    onReorder: (playlistId: string, trackIds: string[]) => void;
    onDuplicate: (playlistId: string) => void;
    onSetFolder: (playlistId: string, folder: string | null) => void;
    onSetKeepDownloaded: (playlistId: string, on: boolean) => void;
    onIgnoreRecommendation: (playlistId: string, track: Track) => void;
    onUnignoreRecommendation: (playlistId: string, trackId: string) => void;
    onClearIgnoredRecommendations: (playlistId: string) => void;
  }

  let {
    playlist,
    tracks,
    covers,
    folders,
    likedIds,
    cachedIds,
    currentTrackId,
    isPlaying,
    proxyPort,
    onBack,
    onPlay,
    onPlayShuffled,
    onToggleLike,
    onOpenPlaylistPicker,
    onDownload,
    onDownloadAll,
    onRename,
    onDelete,
    onRemoveFrom,
    onAddTo,
    onSynced,
    onReorder,
    onDuplicate,
    onSetFolder,
    onSetKeepDownloaded,
    onIgnoreRecommendation,
    onUnignoreRecommendation,
    onClearIgnoredRecommendations,
  }: Props = $props();

  let renaming = $state(false);
  let renameInput = $state("");
  let confirmDelete = $state(false);
  let syncing = $state(false);
  let movingToFolder = $state(false);
  /** The song filter, from the search button in the action row. */
  let filter = $state("");

  $effect(() => {
    void playlist.id;
    renaming = false;
    filter = "";
  });

  function startRename() {
    renameInput = playlist.name;
    renaming = true;
  }

  async function submitRename(e: Event) {
    e.preventDefault();
    if (!renameInput.trim()) return;
    await onRename(playlist.id, renameInput.trim());
    renaming = false;
  }

  function reorder(from: number, to: number) {
    const shown = tracks.map((t) => t.id);
    onReorder(playlist.id, fullOrder(moveItem(shown, from, to), playlist.trackIds));
  }

  function sort(by: PlaylistSort) {
    onReorder(playlist.id, fullOrder(sortedIds(tracks, by, (t) => addedAt(playlist, t.id)), playlist.trackIds));
  }

  let meta = $derived(
    [
      formatCount(tracks.length, "song"),
      formatTotalDuration(tracks),
      playlist.folder ? `In ${playlist.folder}` : null,
      playlist.keepDownloaded ? "Kept downloaded" : null,
      playlist.link ? `Linked to ${playlist.link.service === "spotify" ? "Spotify" : "YouTube Music"}` : null,
    ]
      .filter(Boolean)
      .join(" • "),
  );
</script>

{#snippet renameForm()}
  <form class="rename" onsubmit={submitRename}>
    <!-- svelte-ignore a11y_autofocus -->
    <input type="text" bind:value={renameInput} autofocus aria-label="Playlist name" />
    <button type="submit" class="btn-primary">Save</button>
    <button type="button" class="btn-ghost" onclick={() => (renaming = false)}>Cancel</button>
  </form>
{/snippet}

<PageHero
  backLabel="Your Library"
  {onBack}
  {covers}
  label="Playlist"
  title={playlist.name}
  {meta}
  titleSlot={renaming ? renameForm : undefined}
>
  <button class="btn-play" aria-label="Play" disabled={tracks.length === 0} onclick={() => onPlay(tracks[0], tracks)}>
    <Icon name="play" size={22} />
  </button>
  <button class="btn-icon" title="Shuffle" aria-label="Shuffle" disabled={tracks.length === 0} onclick={() => onPlayShuffled(tracks)}>
    <Icon name="shuffle" size={17} />
  </button>
  <MoreMenu
    label="Sort this playlist"
    heading="Sort this playlist"
    icon="sort"
    items={(Object.keys(SORT_LABELS) as PlaylistSort[]).map((by) => ({
      label: SORT_LABELS[by],
      disabled: tracks.length < 2,
      onSelect: () => sort(by),
    }))}
  />
  <MoreMenu
    items={[
      { label: "Rename", icon: "edit", onSelect: startRename },
      {
        label: playlist.link ? "Sync with link" : "Sync with Spotify / YouTube Music",
        icon: "refresh",
        onSelect: () => (syncing = true),
      },
      {
        label: "Download songs",
        icon: "download",
        disabled: tracks.every((t) => t.source !== "ytmusic" || cachedIds.has(t.id)),
        onSelect: () => onDownloadAll(tracks.filter((t) => t.source === "ytmusic" && !cachedIds.has(t.id))),
      },
      {
        label: playlist.keepDownloaded ? "Stop keeping downloaded" : "Keep downloaded",
        hint: playlist.keepDownloaded ? "Downloads stay; new songs won't download" : "New songs download on their own",
        icon: "download",
        onSelect: () => onSetKeepDownloaded(playlist.id, !playlist.keepDownloaded),
      },
      { label: "Duplicate", icon: "list-plus", onSelect: () => onDuplicate(playlist.id) },
      { label: playlist.folder ? "Move to another folder" : "Move to a folder", icon: "folder", onSelect: () => (movingToFolder = true) },
      ...((playlist.ignoredTrackIds?.length ?? 0) > 0
        ? [
            {
              label: "Reset ignored recommendations",
              hint: `${formatCount(playlist.ignoredTrackIds?.length ?? 0, "song")} hidden`,
              icon: "undo" as const,
              onSelect: () => onClearIgnoredRecommendations(playlist.id),
            },
          ]
        : []),
      { label: "Delete playlist", icon: "trash", danger: true, onSelect: () => (confirmDelete = true) },
    ]}
  />
  {#if tracks.length > 1}
    <span class="search">
      {#key playlist.id}<FilterToggle bind:value={filter} label="Search in playlist" />{/key}
    </span>
  {/if}
</PageHero>

<section class="body">
  {#key playlist.id}
  <TrackTable
    {tracks}
    {likedIds}
    {cachedIds}
    {currentTrackId}
    {isPlaying}
    {proxyPort}
    emptyText="This playlist is empty. Add songs from Home, Search or Identify."
    {onPlay}
    {onToggleLike}
    onAddToPlaylist={onOpenPlaylistPicker}
    {onDownload}
    onRemove={(t) => onRemoveFrom(playlist.id, t.id)}
    removeLabel="Remove from this playlist"
    onReorder={reorder}
    addedAt={(t) => addedAt(playlist, t.id)}
    {filter}
  />
  {/key}
  {#key playlist.id}
    <PlaylistRecommendations
      playlistId={playlist.id}
      {tracks}
      ignoredIds={playlist.ignoredTrackIds ?? []}
      {likedIds}
      {currentTrackId}
      {isPlaying}
      {proxyPort}
      {onPlay}
      {onToggleLike}
      onAdd={(track) => onAddTo(playlist.id, track)}
      onIgnore={(track) => onIgnoreRecommendation(playlist.id, track)}
      onUnignore={(trackId) => onUnignoreRecommendation(playlist.id, trackId)}
      onClearIgnored={() => onClearIgnoredRecommendations(playlist.id)}
    />
  {/key}
</section>

{#if syncing}
  <SyncPlaylistModal {playlist} onClose={() => (syncing = false)} {onSynced} />
{/if}

{#if movingToFolder}
  <PlaylistFolderModal
    playlistName={playlist.name}
    current={playlist.folder ?? null}
    {folders}
    onClose={() => (movingToFolder = false)}
    onSave={(folder) => {
      movingToFolder = false;
      onSetFolder(playlist.id, folder);
    }}
  />
{/if}

<ConfirmModal
  open={confirmDelete}
  title="Delete playlist?"
  message={`Delete "${playlist.name}" (${formatCount(playlist.trackIds.length, "song")})? The songs stay in Favorites and Local files.`}
  confirmLabel="Delete"
  onCancel={() => (confirmDelete = false)}
  onConfirm={() => {
    confirmDelete = false;
    onDelete(playlist.id);
  }}
/>

<style>
  /* The search button sits at the end of the action row; its field grows leftwards from there. */
  .search {
    margin-left: auto;
  }

  .rename {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    max-width: 560px;
  }

  .rename input {
    flex: 1;
    min-width: 220px;
    height: 36px;
    padding: 0 14px;
    border-radius: 999px;
    border: 1px solid var(--p-border);
    background: var(--p-surface-solid);
    font-size: 13px;
    outline: none;
  }

  .rename input:focus {
    border-color: var(--p-accent);
  }

  .body {
    padding: 0 24px 48px;
  }
</style>
