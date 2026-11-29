import type { Playlist, Track } from "./types";

/**
 * Playlist editing helpers (plan F7; Rust `playlist_edit.rs` saves the results): moving a song, sorting, and
 * grouping playlists by folder.
 */

export type PlaylistSort = "title" | "artist" | "album" | "duration" | "reverse";

export const SORT_LABELS: Record<PlaylistSort, string> = {
  title: "Sort by title",
  artist: "Sort by artist",
  album: "Sort by album",
  duration: "Sort by length",
  reverse: "Reverse order",
};

/** `ids` with the item at `from` moved to index `to` (clamped). */
export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from < 0 || from >= items.length) return items;
  const target = Math.max(0, Math.min(items.length - 1, to));
  if (target === from) return items;
  const out = [...items];
  const [moved] = out.splice(from, 1);
  out.splice(target, 0, moved);
  return out;
}

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** The song ids in the new order. Ties keep their current order; songs without a length go last. */
export function sortedIds(tracks: Track[], sort: PlaylistSort): string[] {
  if (sort === "reverse") return tracks.map((t) => t.id).reverse();
  const keyed = tracks.map((t, i) => ({ t, i }));
  keyed.sort((a, b) => {
    let c = 0;
    if (sort === "duration") c = (a.t.durationMs ?? Number.MAX_SAFE_INTEGER) - (b.t.durationMs ?? Number.MAX_SAFE_INTEGER);
    else if (sort === "artist") c = collator.compare(a.t.artist, b.t.artist) || collator.compare(a.t.title, b.t.title);
    else if (sort === "album") c = collator.compare(a.t.album, b.t.album) || collator.compare(a.t.title, b.t.title);
    else c = collator.compare(a.t.title, b.t.title);
    return c || a.i - b.i;
  });
  return keyed.map(({ t }) => t.id);
}

export interface FolderGroup {
  /** null = playlists in no folder. */
  folder: string | null;
  playlists: Playlist[];
}

/** Folders A–Z, each with its playlists in library order; ungrouped playlists last. */
export function folderGroups(playlists: Playlist[]): FolderGroup[] {
  const byFolder = new Map<string, Playlist[]>();
  const loose: Playlist[] = [];
  for (const p of playlists) {
    if (p.folder) byFolder.set(p.folder, [...(byFolder.get(p.folder) ?? []), p]);
    else loose.push(p);
  }
  const groups: FolderGroup[] = [...byFolder.keys()]
    .sort(collator.compare)
    .map((folder) => ({ folder, playlists: byFolder.get(folder) ?? [] }));
  if (loose.length > 0) groups.push({ folder: null, playlists: loose });
  return groups;
}

/** The folder names in use, A–Z. */
export function folderNames(playlists: Playlist[]): string[] {
  return [...new Set(playlists.flatMap((p) => (p.folder ? [p.folder] : [])))].sort(collator.compare);
}

/** A new order for the songs shown, plus any of the playlist's songs that aren't loaded (kept at the end). */
export function fullOrder(shownIds: string[], allIds: string[]): string[] {
  const shown = new Set(shownIds);
  return [...shownIds, ...allIds.filter((id) => !shown.has(id))];
}
