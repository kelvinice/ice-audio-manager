import type { Track } from "./types";

/**
 * Sorting songs by a column: the list headers (`TrackTable`, view only) and "Sort this playlist" (`playlistEdit.ts`,
 * saved as the new order).
 */

export type SortColumn = "title" | "artist" | "album" | "duration" | "added";

/** A header sort: the column and its direction. */
export interface ColumnSort {
  column: SortColumn;
  descending: boolean;
}

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

function compare(a: Track, b: Track, column: SortColumn, added: (track: Track) => number): number {
  switch (column) {
    case "duration":
      return (a.durationMs ?? 0) - (b.durationMs ?? 0);
    case "artist":
      return collator.compare(a.artist, b.artist) || collator.compare(a.title, b.title);
    case "album":
      return collator.compare(a.album, b.album) || collator.compare(a.title, b.title);
    case "added":
      return added(a) - added(b);
    default:
      return collator.compare(a.title, b.title);
  }
}

/**
 * A sorted copy: titles naturally and case-insensitively, artist or album then title, length, or date added (`added`
 * gives each song's). Ties keep their order and songs without a length go last either way.
 */
export function sortTracks(
  tracks: Track[],
  column: SortColumn,
  descending = false,
  added: (track: Track) => number = () => 0,
): Track[] {
  return tracks
    .map((t, i) => ({ t, i }))
    .sort((x, y) => {
      if (column === "duration" && !x.t.durationMs !== !y.t.durationMs) return x.t.durationMs ? -1 : 1;
      const c = compare(x.t, y.t, column, added);
      return (descending ? -c : c) || x.i - y.i;
    })
    .map(({ t }) => t);
}

/**
 * The sort after clicking `column`'s header: a new column starts A–Z / shortest (date added: newest), a second click
 * flips it, a third goes back to the list's own order (`null`).
 */
export function nextColumnSort(current: ColumnSort | null, column: SortColumn): ColumnSort | null {
  const firstDescending = column === "added";
  if (current?.column !== column) return { column, descending: firstDescending };
  if (current.descending === firstDescending) return { column, descending: !firstDescending };
  return null;
}
