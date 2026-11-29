import type { Track } from "./types";

/**
 * Where a song streams from: demo tracks carry their own data URL; local files and YouTube Music go through the local
 * proxy (`proxy.rs`: `/stream/local`, `/stream/yt/<id>`). Null when there is no way to play it (no proxy yet).
 */
export function playbackUrl(track: Track, proxyPort: number): string | null {
  if (track.source === "demo" && track.demoDataUrl) return track.demoDataUrl;
  if (proxyPort <= 0) return null;
  if (track.source === "local" && track.localPath) {
    return `http://127.0.0.1:${proxyPort}/stream/local?path=${encodeURIComponent(track.localPath)}`;
  }
  if (track.source === "ytmusic") return `http://127.0.0.1:${proxyPort}/stream/yt/${encodeURIComponent(track.id)}`;
  return null;
}

/**
 * What to tell the listener when a song won't play. `null` for a play that a newer song cut short (a quick skip):
 * that's not an error.
 */
export function playbackErrorMessage(title: string, error: unknown): string | null {
  const name = error instanceof Error || error instanceof DOMException ? error.name : "";
  if (name === "AbortError") return null;
  if (name === "NotSupportedError") {
    return `Couldn't play "${title}": its stream isn't available right now. Try again, or play another song.`;
  }
  const detail = error instanceof Error ? error.message : String(error);
  return `Couldn't play "${title}"${detail ? `: ${detail}` : ""}`;
}
