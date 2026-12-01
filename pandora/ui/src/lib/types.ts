export type TrackSource = "ytmusic" | "local" | "demo";

export interface Track {
  id: string;
  source: TrackSource;
  title: string;
  artist: string;
  album: string;
  durationMs: number | null;
  artworkUrl: string | null;
  localPath: string | null;
  cached: boolean;
  liked: boolean;
  // Optional client-side fields for bundled offline demo tracks
  demoDataUrl?: string;
  demoLrc?: string;
}

export interface Playlist {
  id: string;
  name: string;
  trackIds: string[];
  createdAtMs: number;
  /** The Spotify / YouTube Music link it was imported or last synced from. */
  link?: PlaylistLink | null;
  /** The folder it is grouped under (`playlist_edit.rs`); absent = no folder. */
  folder?: string | null;
  /** New songs download on their own (`offline.rs`, plan F14); absent = off. */
  keepDownloaded?: boolean;
  /** When each song was added (song id → ms); songs from before Pandora kept this are absent. */
  addedAtMs?: Record<string, number>;
  /** Song ids hidden from this playlist's recommendations (`recommend.rs`). */
  ignoredTrackIds?: string[];
}

/** Mirrors `models.rs` `PlaylistLink`. */
export interface PlaylistLink {
  service: "spotify" | "ytmusic" | string;
  /** Canonical link (no share tracking, short links resolved). */
  url: string;
  syncedAtMs: number;
  /** Songs that came from the link last time; only these can go missing. */
  trackIds: string[];
  /** Spotify only: link song key → matched YouTube Music id. */
  matches?: Record<string, string>;
}

export interface HomeFeed {
  /** Shelves in YouTube Music's order: song rows (Quick picks) and playlist / album rows. */
  shelves: HomeShelf[];
  /** Every song across the shelves. */
  quickPicks: Track[];
  offlineFallback: boolean;
  error: string | null;
}

export interface HomeShelf {
  title: string;
  strapline: string | null;
  tracks: Track[];
  collections: CollectionCard[];
}

export type CollectionKind = "playlist" | "album" | "artist";

export interface CollectionCard {
  browseId: string;
  kind: CollectionKind;
  title: string;
  subtitle: string;
  artworkUrl: string | null;
}

export interface CollectionPage extends CollectionCard {
  tracks: Track[];
}

export interface SearchResponse {
  query: string;
  tracks: Track[];
  collections: CollectionCard[];
  error: string | null;
}

export interface ParametricBand {
  filterType: string;
  frequency: number;
  gain: number;
  q: number;
}

export interface ParametricEqProfile {
  name: string;
  preamp: number;
  bands: ParametricBand[];
}

export interface EqState {
  enabled: boolean;
  preset: string;
  bands: number[];
  normalize: boolean;
  skipSilence: boolean;
  playbackRate: number;
  parametric?: ParametricEqProfile | null;
}

export interface RecognizedTrack {
  id: string;
  title: string;
  artist: string;
  album: string | null;
  artworkUrl: string | null;
  genre: string | null;
  releaseDate: string | null;
  label: string | null;
  lyricsSnippet: string | null;
  shazamUrl: string | null;
  matchedTrack: Track | null;
  source: "system" | "mic" | string;
  recognizedAtMs: number;
}

export interface RecognitionProgress {
  state: "listening" | "matching" | "done" | "cancelled" | "error";
  elapsedMs: number;
  level: number;
}

export type PandoraTheme = "midnight" | "ice" | "iceLight" | "daylight" | "ember" | "system";

export interface PandoraSettings {
  theme: PandoraTheme;
  /** Buttons and accents follow the playing cover instead of the theme (Rust `artwork_accents`). */
  artworkAccents: boolean;
  animatedCanvas: boolean;
  showRomaji: boolean;
  autoQueueRelated: boolean;
  defaultVolume: number;
  mediaSessionEnabled: boolean;
  autoLaunchIceNotch: boolean;
  showIceCardInSidebar: boolean;
  wavyProgress: boolean;
  spinningCover: boolean;
  closeToTray: boolean;
  /** Disk budget for cached artwork in MiB; 0 keeps artwork in memory only. */
  artworkCacheMb: number;
  lyricsStyle: LyricsStyle;
  backdropMotion: BackdropMotion;
  /** Crossfade between songs in seconds, 0 = off (Rust clamps to 0–`MAX_CROSSFADE_S`). */
  crossfadeSeconds: number;
  /** During a call from Ice's call mode (Rust `CallAction`, `lib/callMode.ts`). */
  callAction: CallAction;
  /** Shuffle and repeat as last chosen (saved on every change, restored at launch). */
  shuffleMode: "off" | "on" | "magic";
  repeatMode: "off" | "all" | "one";
  experimental: ExperimentalSettings;
}

/** Pause, lower Pandora's volume, or keep playing during a call (Rust `CallAction`). */
export type CallAction = "pause" | "duck" | "off";

/** Longest crossfade (Twin: `MAX_CROSSFADE_S` in models.rs). */
export const MAX_CROSSFADE_S = 12;

/** Settings → Experimental (Rust `ExperimentalSettings`), all off by default. */
export interface ExperimentalSettings {
  /** Now Playing's cover pulses on bass kicks. */
  beatPulse: boolean;
  /** The sleep timer fades the music out over its last 30 seconds. */
  gentleSleep: boolean;
}

/**
 * Now Playing's animated background (Rust `BackdropMotion`): the blurred cover under a faint lava lamp (default), slow
 * circles, or Ice's full lava lamp.
 */
export type BackdropMotion = "blend" | "calm" | "lively";

/** Now Playing lyric styles (Rust `LyricsStyle`). */
export type LyricsStyle = "default" | "fisheye" | "rain";

export const DEFAULT_PANDORA_SETTINGS: PandoraSettings = {
  theme: "midnight",
  artworkAccents: false,
  animatedCanvas: true,
  showRomaji: true,
  autoQueueRelated: true,
  defaultVolume: 0.85,
  mediaSessionEnabled: true,
  autoLaunchIceNotch: false,
  showIceCardInSidebar: true,
  wavyProgress: true,
  spinningCover: false,
  closeToTray: false,
  artworkCacheMb: 256,
  lyricsStyle: "default",
  backdropMotion: "blend",
  crossfadeSeconds: 0,
  callAction: "off",
  shuffleMode: "off",
  repeatMode: "off",
  experimental: { beatPulse: false, gentleSleep: false },
};

export interface AppPaths {
  libraryPath: string;
  cacheDir: string;
  artworkDir: string;
  iceConfigPath: string;
  iceBridgePath: string;
}

export interface LibraryState {
  liked: Track[];
  playlists: Playlist[];
  history: Track[];
  localFolders: string[];
  localTracks: Track[];
  tracksIndex: Record<string, Track>;
  cachedIds: string[];
  cacheBytes: number;
  eq: EqState;
  iceModePref: "auto" | "embedded" | "connected";
  settings: PandoraSettings;
  recognitionHistory: RecognizedTrack[];
  /** Per-song lyrics timing, track id → ms (`lib/lyricOffset.ts`); only adjusted songs. */
  lyricsOffsets: Record<string, number>;
  /** Per-song tap-to-sync line times (`lib/lyricSync.ts`); only synced songs. */
  lyricsSyncs: Record<string, LyricsSync>;
}

/** Tapped line times for one song's lyrics (Rust `LyricsSync`). `timesMs[i]` is null where line `i` wasn't tapped. */
export interface LyricsSync {
  /** The exact lyrics these times belong to (`lyricsKey`). */
  key: string;
  timesMs: (number | null)[];
}

export interface IceStatus {
  mode: "embedded" | "connected" | "fake" | "unavailable";
  standaloneRunning: boolean;
  standaloneExe: string | null;
  configPath: string;
  bridgeConnected: boolean;
  bridgePort: number | null;
  bridgePid: number | null;
  notchExpanded: boolean | null;
  iceVersion: string | null;
  bridgeInfoPath: string;
  error: string | null;
}

export type SpatialMode =
  | "keep"
  | "off"
  | "windowsSonic"
  | "dolbyAtmosHeadphones"
  | "dolbyAtmosHomeTheater"
  | "dolbyAtmosSpeakers"
  | "dtsHeadphoneX"
  | "dtsXUltra"
  | "dtsXHomeTheater";

export interface DeviceSummary {
  id: string;
  name: string;
  flow: "render" | "capture";
  state: string;
  isDefault: boolean;
  isDefaultCommunications: boolean;
  formFactor: number | null;
  isVirtual: boolean;
  spatial: SpatialMode | null;
  lyricsDelayMs: number;
}

export interface VolumeState {
  percent: number;
  muted: boolean;
}

export interface IceSettingsView {
  appearance: {
    theme: string;
    preset: string;
    idleStyle: string;
    notchStyle: string;
    nowPlaying: string;
    movingBackdrop: boolean;
    hibernate: boolean;
  };
  performanceProfile: string;
  lyrics: {
    enabled: boolean;
    onlineLookup: boolean;
    romaji: boolean;
    estimatedWordSync: boolean;
  };
  visualizerSpectrum: boolean;
  callMode: {
    enabled: boolean;
    duckPercent: number;
    holdSecs: number;
  };
}

export interface EngineSnapshot {
  revision: number;
  playback: DeviceSummary[];
  recording: DeviceSummary[];
  disconnected: DeviceSummary[];
  volume: VolumeState | null;
  micMuted: boolean | null;
  micVolume: number | null;
  settings: IceSettingsView;
}

export interface MeterFrame {
  peak: number;
  channels: number[];
  bands?: number[] | null;
}

export interface IceConfigPatch {
  theme?: string;
  notchStyle?: string;
  hibernate?: boolean;
  movingBackdrop?: boolean;
  callModeEnabled?: boolean;
  lyricsEnabled?: boolean;
  lyricsOnlineLookup?: boolean;
  lyricsRomaji?: boolean;
  lyricsEstimatedWordSync?: boolean;
  visualizerSpectrum?: boolean;
  performanceProfile?: string;
}

export interface PandoraLyricWord {
  startMs: number;
  endMs: number;
  text: string;
}

export interface PandoraLyricLine {
  timeMs: number;
  endMs: number | null;
  text: string;
  subtitle: string | null;
  romaji: string | null;
  words: PandoraLyricWord[];
}

export interface PandoraLyrics {
  trackKey: string;
  status: "idle" | "loading" | "synced" | "plain" | "instrumental" | "not_found" | "error";
  source: string | null;
  lines: PandoraLyricLine[];
  plainText: string | null;
  error: string | null;
}

export interface PlaylistImportResult {
  library: LibraryState;
  playlistId: string;
  playlistName: string;
  source: "ytmusic" | "spotify" | "text" | string;
  totalTracks: number;
  importedTracks: number;
  unmatchedTracks: string[];
  note: string | null;
}

/** What a sync would change (`preview_playlist_sync`); sent back as-is to `apply_playlist_sync`. */
export interface PlaylistSyncPlan {
  playlistId: string;
  link: PlaylistLink;
  sourceName: string;
  added: Track[];
  missing: Track[];
  unchanged: number;
  unmatchedTracks: string[];
  totalTracks: number;
  /** False when the link's list was cut short; removing songs is then refused. */
  complete: boolean;
  note: string | null;
}

/** `get_launch_at_sign_in`: Pandora's Run entry (release builds only may change it). */
export interface LaunchAtSignIn {
  enabled: boolean;
  available: boolean;
  reason: string | null;
}

export interface PlaylistImportProgress {
  stage: "fetching" | "matching" | "done" | "cancelled" | "error";
  source: string;
  completed: number;
  total: number;
  matched: number;
  currentTrack: string | null;
}

/** "Your top" time ranges (Rust `StatsRange`): last 4 weeks, last 3 months, everything recorded. */
export type StatsRange = "month" | "quarter" | "all";

/** Listening stats for one range (Rust `ListeningStats`, `stats.rs`). */
export interface ListeningStats {
  range: StatsRange;
  totalMs: number;
  totalPlays: number;
  songCount: number;
  /** When stats started (first listen ever), 0 if none yet. */
  sinceMs: number;
  songs: SongStat[];
  artists: ArtistStat[];
}

export interface SongStat {
  track: Track;
  plays: number;
  listenedMs: number;
}

export interface ArtistStat {
  name: string;
  plays: number;
  listenedMs: number;
  songCount: number;
  artworkUrl: string | null;
  topTrack: Track;
}
