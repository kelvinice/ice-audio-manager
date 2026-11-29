import type { Track } from "../lib/types";

/** A minimal YouTube Music track for tests. */
export function track(id: string, overrides: Partial<Track> = {}): Track {
  return {
    id,
    source: "ytmusic",
    title: `Song ${id}`,
    artist: "Artist",
    album: "",
    durationMs: 180_000,
    artworkUrl: null,
    localPath: null,
    cached: false,
    liked: false,
    ...overrides,
  };
}

/** `count` tracks with ids "t0", "t1", … */
export function tracks(count: number): Track[] {
  return Array.from({ length: count }, (_, i) => track(`t${i}`));
}
