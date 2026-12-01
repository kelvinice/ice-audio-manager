use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    pub id: String,
    /// `"ytmusic" | "local" | "demo"`
    pub source: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_ms: Option<u64>,
    pub artwork_url: Option<String>,
    pub local_path: Option<String>,
    #[serde(default)]
    pub cached: bool,
    #[serde(default)]
    pub liked: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Playlist {
    pub id: String,
    pub name: String,
    pub track_ids: Vec<String>,
    pub created_at_ms: u64,
    /// The Spotify / YouTube Music link it was imported or last synced from (absent in older libraries).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub link: Option<PlaylistLink>,
    /// The folder it is grouped under in the sidebar and library (`playlist_edit.rs`); none = ungrouped.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub folder: Option<String>,
    /// New songs download on their own (`offline.rs`, plan F14). Off by default.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub keep_downloaded: bool,
    /// When each song was added (song id → ms). Songs added before Pandora kept this have none; the UI shows the
    /// playlist's creation date for them.
    #[serde(default, skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    pub added_at_ms: std::collections::BTreeMap<String, u64>,
    /// Song ids hidden from this playlist's recommendations (`recommend.rs`).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub ignored_track_ids: Vec<String>,
}

impl Playlist {
    /// Appends a song that isn't in the playlist yet and notes when. Returns whether it was added.
    pub fn push_track(&mut self, id: String, now_ms: u64) -> bool {
        self.ignored_track_ids.retain(|ignored| ignored != &id);
        if self.track_ids.contains(&id) {
            return false;
        }
        self.added_at_ms.insert(id.clone(), now_ms);
        self.track_ids.push(id);
        true
    }

    /// Keeps only the songs `keep` accepts, forgetting the added dates of the rest.
    pub fn retain_tracks(&mut self, mut keep: impl FnMut(&str) -> bool) {
        self.track_ids.retain(|id| keep(id));
        let left: std::collections::HashSet<&String> = self.track_ids.iter().collect();
        self.added_at_ms.retain(|id, _| left.contains(id));
    }
}

/// A playlist's source link, kept so it can be synced again.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistLink {
    /// `"spotify" | "ytmusic"`
    pub service: String,
    /// Canonical link without share tracking (`si=`, Branch parameters), resolved from short links.
    pub url: String,
    pub synced_at_ms: u64,
    /// Song ids that came from the link last time. Only these are offered for removal when they leave it, so songs
    /// added in Pandora (or kept on an earlier sync) stay.
    #[serde(default)]
    pub track_ids: Vec<String>,
    /// Spotify only: link song (`song_key_of` title + artist) → the YouTube Music id it was matched to, so a sync
    /// reuses earlier matches instead of searching again (a different search result would look like a new song).
    #[serde(default, skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    pub matches: std::collections::BTreeMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeFeed {
    /// Shelves in the order YouTube Music returns them ("Quick picks", editorial rows, new releases, ...).
    pub shelves: Vec<HomeShelf>,
    /// Every playable song across the shelves, in order (hero pick and "play all").
    pub quick_picks: Vec<Track>,
    pub offline_fallback: bool,
    pub error: Option<String>,
}

/// One titled row of the home feed. A shelf holds songs, collections (playlists / albums), or both.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeShelf {
    pub title: String,
    /// Small label above the title ("TOP TUNES RIGHT NOW").
    pub strapline: Option<String>,
    pub tracks: Vec<Track>,
    pub collections: Vec<CollectionCard>,
}

/// A playlist, album or artist tile that opens with `ytm_collection`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionCard {
    pub browse_id: String,
    /// `"playlist" | "album" | "artist"`
    pub kind: String,
    pub title: String,
    pub subtitle: String,
    pub artwork_url: Option<String>,
}

/// A collection opened from the feed: its header plus playable tracks.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionPage {
    pub browse_id: String,
    pub kind: String,
    pub title: String,
    pub subtitle: String,
    pub artwork_url: Option<String>,
    pub tracks: Vec<Track>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResponse {
    pub query: String,
    pub tracks: Vec<Track>,
    #[serde(default)]
    pub collections: Vec<CollectionCard>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParametricBand {
    /// `"PK" | "LSC" | "HSC" | "LPQ" | "HPQ"`
    pub filter_type: String,
    pub frequency: f32,
    pub gain: f32,
    pub q: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParametricEqProfile {
    pub name: String,
    pub preamp: f32,
    pub bands: Vec<ParametricBand>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EqState {
    pub enabled: bool,
    pub preset: String,
    pub bands: [f32; 10],
    pub normalize: bool,
    pub skip_silence: bool,
    pub playback_rate: f32,
    #[serde(default)]
    pub parametric: Option<ParametricEqProfile>,
}

impl Default for EqState {
    fn default() -> Self {
        Self {
            enabled: true,
            preset: "Flat".into(),
            bands: [0.0; 10],
            normalize: false,
            skip_silence: false,
            playback_rate: 1.0,
            parametric: None,
        }
    }
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedTrack {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub artwork_url: Option<String>,
    pub genre: Option<String>,
    pub release_date: Option<String>,
    pub label: Option<String>,
    pub lyrics_snippet: Option<String>,
    pub shazam_url: Option<String>,
    pub matched_track: Option<Track>,
    pub source: String,
    pub recognized_at_ms: u64,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PandoraTheme {
    /// Ice Audio Manager's blue-grey palette.
    Ice,
    /// Ice's light palette (`ice_light`): pale blue-grey surfaces, deep ocean accent.
    IceLight,
    Daylight,
    Ember,
    System,
    #[default]
    #[serde(other)]
    Midnight,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PandoraSettings {
    pub theme: PandoraTheme,
    /// Buttons and other accents take the playing cover's colour instead of the theme's. Off by default; the
    /// older `dynamicTheme` key (on by default) is ignored so every library starts on the theme colour.
    pub artwork_accents: bool,
    pub animated_canvas: bool,
    pub show_romaji: bool,
    pub auto_queue_related: bool,
    pub default_volume: f32,
    pub media_session_enabled: bool,
    pub auto_launch_ice_notch: bool,
    pub show_ice_card_in_sidebar: bool,
    #[serde(default = "default_true")]
    pub wavy_progress: bool,
    #[serde(default)]
    pub spinning_cover: bool,
    #[serde(default)]
    pub close_to_tray: bool,
    /// Disk budget for cached artwork, in MiB (0 keeps artwork in memory only).
    #[serde(default = "default_artwork_cache_mb")]
    pub artwork_cache_mb: u32,
    /// How Now Playing shows synced lyrics.
    #[serde(default)]
    pub lyrics_style: LyricsStyle,
    /// How much Now Playing's animated background moves.
    #[serde(default)]
    pub backdrop_motion: BackdropMotion,
    /// Crossfade between songs, in seconds (0 = off; at most `MAX_CROSSFADE_S`). Graduated from the experimental
    /// "Smooth transitions" (see `upgrade`).
    #[serde(default)]
    pub crossfade_seconds: f32,
    /// What Pandora does when Ice's call mode sees a call (I2). Off by default: Ice already lowers the playing app
    /// while people talk.
    #[serde(default)]
    pub call_action: CallAction,
    /// Shuffle and repeat as last chosen, so they survive a restart (saved on every change).
    #[serde(default)]
    pub shuffle_mode: ShuffleMode,
    #[serde(default)]
    pub repeat_mode: RepeatMode,
    /// Features still being tried out (Settings → Experimental), all off by default.
    #[serde(default)]
    pub experimental: ExperimentalSettings,
}

/// Longest crossfade the setting allows.
pub const MAX_CROSSFADE_S: f32 = 12.0;
/// Crossfade given to people who had the experimental "Smooth transitions" on.
const SMOOTH_TRANSITIONS_CROSSFADE_S: f32 = 5.0;

impl PandoraSettings {
    /// Brings settings saved by older builds forward; called once on load.
    pub fn upgrade(&mut self) {
        if std::mem::take(&mut self.experimental.smooth_transitions) && self.crossfade_seconds <= 0.0 {
            self.crossfade_seconds = SMOOTH_TRANSITIONS_CROSSFADE_S;
        }
    }

    /// Keeps ranged values in range (the UI is not trusted to).
    pub fn clamp(&mut self) {
        self.default_volume = self.default_volume.clamp(0.0, 1.0);
        self.crossfade_seconds =
            if self.crossfade_seconds.is_finite() { self.crossfade_seconds.clamp(0.0, MAX_CROSSFADE_S) } else { 0.0 };
    }
}

/// Settings → Experimental. Each switch is off until the user turns it on.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ExperimentalSettings {
    /// Graduated to `PandoraSettings::crossfade_seconds`: still read from older files (and turned into a crossfade
    /// by `upgrade`), never written again. Don't reuse the key.
    #[serde(skip_serializing)]
    pub smooth_transitions: bool,
    /// Now Playing's cover pulses on bass kicks.
    pub beat_pulse: bool,
    /// The sleep timer fades the music out over its last 30 seconds.
    pub gentle_sleep: bool,
}

/// Shuffle as last chosen (`lib/queue.ts` `ShuffleMode`). Unknown values read as `Off`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ShuffleMode {
    On,
    Magic,
    #[default]
    #[serde(other)]
    Off,
}

/// Repeat as last chosen (`lib/queue.ts` `RepeatMode`). Unknown values read as `Off`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum RepeatMode {
    All,
    One,
    #[default]
    #[serde(other)]
    Off,
}

/// Pandora during a call (Ice's call mode: a call app's audio is playing). Unknown values read as `Off`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CallAction {
    /// Pause, and play again when the call ends (unless the listener pressed play or pause meanwhile).
    Pause,
    /// Lower Pandora's own volume for the whole call.
    Duck,
    /// Keep playing (Ice still lowers the playing app while people talk, if its call mode is on).
    #[default]
    #[serde(other)]
    Off,
}

/// Now Playing's animated background. Unknown values (newer files) read as `Blend`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum BackdropMotion {
    /// Ice notch's lava lamp: nine orbs wandering their own loops, breathing with the bass.
    Lively,
    /// Five soft orbs on slow circles.
    Calm,
    /// The blurred cover with a fainter lava lamp over it, both breathing with the bass.
    #[default]
    #[serde(other)]
    Blend,
}

/// Now Playing lyric styles. Unknown values (newer files) read as `Default`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LyricsStyle {
    /// A lens over the current line: neighbours shrink, fade and blur with distance.
    Fisheye,
    /// One line at a time; words drop in as sung, finished lines fall away letter by letter.
    Rain,
    /// The scrolling list.
    #[default]
    #[serde(other)]
    Default,
}

fn default_artwork_cache_mb() -> u32 {
    256
}

impl Default for PandoraSettings {
    fn default() -> Self {
        Self {
            theme: PandoraTheme::default(),
            artwork_accents: false,
            animated_canvas: true,
            show_romaji: true,
            auto_queue_related: true,
            default_volume: 0.85,
            media_session_enabled: true,
            auto_launch_ice_notch: false,
            show_ice_card_in_sidebar: true,
            wavy_progress: true,
            spinning_cover: false,
            close_to_tray: false,
            artwork_cache_mb: default_artwork_cache_mb(),
            lyrics_style: LyricsStyle::Default,
            backdrop_motion: BackdropMotion::Blend,
            crossfade_seconds: 0.0,
            call_action: CallAction::Off,
            shuffle_mode: ShuffleMode::Off,
            repeat_mode: RepeatMode::Off,
            experimental: ExperimentalSettings::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppPaths {
    pub library_path: String,
    pub cache_dir: String,
    pub artwork_dir: String,
    pub ice_config_path: String,
    pub ice_bridge_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryState {
    pub liked: Vec<Track>,
    pub playlists: Vec<Playlist>,
    pub history: Vec<Track>,
    pub local_folders: Vec<String>,
    pub local_tracks: Vec<Track>,
    pub tracks_index: std::collections::HashMap<String, Track>,
    pub cached_ids: Vec<String>,
    pub cache_bytes: u64,
    pub eq: EqState,
    /// `"auto" | "embedded" | "connected"`
    pub ice_mode_pref: String,
    #[serde(default)]
    pub settings: PandoraSettings,
    #[serde(default)]
    pub recognition_history: Vec<RecognizedTrack>,
    /// Per-song lyrics timing (track id → ms, see `LYRICS_OFFSET_MAX_MS`): added to the play position when lyrics are
    /// looked up, so +500 shows them half a second sooner. Only songs someone adjusted are here.
    #[serde(default)]
    pub lyrics_offsets: std::collections::BTreeMap<String, i32>,
    /// Per-song tap-to-sync line times (track id → `LyricsSync`, `lib/lyricSync.ts`). Only synced songs are here.
    #[serde(default)]
    pub lyrics_syncs: std::collections::BTreeMap<String, LyricsSync>,
}

/// Line start times tapped for one song's lyrics. `key` names the exact lyrics (line count + text hash, made by the
/// UI), so a different version of the lyrics ignores it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsSync {
    pub key: String,
    /// Line `i`'s start in ms, `None` where it wasn't tapped.
    pub times_ms: Vec<Option<u32>>,
}

/// Limits for a saved sync (anything larger is not real lyrics).
pub const LYRICS_SYNC_MAX_LINES: usize = 2_000;
pub const LYRICS_SYNC_MAX_KEY: usize = 64;
pub const LYRICS_SYNC_MAX_MS: u32 = 6 * 60 * 60 * 1000;

/// Largest lyrics offset either way, and the step it is rounded to.
pub const LYRICS_OFFSET_MAX_MS: i32 = 10_000;
pub const LYRICS_OFFSET_STEP_MS: i32 = 50;

impl Default for LibraryState {
    fn default() -> Self {
        Self {
            liked: Vec::new(),
            playlists: Vec::new(),
            history: Vec::new(),
            local_folders: Vec::new(),
            local_tracks: Vec::new(),
            tracks_index: std::collections::HashMap::new(),
            cached_ids: Vec::new(),
            cache_bytes: 0,
            eq: EqState::default(),
            ice_mode_pref: "auto".into(),
            settings: PandoraSettings::default(),
            recognition_history: Vec::new(),
            lyrics_offsets: std::collections::BTreeMap::new(),
            lyrics_syncs: std::collections::BTreeMap::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IceStatus {
    /// `"embedded" | "connected" | "fake" | "unavailable"`
    pub mode: String,
    pub standalone_running: bool,
    pub standalone_exe: Option<String>,
    pub config_path: String,
    pub bridge_connected: bool,
    pub bridge_port: Option<u16>,
    pub bridge_pid: Option<u32>,
    pub notch_expanded: Option<bool>,
    pub ice_version: Option<String>,
    pub bridge_info_path: String,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IceConfigPatch {
    pub theme: Option<String>,
    pub notch_style: Option<String>,
    pub hibernate: Option<bool>,
    pub moving_backdrop: Option<bool>,
    pub call_mode_enabled: Option<bool>,
    pub lyrics_enabled: Option<bool>,
    pub lyrics_online_lookup: Option<bool>,
    pub lyrics_romaji: Option<bool>,
    pub lyrics_estimated_word_sync: Option<bool>,
    pub visualizer_spectrum: Option<bool>,
    pub performance_profile: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PandoraLyricWord {
    pub start_ms: u64,
    pub end_ms: u64,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PandoraLyricLine {
    pub time_ms: u64,
    pub end_ms: Option<u64>,
    pub text: String,
    pub subtitle: Option<String>,
    pub romaji: Option<String>,
    pub words: Vec<PandoraLyricWord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PandoraLyrics {
    pub track_key: String,
    /// `"idle" | "loading" | "synced" | "plain" | "instrumental" | "not_found" | "error"`
    pub status: String,
    pub source: Option<String>,
    pub lines: Vec<PandoraLyricLine>,
    pub plain_text: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistImportResult {
    pub library: LibraryState,
    pub playlist_id: String,
    pub playlist_name: String,
    /// `"ytmusic" | "spotify" | "text"`
    pub source: String,
    pub total_tracks: usize,
    pub imported_tracks: usize,
    pub unmatched_tracks: Vec<String>,
    pub note: Option<String>,
}

/// What a sync would change, shown before anything is saved (`preview_playlist_sync` → `apply_playlist_sync`).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistSyncPlan {
    pub playlist_id: String,
    /// The link to save; its `track_ids` are the songs found in it, in its order.
    pub link: PlaylistLink,
    /// The name on Spotify / YouTube Music.
    pub source_name: String,
    /// In the link, not yet in the playlist.
    pub added: Vec<Track>,
    /// Came from the link before, no longer in it.
    pub missing: Vec<Track>,
    pub unchanged: usize,
    /// Link songs with no YouTube Music match (`Artist — Title`).
    pub unmatched_tracks: Vec<String>,
    pub total_tracks: usize,
    /// `false` when the link's list was cut short (Spotify's page shows 100 songs, YouTube Music stops at 500), so
    /// songs not seen can't be called missing and removing is refused.
    pub complete: bool,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistImportProgress {
    /// `"fetching" | "matching" | "done" | "cancelled" | "error"`
    pub stage: String,
    pub source: String,
    pub completed: usize,
    pub total: usize,
    pub matched: usize,
    pub current_track: Option<String>,
}

/// "Your top" time ranges: the last 4 weeks, the last 3 months, or everything recorded.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum StatsRange {
    #[default]
    Month,
    Quarter,
    All,
}

/// Listening stats for one range (`stats.rs`): totals, then the top songs and artists, best first.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListeningStats {
    pub range: StatsRange,
    pub total_ms: u64,
    pub total_plays: u32,
    /// Distinct songs listened to in the range.
    pub song_count: u32,
    /// When stats started (first listen ever), 0 if none yet.
    pub since_ms: u64,
    pub songs: Vec<SongStat>,
    pub artists: Vec<ArtistStat>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SongStat {
    pub track: Track,
    pub plays: u32,
    pub listened_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistStat {
    pub name: String,
    pub plays: u32,
    pub listened_ms: u64,
    pub song_count: u32,
    /// The cover of the artist's top song.
    pub artwork_url: Option<String>,
    pub top_track: Track,
}
