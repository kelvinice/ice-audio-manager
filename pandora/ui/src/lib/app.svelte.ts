import { get } from "svelte/store";
import { audioEngine, playerStore } from "./audio";
import { formatCount, shuffled } from "./format";
import {
  addToPlaylist,
  createPlaylist,
  downloadTrackOffline,
  getAppPaths,
  getIceSnapshot,
  getIceStatus,
  getLibrary,
  getProxyPort,
  isDemoMode,
  isTauriEnv,
  onCompanionRecognized,
  onIceCall,
  onIceMeter,
  onIceSnapshot,
  onIceStatus,
  onLibraryChanged,
  clearPlaylistIgnoredRecommendations,
  duplicatePlaylist,
  ignorePlaylistRecommendation,
  removeFromPlaylist,
  renamePlaylistFolder,
  reorderPlaylist,
  setPlaylistFolder,
  setPlaylistKeepDownloaded,
  unignorePlaylistRecommendation,
  resetPandoraSettings,
  saveLyricsSync,
  setLyricsOffset,
  saveCollection,
  savePandoraSettings,
  setIceModePref,
  toggleLikeTrack,
  wakeAndPeekIce,
  ytmCollection,
  ytmHome,
} from "./ipc";
import type { Router } from "./router.svelte";
import { toasts, type ToastKind } from "./toasts.svelte";
import {
  DEFAULT_PANDORA_SETTINGS,
  type AppPaths,
  type CollectionCard,
  type EngineSnapshot,
  type HomeFeed,
  type IceStatus,
  type LibraryState,
  type LyricsSync,
  type MeterFrame,
  type PandoraSettings,
  type Track,
} from "./types";

type IceModePref = LibraryState["iceModePref"];


function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function emptyLibrary(): LibraryState {
  return {
    liked: [],
    playlists: [],
    history: [],
    recognitionHistory: [],
    lyricsOffsets: {},
    lyricsSyncs: {},
    localFolders: [],
    localTracks: [],
    tracksIndex: {},
    cachedIds: [],
    cacheBytes: 0,
    eq: {
      enabled: true,
      preset: "Flat",
      bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      normalize: false,
      skipSilence: false,
      playbackRate: 1,
    },
    iceModePref: "auto",
    settings: { ...DEFAULT_PANDORA_SETTINGS },
  };
}

const NO_ICE: IceStatus = {
  mode: "unavailable",
  standaloneRunning: false,
  standaloneExe: null,
  configPath: "",
  bridgeConnected: false,
  bridgePort: null,
  bridgePid: null,
  notchExpanded: null,
  iceVersion: null,
  bridgeInfoPath: "",
  error: null,
};

/**
 * The app's shared state (library from Rust, Home feed, Ice status) and the actions views ask
 * for. `App.svelte` lays the views out and passes these down; playback itself is `audioEngine`.
 */
export class PandoraApp {
  library = $state<LibraryState>(emptyLibrary());
  feed = $state<HomeFeed>({ shelves: [], quickPicks: [], offlineFallback: false, error: null });
  feedLoading = $state(false);
  downloading = $state(false);
  proxyPort = $state(0);
  demoMode = $state(false);
  appPaths = $state<AppPaths | null>(null);
  iceStatus = $state<IceStatus>(NO_ICE);
  iceSnapshot = $state<EngineSnapshot | null>(null);
  iceMeter = $state<MeterFrame | null>(null);

  likedIds = $derived(new Set(this.library.liked.map((t) => t.id)));
  cachedIds = $derived(new Set(this.library.cachedIds));

  private unlisten: (() => void)[] = [];

  constructor(private readonly router: Router) {}

  /** At mount: library, audio engine, last session, Ice listeners, then the Home feed. */
  async start(): Promise<void> {
    this.proxyPort = await getProxyPort().catch(() => 0);
    this.demoMode = await isDemoMode().catch(() => false);
    const lib = await getLibrary().catch(() => this.library);
    this.library = lib;
    audioEngine.init(this.proxyPort, lib.eq, lib.settings, () => void this.reloadLibrary());
    // Shuffle and repeat are kept between launches: saved each time they change.
    audioEngine.onModesChange = (shuffleMode, repeatMode) => void this.updateSettings({ shuffleMode, repeatMode });
    // Open on the last song (paused where it stopped) instead of an empty player.
    audioEngine.restoreSession(lib.history[0] ?? null);

    if (isTauriEnv()) {
      this.unlisten.push(
        await onIceStatus((st) => (this.iceStatus = st)),
        await onIceSnapshot((sn) => (this.iceSnapshot = sn)),
        await onIceMeter((fr) => (this.iceMeter = fr)),
        await onLibraryChanged((next) => (this.library = next)),
        await onCompanionRecognized((t) => this.showNotice(`Ice asked: ${t.title} — ${t.artist}`)),
        await onIceCall((active) => audioEngine.onCall(active)),
      );
      void getIceStatus()
        .then((st) => (this.iceStatus = st))
        .catch(() => {});
      void getIceSnapshot()
        .then((sn) => (this.iceSnapshot = sn))
        .catch(() => {});
      void getAppPaths()
        .then((p) => (this.appPaths = p))
        .catch(() => {});
    }
    await this.refreshHome();
  }

  stop(): void {
    for (const off of this.unlisten.splice(0)) off();
  }

  /** A toast (`lib/toasts.svelte.ts`); `key` updates one in place (progress). */
  showNotice(msg: string, kind: ToastKind = "info", key?: string): void {
    toasts.show(msg, { kind, key });
  }

  /** Takes the library a command returns; on success shows `done` (if any), on failure the error. */
  async apply(change: Promise<LibraryState>, done?: string | ((next: LibraryState) => string)): Promise<boolean> {
    try {
      const next = await change;
      this.library = next;
      if (done) this.showNotice(typeof done === "string" ? done : done(next), "success");
      return true;
    } catch (e) {
      this.showNotice(message(e), "error");
      return false;
    }
  }

  async reloadLibrary(): Promise<void> {
    this.library = await getLibrary().catch(() => this.library);
  }

  async refreshHome(): Promise<void> {
    this.feedLoading = true;
    try {
      this.feed = await ytmHome();
    } finally {
      this.feedLoading = false;
    }
  }

  /** Title bar snowflake: start Ice if needed, wake its notch and show it for a moment. */
  async peekIce(): Promise<void> {
    try {
      this.iceStatus = await wakeAndPeekIce();
    } catch (e) {
      this.showNotice(message(e), "error");
    }
  }

  play(track: Track, list?: Track[]): void {
    void audioEngine.playTrack(track, list);
  }

  playShuffled(list: Track[]): void {
    if (list.length === 0) return;
    const order = shuffled(list);
    this.play(order[0], order);
  }

  async playCollection(card: CollectionCard): Promise<void> {
    try {
      const page = await ytmCollection(card.browseId);
      if (page.tracks.length > 0) this.play(page.tracks[0], page.tracks);
    } catch (e) {
      this.showNotice(`Couldn't open "${card.title}": ${message(e)}`, "error");
    }
  }

  async saveCollection(name: string, tracks: Track[]): Promise<void> {
    try {
      const [next] = await saveCollection(name, tracks);
      this.library = next;
      this.showNotice(`Saved "${name}" to your library`, "success");
    } catch (e) {
      this.showNotice(`Couldn't save: ${message(e)}`, "error");
    }
  }

  async download(track: Track): Promise<void> {
    try {
      this.library = await downloadTrackOffline(track);
      this.showNotice(`Downloaded "${track.title}"`, "success");
    } catch (e) {
      this.showNotice(`Couldn't download "${track.title}": ${message(e)}`, "error");
    }
  }

  /** Downloads one song at a time so playback and the feed keep their bandwidth. */
  async downloadAll(tracks: Track[]): Promise<void> {
    if (this.downloading || tracks.length === 0) return;
    this.downloading = true;
    let failed = 0;
    try {
      for (const [i, track] of tracks.entries()) {
        this.showNotice(`Downloading ${i + 1} of ${tracks.length}: ${track.title}`, "info", "download-all");
        try {
          this.library = await downloadTrackOffline(track);
        } catch {
          failed += 1;
        }
      }
    } finally {
      this.downloading = false;
    }
    const done = formatCount(tracks.length - failed, "song");
    if (failed > 0) this.showNotice(`Downloaded ${done}, ${failed} failed`, "error", "download-all");
    else this.showNotice(`Downloaded ${done}`, "success", "download-all");
  }

  async toggleLike(track: Track): Promise<void> {
    try {
      const next = await toggleLikeTrack(track);
      this.library = next;
      const liked = next.liked.some((t) => t.id === track.id);
      if (get(playerStore).currentTrack?.id === track.id) {
        playerStore.update((s) => (s.currentTrack ? { ...s, currentTrack: { ...s.currentTrack, liked } } : s));
      }
      this.showNotice(liked ? `Added "${track.title}" to Favorites` : `Removed "${track.title}" from Favorites`, "success");
    } catch (e) {
      playerStore.update((s) => ({ ...s, error: message(e) }));
    }
  }

  /** A new playlist, with `initialTrack` in it or (without one) opened right away. */
  async createPlaylist(name: string, initialTrack: Track | null = null): Promise<void> {
    const next = await createPlaylist(name, initialTrack);
    this.library = next;
    const created = next.playlists[next.playlists.length - 1];
    if (created && !initialTrack) this.router.navigate("library", created.id);
    this.showNotice(
      initialTrack ? `Created "${name}" and added "${initialTrack.title}"` : `Created playlist "${name}"`,
      "success",
    );
  }

  /** A new song order for a playlist: shown at once, then saved (Rust checks it is the same songs). */
  async reorderPlaylist(playlistId: string, trackIds: string[]): Promise<void> {
    const playlists = this.library.playlists.map((p) => (p.id === playlistId ? { ...p, trackIds } : p));
    this.library = { ...this.library, playlists };
    // Rust refused (the playlist changed meanwhile): show what it really holds.
    if (isTauriEnv() && !(await this.apply(reorderPlaylist(playlistId, trackIds)))) await this.reloadLibrary();
  }

  async duplicatePlaylist(playlistId: string): Promise<void> {
    const name = this.library.playlists.find((p) => p.id === playlistId)?.name ?? "playlist";
    await this.apply(duplicatePlaylist(playlistId), `Made a copy of "${name}"`);
  }

  async setPlaylistFolder(playlistId: string, folder: string | null): Promise<void> {
    await this.apply(setPlaylistFolder(playlistId, folder), folder ? `Moved to "${folder}"` : "Moved out of its folder");
  }

  /** "Keep downloaded" (plan F14): Rust downloads the playlist's songs now and as they arrive. */
  async setKeepDownloaded(playlistId: string, on: boolean): Promise<void> {
    await this.apply(
      setPlaylistKeepDownloaded(playlistId, on),
      on ? "Its songs download now, and new ones as they're added" : "New songs won't download on their own",
    );
  }

  async renamePlaylistFolder(from: string, to: string): Promise<void> {
    await this.apply(renamePlaylistFolder(from, to), to.trim() ? `Renamed the folder to "${to.trim()}"` : `Ungrouped "${from}"`);
  }

  async ignoreRecommendation(playlistId: string, track: Track): Promise<void> {
    if (!isTauriEnv()) return;
    await this.apply(ignorePlaylistRecommendation(playlistId, track));
  }

  async unignoreRecommendation(playlistId: string, trackId: string): Promise<void> {
    if (!isTauriEnv()) return;
    await this.apply(unignorePlaylistRecommendation(playlistId, trackId));
  }

  async clearIgnoredRecommendations(playlistId: string): Promise<void> {
    if (!isTauriEnv()) return;
    await this.apply(clearPlaylistIgnoredRecommendations(playlistId), "Ignored recommendations reset");
  }

  async toggleInPlaylist(playlistId: string, track: Track, inPlaylist: boolean): Promise<void> {
    if (inPlaylist) {
      this.library = await removeFromPlaylist(playlistId, track.id);
      this.showNotice(`Removed "${track.title}" from playlist`, "success");
    } else {
      this.library = await addToPlaylist(playlistId, track);
      this.showNotice(`Added "${track.title}" to playlist`, "success");
    }
  }

  /** Lyrics timing for one song: shown at once, then saved (Rust clamps and rounds it). */
  async setLyricsOffset(trackId: string, offsetMs: number): Promise<void> {
    const lyricsOffsets = { ...this.library.lyricsOffsets };
    if (offsetMs === 0) delete lyricsOffsets[trackId];
    else lyricsOffsets[trackId] = offsetMs;
    this.library = { ...this.library, lyricsOffsets };
    if (isTauriEnv()) await this.apply(setLyricsOffset(trackId, offsetMs));
  }

  /** Saves (or with null removes) a song's tap-to-sync times. */
  async saveLyricsSync(trackId: string, sync: LyricsSync | null): Promise<boolean> {
    if (!isTauriEnv()) return false;
    return this.apply(saveLyricsSync(trackId, sync), sync ? "Lyrics timing saved for this song" : "Lyrics timing removed");
  }

  async updateSettings(patch: Partial<PandoraSettings>): Promise<void> {
    const merged: PandoraSettings = { ...this.library.settings, ...patch };
    this.library = { ...this.library, settings: merged };
    audioEngine.applySettings(merged);
    if (!isTauriEnv()) return;
    try {
      this.library = await savePandoraSettings(merged);
    } catch (e) {
      this.showNotice(`Could not save setting: ${message(e)}`, "error");
    }
  }

  async resetSettings(): Promise<void> {
    if (isTauriEnv()) this.library = await resetPandoraSettings();
    else this.library = { ...this.library, settings: { ...DEFAULT_PANDORA_SETTINGS } };
    audioEngine.applySettings(this.library.settings);
    audioEngine.updateEq(this.library.eq);
    this.showNotice("Pandora settings and EQ reset to defaults", "success");
  }

  async setModePref(pref: IceModePref): Promise<void> {
    this.library = { ...this.library, iceModePref: pref };
    if (!isTauriEnv()) return;
    try {
      this.iceStatus = await setIceModePref(pref);
      this.iceSnapshot = await getIceSnapshot();
      this.showNotice(`Ice engine preference set to ${pref}`, "success");
    } catch (e) {
      this.showNotice(message(e), "error");
    }
  }
}
