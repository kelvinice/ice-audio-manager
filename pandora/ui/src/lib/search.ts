export type SearchFilter = "songs" | "albums" | "artists" | "playlists" | "videos" | "local";

export const SEARCH_FILTERS: readonly { id: SearchFilter; label: string }[] = [
  { id: "songs", label: "Songs" },
  { id: "albums", label: "Albums" },
  { id: "artists", label: "Artists" },
  { id: "playlists", label: "Playlists" },
  { id: "videos", label: "Videos" },
  { id: "local", label: "Local files" },
];

const RECENT_SEARCHES_KEY = "pandora.recentSearches";
const MAX_RECENT_SEARCHES = 10;

export function isCollectionFilter(filter: SearchFilter): boolean {
  return filter === "albums" || filter === "artists" || filter === "playlists";
}

/** Stable key for a remote search `(filter, trimmed query)`; empty when no remote request applies. */
export function searchKey(filter: SearchFilter, query: string): string {
  const q = query.trim();
  if (!q || filter === "local") return "";
  return `${filter}\0${q}`;
}

/**
 * Decides whether `SearchView` should schedule or run a remote search for `(query, filter)`.
 * Keying against `completedKey` (cleared whenever the query empties) ensures retyping the same term after clearing
 * always triggers a fresh fetch.
 */
export function shouldScheduleSearch(params: {
  query: string;
  filter: SearchFilter;
  completedKey: string;
  hasError: boolean;
  immediate: boolean;
}): boolean {
  const key = searchKey(params.filter, params.query);
  if (!key) return false;
  if (params.immediate || params.hasError) return true;
  return key !== params.completedKey;
}

/**
 * True whenever the current remote `(filter, query)` has not yet finished loading (including the typing pause and the
 * initial render frame before `$effect` runs), so "No results" never flashes prematurely.
 */
export function isSearchPending(params: {
  query: string;
  filter: SearchFilter;
  completedKey: string;
  searching: boolean;
  debouncing: boolean;
  hasError: boolean;
}): boolean {
  const key = searchKey(params.filter, params.query);
  if (!key) return false;
  if (params.searching || params.debouncing) return true;
  if (params.hasError) return false;
  return key !== params.completedKey;
}

/** Prepends `query` (2+ trimmed chars) without case-insensitive duplicates, capped at `MAX_RECENT_SEARCHES`. */
export function pushRecentSearch(list: string[], query: string): string[] {
  const clean = query.trim();
  if (clean.length < 2) return list;
  const lower = clean.toLowerCase();
  return [clean, ...list.filter((item) => item.trim().toLowerCase() !== lower)].slice(0, MAX_RECENT_SEARCHES);
}

export function removeRecentSearch(list: string[], query: string): string[] {
  const lower = query.trim().toLowerCase();
  return list.filter((item) => item.trim().toLowerCase() !== lower);
}

export function readRecentSearches(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string" && item.trim().length >= 2)
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

export function writeRecentSearches(list: string[]): void {
  try {
    if (list.length === 0) localStorage.removeItem(RECENT_SEARCHES_KEY);
    else localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(list.slice(0, MAX_RECENT_SEARCHES)));
  } catch {
    // Storage can be unavailable; recent searches still work in memory.
  }
}
