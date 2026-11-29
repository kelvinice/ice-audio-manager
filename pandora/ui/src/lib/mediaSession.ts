import { resolveArtworkUrl } from "./theme";
import type { Track } from "./types";

/**
 * Windows media controls through `navigator.mediaSession` (Ice's notch reads them via SMTC). Every call is a no-op
 * while the setting is off or the WebView has no media session.
 */
export interface MediaSessionActions {
  togglePlayPause: () => void;
  next: () => void;
  previous: () => void;
  seekMs: (ms: number) => void;
}

function available(): boolean {
  return typeof navigator !== "undefined" && "mediaSession" in navigator;
}

export class MediaSessionBridge {
  enabled = true;

  private on(): boolean {
    return this.enabled && available();
  }

  bind(actions: MediaSessionActions): void {
    if (!available()) return;
    const ms = navigator.mediaSession;
    ms.setActionHandler("play", () => actions.togglePlayPause());
    ms.setActionHandler("pause", () => actions.togglePlayPause());
    ms.setActionHandler("nexttrack", () => actions.next());
    ms.setActionHandler("previoustrack", () => actions.previous());
    ms.setActionHandler("seekto", (d) => {
      if (typeof d.seekTime === "number") actions.seekMs(d.seekTime * 1000);
    });
  }

  /** The setting changed: clear the controls, or show the current song again. */
  setEnabled(enabled: boolean, track: Track | null, playing: boolean, proxyPort: number): void {
    if (enabled === this.enabled) return;
    this.enabled = enabled;
    if (!available()) return;
    if (!enabled) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = "none";
    } else if (track) {
      this.setTrack(track, proxyPort);
      this.setState(playing ? "playing" : "paused");
    }
  }

  setState(state: MediaSessionPlaybackState): void {
    if (this.on()) navigator.mediaSession.playbackState = state;
  }

  setTrack(track: Track, proxyPort: number): void {
    if (!this.on()) return;
    const art = resolveArtworkUrl(track.artworkUrl, proxyPort);
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: track.album || "Pandora",
      artwork: art ? [{ src: art, sizes: "512x512" }] : [],
    });
  }

  setPosition(posMs: number, durMs: number, rate: number): void {
    if (!this.on() || durMs <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: durMs / 1000,
        position: Math.min(posMs / 1000, durMs / 1000),
        playbackRate: rate,
      });
    } catch {
      // Ignore transient position mismatches
    }
  }
}
