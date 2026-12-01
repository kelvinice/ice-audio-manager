//! Local-first privacy database (`%APPDATA%\Pandora\library.json`), local folder scanner,
//! and offline audio cache (`%LOCALAPPDATA%\Pandora\cache`).

use std::collections::HashSet;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::http;
use crate::local_tags;
use crate::models::{
    EqState, LYRICS_OFFSET_MAX_MS, LYRICS_OFFSET_STEP_MS, LYRICS_SYNC_MAX_KEY, LYRICS_SYNC_MAX_LINES,
    LYRICS_SYNC_MAX_MS, LibraryState, LyricsSync, PandoraSettings, Playlist, PlaylistLink, RecognizedTrack, Track,
};
use crate::persist;
use crate::ytmusic::YtMusicClient;

const AUDIO_EXTENSIONS: &[&str] = &["mp3", "flac", "wav", "ogg", "m4a", "opus", "aac", "weba", "webm"];
static PLAYLIST_SEQ: AtomicU64 = AtomicU64::new(1);

pub struct LibraryStore {
    db_path: PathBuf,
    cache_dir: PathBuf,
    state: Mutex<LibraryState>,
    /// Songs being downloaded right now: a second request for one is refused instead of writing the same file twice.
    downloading: Mutex<HashSet<String>>,
}

/// Takes a song off `LibraryStore::downloading` when its download ends, however it ends.
struct DownloadGuard<'a> {
    set: &'a Mutex<HashSet<String>>,
    id: String,
}

impl Drop for DownloadGuard<'_> {
    fn drop(&mut self) {
        self.set.lock().unwrap_or_else(|e| e.into_inner()).remove(&self.id);
    }
}

impl LibraryStore {
    pub fn load() -> Self {
        let appdata = std::env::var_os("APPDATA").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("."));
        let localappdata = std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(|| appdata.clone());
        let db_path = appdata.join("Pandora").join("library.json");
        let cache_dir = localappdata.join("Pandora").join("cache");
        Self::load_at(db_path, cache_dir)
    }

    pub fn load_at(db_path: PathBuf, cache_dir: PathBuf) -> Self {
        let _ = std::fs::create_dir_all(&cache_dir);

        let mut loaded: LibraryState =
            std::fs::read_to_string(&db_path).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();

        loaded.settings.upgrade();
        sync_track_flags(&cache_dir, &mut loaded);
        Self { db_path, cache_dir, state: Mutex::new(loaded), downloading: Mutex::new(HashSet::new()) }
    }

    pub fn cache_file_for(&self, track_id: &str) -> Option<PathBuf> {
        let safe = sanitize_id(track_id);
        let p = self.cache_dir.join(format!("{safe}.audio"));
        p.is_file().then_some(p)
    }

    pub fn db_path(&self) -> &Path {
        &self.db_path
    }

    pub fn cache_dir(&self) -> &Path {
        &self.cache_dir
    }

    pub fn snapshot(&self) -> LibraryState {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        sync_track_flags(&self.cache_dir, &mut guard);
        guard.clone()
    }

    pub fn toggle_like(&self, mut track: Track) -> LibraryState {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(pos) = guard.liked.iter().position(|t| t.id == track.id) {
            guard.liked.remove(pos);
            track.liked = false;
        } else {
            track.liked = true;
            guard.liked.insert(0, track.clone());
        }
        guard.tracks_index.insert(track.id.clone(), track);
        sync_track_flags(&self.cache_dir, &mut guard);
        self.save_locked(&guard);
        guard.clone()
    }

    /// Saves a song's lyrics timing, clamped to ±`LYRICS_OFFSET_MAX_MS` and rounded to `LYRICS_OFFSET_STEP_MS`;
    /// 0 (in sync) removes the entry.
    pub fn set_lyrics_offset(&self, track_id: &str, offset_ms: i32) -> LibraryState {
        let clamped = offset_ms.clamp(-LYRICS_OFFSET_MAX_MS, LYRICS_OFFSET_MAX_MS);
        let rounded = (clamped as f32 / LYRICS_OFFSET_STEP_MS as f32).round() as i32 * LYRICS_OFFSET_STEP_MS;
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        if track_id.is_empty() {
            return guard.clone();
        }
        if rounded == 0 {
            guard.lyrics_offsets.remove(track_id);
        } else {
            guard.lyrics_offsets.insert(track_id.to_string(), rounded);
        }
        self.save_locked(&guard);
        guard.clone()
    }

    /// Saves (or with `None` / no taps, removes) a song's tap-to-sync times. Saving also clears the song's offset:
    /// taps are taken at the real play position, so an offset on top would shift them again.
    pub fn save_lyrics_sync(&self, track_id: &str, sync: Option<LyricsSync>) -> Result<LibraryState, String> {
        if track_id.is_empty() {
            return Err("No song to save lyrics timing for".into());
        }
        let sync = sync.filter(|s| s.times_ms.iter().any(Option::is_some));
        if let Some(s) = &sync {
            if s.key.is_empty() || s.key.len() > LYRICS_SYNC_MAX_KEY || s.times_ms.len() > LYRICS_SYNC_MAX_LINES {
                return Err("These lyrics can't be synced".into());
            }
            if s.times_ms.iter().flatten().any(|&ms| ms > LYRICS_SYNC_MAX_MS) {
                return Err("A tapped time is past the end of any song".into());
            }
        }
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        match sync {
            Some(s) => {
                guard.lyrics_syncs.insert(track_id.to_string(), s);
                guard.lyrics_offsets.remove(track_id);
            }
            None => {
                guard.lyrics_syncs.remove(track_id);
            }
        }
        self.save_locked(&guard);
        Ok(guard.clone())
    }

    /// Applies `edit` under the lock and saves only when it succeeds (`playlist_edit.rs` uses this).
    pub fn update(&self, edit: impl FnOnce(&mut LibraryState) -> Result<(), String>) -> Result<LibraryState, String> {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        edit(&mut guard)?;
        self.save_locked(&guard);
        Ok(guard.clone())
    }

    /// Ignored recommendation ids and any known `Track` entries for `playlist_id` (`recommend.rs`).
    pub fn ignored_for_playlist(&self, playlist_id: &str) -> (Vec<String>, Vec<Track>) {
        let guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        let Some(pl) = guard.playlists.iter().find(|p| p.id == playlist_id) else {
            return (Vec::new(), Vec::new());
        };
        let ids = pl.ignored_track_ids.clone();
        let tracks = ids.iter().filter_map(|id| guard.tracks_index.get(id).cloned()).collect();
        (ids, tracks)
    }

    /// A fresh playlist id (`pl-<ms>-<seq>`).
    pub fn new_playlist_id() -> String {
        let seq = PLAYLIST_SEQ.fetch_add(1, Ordering::Relaxed);
        format!("pl-{}-{seq}", now_ms())
    }

    pub fn record_history(&self, mut track: Track) -> LibraryState {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(existing) = guard.tracks_index.get(&track.id) {
            if track.artwork_url.is_none() {
                track.artwork_url = existing.artwork_url.clone();
            }
            if track.duration_ms.is_none() {
                track.duration_ms = existing.duration_ms;
            }
        }
        track.liked = guard.liked.iter().any(|t| t.id == track.id);
        guard.history.retain(|t| t.id != track.id);
        guard.history.insert(0, track.clone());
        guard.history.truncate(100);
        guard.tracks_index.insert(track.id.clone(), track);
        sync_track_flags(&self.cache_dir, &mut guard);
        self.save_locked(&guard);
        guard.clone()
    }

    pub fn create_playlist(&self, name: &str, initial_track: Option<Track>) -> Result<LibraryState, String> {
        let clean = name.trim();
        if clean.is_empty() {
            return Err("Playlist name cannot be empty".into());
        }
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        let seq = PLAYLIST_SEQ.fetch_add(1, Ordering::Relaxed);
        let id = format!("pl-{}-{seq}", now_ms());
        let now = now_ms();
        let mut playlist = Playlist {
            id,
            name: clean.to_string(),
            track_ids: Vec::new(),
            created_at_ms: now,
            link: None,
            folder: None,
            keep_downloaded: false,
            added_at_ms: Default::default(),
            ignored_track_ids: Vec::new(),
        };
        if let Some(track) = initial_track {
            playlist.push_track(track.id.clone(), now);
            guard.tracks_index.insert(track.id.clone(), track);
        }
        guard.playlists.push(playlist);
        sync_track_flags(&self.cache_dir, &mut guard);
        self.save_locked(&guard);
        Ok(guard.clone())
    }

    pub fn rename_playlist(&self, playlist_id: &str, name: &str) -> Result<LibraryState, String> {
        let clean = name.trim();
        if clean.is_empty() {
            return Err("Playlist name cannot be empty".into());
        }
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        let pl =
            guard.playlists.iter_mut().find(|p| p.id == playlist_id).ok_or_else(|| "Playlist not found".to_string())?;
        pl.name = clean.to_string();
        self.save_locked(&guard);
        Ok(guard.clone())
    }

    pub fn delete_playlist(&self, playlist_id: &str) -> LibraryState {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        guard.playlists.retain(|p| p.id != playlist_id);
        self.save_locked(&guard);
        guard.clone()
    }

    pub fn add_to_playlist(&self, playlist_id: &str, track: Track) -> Result<LibraryState, String> {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        guard.tracks_index.insert(track.id.clone(), track.clone());
        let pl =
            guard.playlists.iter_mut().find(|p| p.id == playlist_id).ok_or_else(|| "Playlist not found".to_string())?;
        pl.push_track(track.id, now_ms());
        sync_track_flags(&self.cache_dir, &mut guard);
        self.save_locked(&guard);
        Ok(guard.clone())
    }

    pub fn remove_from_playlist(&self, playlist_id: &str, track_id: &str) -> LibraryState {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(pl) = guard.playlists.iter_mut().find(|p| p.id == playlist_id) {
            pl.retain_tracks(|id| id != track_id);
        }
        self.save_locked(&guard);
        guard.clone()
    }

    pub fn create_playlist_with_tracks(
        &self,
        name: &str,
        tracks: Vec<Track>,
        link: Option<PlaylistLink>,
    ) -> Result<(LibraryState, Playlist), String> {
        let clean = name.trim();
        if clean.is_empty() {
            return Err("Playlist name cannot be empty".into());
        }
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        let seq = PLAYLIST_SEQ.fetch_add(1, Ordering::Relaxed);
        let id = format!("pl-{}-{seq}", now_ms());
        let mut seen = HashSet::new();
        let mut track_ids = Vec::with_capacity(tracks.len());
        for mut track in tracks {
            if !seen.insert(track.id.clone()) {
                continue;
            }
            track.liked = guard.liked.iter().any(|t| t.id == track.id);
            track_ids.push(track.id.clone());
            guard.tracks_index.insert(track.id.clone(), track);
        }
        let now = now_ms();
        let created = Playlist {
            id,
            name: clean.to_string(),
            added_at_ms: track_ids.iter().map(|id| (id.clone(), now)).collect(),
            track_ids,
            created_at_ms: now,
            link,
            folder: None,
            keep_downloaded: false,
            ignored_track_ids: Vec::new(),
        };
        guard.playlists.push(created.clone());
        sync_track_flags(&self.cache_dir, &mut guard);
        self.save_locked(&guard);
        Ok((guard.clone(), created))
    }

    /// Applies a reviewed sync: appends `added` (skipping songs already there), drops `remove_ids`, saves `link`.
    pub fn apply_playlist_sync(
        &self,
        playlist_id: &str,
        added: Vec<Track>,
        remove_ids: &[String],
        mut link: PlaylistLink,
    ) -> Result<LibraryState, String> {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        let index =
            guard.playlists.iter().position(|p| p.id == playlist_id).ok_or_else(|| "Playlist not found".to_string())?;
        let mut new_ids = Vec::with_capacity(added.len());
        for mut track in added {
            track.liked = guard.liked.iter().any(|t| t.id == track.id);
            new_ids.push(track.id.clone());
            guard.tracks_index.insert(track.id.clone(), track);
        }
        let now = now_ms();
        let playlist = &mut guard.playlists[index];
        playlist.retain_tracks(|id| !remove_ids.iter().any(|r| r == id));
        for id in new_ids {
            playlist.push_track(id, now);
        }
        link.synced_at_ms = now;
        playlist.link = Some(link);
        sync_track_flags(&self.cache_dir, &mut guard);
        self.save_locked(&guard);
        Ok(guard.clone())
    }

    pub fn save_eq(&self, eq: EqState) -> LibraryState {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        guard.eq = eq;
        self.save_locked(&guard);
        guard.clone()
    }

    pub fn set_ice_mode_pref(&self, pref: &str) -> LibraryState {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        guard.ice_mode_pref = match pref {
            "embedded" | "connected" => pref.to_string(),
            _ => "auto".into(),
        };
        self.save_locked(&guard);
        guard.clone()
    }

    pub fn save_settings(&self, mut settings: PandoraSettings) -> LibraryState {
        settings.clamp();
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        guard.settings = settings;
        self.save_locked(&guard);
        guard.clone()
    }

    pub fn reset_settings(&self) -> LibraryState {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        guard.settings = PandoraSettings::default();
        guard.eq = EqState::default();
        self.save_locked(&guard);
        guard.clone()
    }

    pub fn close_to_tray(&self) -> bool {
        self.state.lock().unwrap_or_else(|e| e.into_inner()).settings.close_to_tray
    }

    pub fn add_recognition_history(&self, mut item: RecognizedTrack) -> LibraryState {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(m) = item.matched_track.as_mut() {
            m.liked = guard.liked.iter().any(|t| t.id == m.id);
            guard.tracks_index.insert(m.id.clone(), m.clone());
        }
        guard.recognition_history.retain(|r| r.id != item.id);
        guard.recognition_history.insert(0, item);
        guard.recognition_history.truncate(50);
        sync_track_flags(&self.cache_dir, &mut guard);
        self.save_locked(&guard);
        guard.clone()
    }

    pub fn delete_recognition_item(&self, id: &str) -> LibraryState {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        guard.recognition_history.retain(|r| r.id != id);
        self.save_locked(&guard);
        guard.clone()
    }

    pub fn clear_recognition_history(&self) -> LibraryState {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        guard.recognition_history.clear();
        self.save_locked(&guard);
        guard.clone()
    }

    pub fn add_local_folder(&self, folder: &str) -> Result<LibraryState, String> {
        let path = PathBuf::from(folder.trim());
        if !path.is_dir() {
            return Err(format!("Folder does not exist: {}", path.display()));
        }
        let canon = path.to_string_lossy().to_string();
        {
            let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
            if !guard.local_folders.iter().any(|f| f.eq_ignore_ascii_case(&canon)) {
                guard.local_folders.push(canon);
            }
        }
        Ok(self.rescan_local())
    }

    pub fn remove_local_folder(&self, folder: &str) -> LibraryState {
        self.state.lock().unwrap_or_else(|e| e.into_inner()).local_folders.retain(|f| !f.eq_ignore_ascii_case(folder));
        self.rescan_local()
    }

    /// Scans the local folders again. Reading tags takes a while, so the scan runs without holding the library lock
    /// (other commands keep working); only the folder list is read before and the result applied after.
    pub fn rescan_local(&self) -> LibraryState {
        let folders = self.state.lock().unwrap_or_else(|e| e.into_inner()).local_folders.clone();
        let found = scan_folders(&folders);
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        if guard.local_folders == folders {
            apply_scan(&mut guard, found);
            self.save_locked(&guard);
        }
        guard.clone()
    }

    /// Local songs scanned before tags were read (none has a length): worth one rescan at startup.
    pub fn needs_tag_scan(&self) -> bool {
        let guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        !guard.local_tracks.is_empty() && guard.local_tracks.iter().all(|t| t.duration_ms.is_none())
    }

    /// The file behind a local track id (for its cover), if the library knows it.
    pub fn local_path_for(&self, track_id: &str) -> Option<PathBuf> {
        let guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        let track = guard.tracks_index.get(track_id).filter(|t| t.source == "local")?;
        track.local_path.as_ref().map(PathBuf::from)
    }

    pub fn download_track(&self, track: Track, ytm: &YtMusicClient) -> Result<LibraryState, String> {
        if track.source != "ytmusic" {
            return Err("Only YouTube Music tracks can be cached offline".into());
        }
        if !self.downloading.lock().unwrap_or_else(|e| e.into_inner()).insert(track.id.clone()) {
            return Err(format!("\"{}\" is already downloading", track.title));
        }
        let _guard = DownloadGuard { set: &self.downloading, id: track.id.clone() };
        let resolved = ytm.resolve_stream(&track.id)?;
        let safe = sanitize_id(&track.id);
        let tmp = self.cache_dir.join(format!("{safe}.audio.part"));
        let target = self.cache_dir.join(format!("{safe}.audio"));
        let mut file = std::fs::File::create(&tmp).map_err(|e| format!("Cache create error: {e}"))?;

        const CHUNK: u64 = 524_288;
        let mut total = resolved.content_length;
        let mut pos: u64 = 0;
        loop {
            let chunk_end = match total {
                Some(t) => pos.saturating_add(CHUNK - 1).min(t.saturating_sub(1)),
                None => pos.saturating_add(CHUNK - 1),
            };
            let range_val = format!("bytes={pos}-{chunk_end}");
            let mut headers = vec![("Range", range_val.as_str())];
            if let Some(ua) = resolved.user_agent.as_deref() {
                headers.push(("User-Agent", ua));
            }
            let stream =
                http::open_request("GET", &resolved.url, &headers, None, resolved.user_agent.as_deref(), 30_000)?;
            if !(200..=299).contains(&stream.meta.status) {
                let _ = std::fs::remove_file(&tmp);
                return Err(format!("Download failed with HTTP {}", stream.meta.status));
            }
            if total.is_none() {
                total = stream.meta.content_range.as_deref().and_then(crate::proxy::parse_total_from_content_range);
            }
            let bytes = stream.read_all((CHUNK as usize) + 65_536)?;
            if bytes.is_empty() {
                break;
            }
            file.write_all(&bytes).map_err(|e| format!("Cache write error: {e}"))?;
            pos = pos.saturating_add(bytes.len() as u64);
            if let Some(t) = total {
                if pos >= t {
                    break;
                }
            } else if (bytes.len() as u64) < CHUNK {
                break;
            }
        }
        file.sync_all().map_err(|e| format!("Cache sync error: {e}"))?;
        drop(file);
        std::fs::rename(&tmp, &target).map_err(|e| format!("Cache commit error: {e}"))?;

        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        let mut stored = track;
        stored.cached = true;
        guard.tracks_index.insert(stored.id.clone(), stored);
        sync_track_flags(&self.cache_dir, &mut guard);
        self.save_locked(&guard);
        Ok(guard.clone())
    }

    pub fn delete_cached_track(&self, track_id: &str) -> LibraryState {
        let safe = sanitize_id(track_id);
        let _ = std::fs::remove_file(self.cache_dir.join(format!("{safe}.audio")));
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        sync_track_flags(&self.cache_dir, &mut guard);
        self.save_locked(&guard);
        guard.clone()
    }

    pub fn clear_offline_cache(&self) -> LibraryState {
        if let Ok(entries) = std::fs::read_dir(&self.cache_dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.extension().and_then(|e| e.to_str()) == Some("audio") {
                    let _ = std::fs::remove_file(p);
                }
            }
        }
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        sync_track_flags(&self.cache_dir, &mut guard);
        self.save_locked(&guard);
        guard.clone()
    }

    fn save_locked(&self, state: &LibraryState) {
        persist::write_json_atomic(&self.db_path, state, "library");
    }
}

fn scan_folders(folders: &[String]) -> Vec<Track> {
    let mut found = Vec::new();
    let mut seen_paths = HashSet::new();
    for folder in folders {
        scan_dir(Path::new(folder), 0, &mut found, &mut seen_paths);
    }
    found
}

fn apply_scan(state: &mut LibraryState, mut found: Vec<Track>) {
    let liked_set: HashSet<&str> = state.liked.iter().map(|t| t.id.as_str()).collect();
    for t in &mut found {
        t.liked = liked_set.contains(t.id.as_str());
    }
    for t in &found {
        state.tracks_index.insert(t.id.clone(), t.clone());
    }
    state.local_tracks = found;
}

fn scan_dir(dir: &Path, depth: usize, out: &mut Vec<Track>, seen: &mut HashSet<String>) {
    if depth > 4 {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir() {
            scan_dir(&p, depth + 1, out, seen);
            continue;
        }
        let Some(ext) = p.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase) else {
            continue;
        };
        if !AUDIO_EXTENSIONS.contains(&ext.as_str()) {
            continue;
        }
        let full = p.to_string_lossy().to_string();
        if !seen.insert(full.to_ascii_lowercase()) {
            continue;
        }
        let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("Unknown Track").trim().to_string();
        let (artist, title) = if let Some((a, t)) = stem.split_once(" - ") {
            (a.trim().to_string(), t.trim().to_string())
        } else {
            let parent_name =
                p.parent().and_then(|d| d.file_name()).and_then(|n| n.to_str()).unwrap_or("Local Library").to_string();
            (parent_name, stem)
        };
        let album =
            p.parent().and_then(|d| d.file_name()).and_then(|n| n.to_str()).unwrap_or("Local Files").to_string();
        let id = format!("local-{:016x}", fnv1a_64(full.as_bytes()));
        // The file's own tags win over names; missing fields keep the name-based guess.
        let tags = local_tags::read_tags(&p).unwrap_or_default();
        let artwork_url = tags.has_cover.then(|| local_tags::cover_marker(&id));
        out.push(Track {
            title: tags.title.unwrap_or(title),
            artist: tags.artist.unwrap_or(artist),
            album: tags.album.unwrap_or(album),
            duration_ms: tags.duration_ms,
            artwork_url,
            id,
            source: "local".into(),
            local_path: Some(full),
            cached: true,
            liked: false,
        });
    }
}

fn sync_track_flags(cache_dir: &Path, state: &mut LibraryState) {
    let mut ids = Vec::new();
    let mut total_bytes = 0u64;
    if let Ok(entries) = std::fs::read_dir(cache_dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.extension().and_then(|e| e.to_str()) == Some("audio") {
                if let Some(stem) = p.file_stem().and_then(|s| s.to_str()) {
                    ids.push(stem.to_string());
                }
                if let Ok(meta) = entry.metadata() {
                    total_bytes = total_bytes.saturating_add(meta.len());
                }
            }
        }
    }
    let cached_set: HashSet<String> = ids.iter().cloned().collect();
    let liked_set: HashSet<String> = state.liked.iter().map(|t| t.id.clone()).collect();

    for t in &mut state.liked {
        t.liked = true;
        if t.source == "ytmusic" {
            t.cached = cached_set.contains(&t.id);
        }
    }
    for t in &mut state.history {
        t.liked = liked_set.contains(&t.id);
        if t.source == "ytmusic" {
            t.cached = cached_set.contains(&t.id);
        }
    }
    for t in &mut state.local_tracks {
        t.liked = liked_set.contains(&t.id);
    }
    for t in state.tracks_index.values_mut() {
        t.liked = liked_set.contains(&t.id);
        if t.source == "ytmusic" {
            t.cached = cached_set.contains(&t.id);
        }
    }
    state.cached_ids = ids;
    state.cache_bytes = total_bytes;
}

fn sanitize_id(id: &str) -> String {
    id.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' }).collect()
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

fn fnv1a_64(bytes: &[u8]) -> u64 {
    let mut h = 0xcbf29ce484222325_u64;
    for b in bytes {
        h ^= u64::from(*b);
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_track(id: &str) -> Track {
        Track {
            id: id.into(),
            source: "ytmusic".into(),
            title: "Silver Lining".into(),
            artist: "Laufey".into(),
            album: "A Matter of Time".into(),
            duration_ms: Some(198_000),
            artwork_url: Some("https://yt3.googleusercontent.com/example".into()),
            local_path: None,
            cached: false,
            liked: false,
        }
    }

    #[test]
    fn sanitize_and_hash_are_deterministic() {
        assert_eq!(sanitize_id("abc-123_X/Y"), "abc-123_X_Y");
        assert_eq!(fnv1a_64(b"hello"), fnv1a_64(b"hello"));
    }

    #[test]
    fn toggle_like_and_record_history_keep_flags_consistent() {
        let dir = std::env::temp_dir().join(format!("pandora-lib-test-like-{}", now_ms()));
        let store = LibraryStore::load_at(dir.join("library.json"), dir.join("cache"));
        let tr = sample_track("f2PdKjdPMmU");

        let s1 = store.toggle_like(tr.clone());
        assert_eq!(s1.liked.len(), 1);
        assert!(s1.tracks_index["f2PdKjdPMmU"].liked);

        // Recording history later with liked=false must preserve liked=true!
        let s2 = store.record_history(tr.clone());
        assert_eq!(s2.liked.len(), 1);
        assert!(s2.history[0].liked);
        assert!(s2.tracks_index["f2PdKjdPMmU"].liked);

        // Unliking removes from liked and clears flag everywhere.
        let s3 = store.toggle_like(tr);
        assert!(s3.liked.is_empty());
        assert!(!s3.history[0].liked);
        assert!(!s3.tracks_index["f2PdKjdPMmU"].liked);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn lyrics_offsets_clamp_round_persist_and_clear() {
        let dir = std::env::temp_dir().join(format!("pandora-lib-test-lyr-{}", now_ms()));
        let store = LibraryStore::load_at(dir.join("library.json"), dir.join("cache"));
        assert_eq!(store.set_lyrics_offset("a", 520).lyrics_offsets.get("a"), Some(&500));
        assert_eq!(store.set_lyrics_offset("b", -99_000).lyrics_offsets.get("b"), Some(&-LYRICS_OFFSET_MAX_MS));
        assert!(store.set_lyrics_offset("", 300).lyrics_offsets.len() == 2);
        let reloaded = LibraryStore::load_at(store.db_path().to_path_buf(), store.cache_dir().to_path_buf());
        assert_eq!(reloaded.snapshot().lyrics_offsets.get("a"), Some(&500));
        assert!(!reloaded.set_lyrics_offset("a", 10).lyrics_offsets.contains_key("a"));
        let old: LibraryState = serde_json::from_str(r#"{"liked":[],"playlists":[],"history":[],"localFolders":[],"localTracks":[],"tracksIndex":{},"cachedIds":[],"cacheBytes":0,"eq":{"enabled":true,"preset":"Flat","bands":[0,0,0,0,0,0,0,0,0,0],"normalize":false,"skipSilence":false,"playbackRate":1.0},"iceModePref":"auto"}"#).unwrap();
        assert!(old.lyrics_offsets.is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn lyrics_syncs_save_validate_clear_offset_and_remove() {
        let dir = std::env::temp_dir().join(format!("pandora-lib-test-sync-{}", now_ms()));
        let store = LibraryStore::load_at(dir.join("library.json"), dir.join("cache"));
        store.set_lyrics_offset("a", 500);
        let sync = LyricsSync { key: "2-abc".into(), times_ms: vec![Some(1000), None] };
        let saved = store.save_lyrics_sync("a", Some(sync.clone())).unwrap();
        assert_eq!(saved.lyrics_syncs.get("a"), Some(&sync));
        assert!(!saved.lyrics_offsets.contains_key("a"));
        let reloaded = LibraryStore::load_at(store.db_path().to_path_buf(), store.cache_dir().to_path_buf());
        assert_eq!(reloaded.snapshot().lyrics_syncs.get("a"), Some(&sync));

        let untapped = LyricsSync { key: "2-abc".into(), times_ms: vec![None, None] };
        assert!(!store.save_lyrics_sync("a", Some(untapped)).unwrap().lyrics_syncs.contains_key("a"));
        assert!(store.save_lyrics_sync("", None).is_err());
        let huge = LyricsSync { key: "1-x".into(), times_ms: vec![Some(LYRICS_SYNC_MAX_MS + 1)] };
        assert!(store.save_lyrics_sync("b", Some(huge)).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn local_scan_prefers_tags_over_names_and_marks_covers() {
        let dir = std::env::temp_dir().join(format!("pandora-lib-test-tags-{}", now_ms()));
        let music = dir.join("music").join("Some Folder");
        std::fs::create_dir_all(&music).unwrap();
        std::fs::write(
            music.join("Wrong Artist - Wrong Title.mp3"),
            crate::local_tags::tests::tagged_mp3(&[0xFF, 0xD8, 0xFF]),
        )
        .unwrap();
        std::fs::write(music.join("Plain Artist - Plain Title.mp3"), b"no tags at all").unwrap();
        let store = LibraryStore::load_at(dir.join("library.json"), dir.join("cache"));
        let state = store.add_local_folder(&dir.join("music").to_string_lossy()).unwrap();
        let tagged = state.local_tracks.iter().find(|t| t.title == "Night Drive").expect("tagged song");
        assert_eq!((tagged.artist.as_str(), tagged.album.as_str()), ("Aurora", "Lights"));
        assert_eq!(tagged.artwork_url, Some(crate::local_tags::cover_marker(&tagged.id)));
        assert_eq!(store.local_path_for(&tagged.id).map(|p| p.ends_with("Wrong Artist - Wrong Title.mp3")), Some(true));
        let plain = state.local_tracks.iter().find(|t| t.title == "Plain Title").expect("untagged song");
        assert_eq!(plain.artist, "Plain Artist");
        assert!(plain.artwork_url.is_none());
        assert!(!store.needs_tag_scan());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn playlist_lifecycle_create_rename_add_remove_delete() {
        let dir = std::env::temp_dir().join(format!("pandora-lib-test-pl-{}", now_ms()));
        let store = LibraryStore::load_at(dir.join("library.json"), dir.join("cache"));
        let t1 = sample_track("trk1");
        let t2 = sample_track("trk2");

        let s1 = store.create_playlist("Chill Mix", Some(t1.clone())).unwrap();
        assert_eq!(s1.playlists.len(), 1);
        let pl_id = s1.playlists[0].id.clone();
        assert_eq!(s1.playlists[0].track_ids, vec!["trk1"]);
        assert_eq!(s1.playlists[0].added_at_ms.get("trk1"), Some(&s1.playlists[0].created_at_ms));

        let s2 = store.rename_playlist(&pl_id, "Late Night").unwrap();
        assert_eq!(s2.playlists[0].name, "Late Night");

        let s3 = store.add_to_playlist(&pl_id, t2).unwrap();
        assert_eq!(s3.playlists[0].track_ids, vec!["trk1", "trk2"]);
        assert!(s3.playlists[0].added_at_ms["trk2"] >= s3.playlists[0].added_at_ms["trk1"]);
        // Adding a song that's already there keeps its first date.
        let first = s3.playlists[0].added_at_ms["trk1"];
        let again = store.add_to_playlist(&pl_id, sample_track("trk1")).unwrap();
        assert_eq!(again.playlists[0].added_at_ms["trk1"], first);

        let s4 = store.remove_from_playlist(&pl_id, "trk1");
        assert_eq!(s4.playlists[0].track_ids, vec!["trk2"]);
        assert_eq!(s4.playlists[0].added_at_ms.keys().collect::<Vec<_>>(), vec!["trk2"]);

        let s5 = store.delete_playlist(&pl_id);
        assert!(s5.playlists.is_empty());

        let t3 = sample_track("trk1");
        let t4 = sample_track("trk2");
        let t5 = sample_track("trk3");
        let (s6, created) =
            store.create_playlist_with_tracks("  Imported Mix  ", vec![t3, t4.clone(), t4, t5], None).unwrap();
        assert_eq!(created.name, "Imported Mix");
        assert_eq!(created.track_ids, vec!["trk1", "trk2", "trk3"]);
        assert_eq!(created.added_at_ms.len(), 3);
        assert!(s6.tracks_index.contains_key("trk3"));

        let link = PlaylistLink {
            service: "ytmusic".into(),
            url: "https://music.youtube.com/playlist?list=PLtest".into(),
            synced_at_ms: 0,
            track_ids: vec!["trk2".into(), "trk4".into()],
            matches: Default::default(),
        };
        let s7 = store
            .apply_playlist_sync(&created.id, vec![sample_track("trk4"), sample_track("trk2")], &["trk1".into()], link)
            .unwrap();
        let synced = s7.playlists.iter().find(|p| p.id == created.id).unwrap();
        assert_eq!(synced.track_ids, vec!["trk2", "trk3", "trk4"]);
        assert_eq!(synced.added_at_ms.keys().collect::<Vec<_>>(), vec!["trk2", "trk3", "trk4"]);
        let saved = synced.link.as_ref().unwrap();
        assert!(saved.synced_at_ms > 0);
        assert_eq!(saved.track_ids, vec!["trk2", "trk4"]);
        let reloaded = LibraryStore::load_at(store.db_path().to_path_buf(), store.cache_dir().to_path_buf()).snapshot();
        assert_eq!(reloaded.playlists[0].link, synced.link);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn settings_persist_clamp_and_load_legacy_library_cleanly() {
        let dir = std::env::temp_dir().join(format!("pandora-lib-test-cfg-{}", now_ms()));
        std::fs::create_dir_all(&dir).unwrap();
        let db_path = dir.join("library.json");
        let legacy_json = serde_json::json!({
            "liked": [sample_track("leg1")],
            "playlists": [],
            "history": [],
            "localFolders": [],
            "localTracks": [],
            "tracksIndex": {},
            "cachedIds": [],
            "cacheBytes": 0,
            "eq": { "enabled": true, "preset": "Bass Boost", "bands": [6,0,0,0,0,0,0,0,0,0], "normalize": true, "skipSilence": false, "playbackRate": 1.0 },
            "iceModePref": "connected"
        });
        std::fs::write(&db_path, serde_json::to_string(&legacy_json).unwrap()).unwrap();

        let store = LibraryStore::load_at(db_path.clone(), dir.join("cache"));
        let snap = store.snapshot();
        assert_eq!(snap.liked.len(), 1);
        assert!(!snap.settings.artwork_accents);
        assert!((snap.settings.default_volume - 0.85).abs() < 0.001);

        let updated = store.save_settings(PandoraSettings {
            theme: crate::models::PandoraTheme::Daylight,
            artwork_accents: true,
            animated_canvas: false,
            show_romaji: false,
            auto_queue_related: false,
            default_volume: 1.8,
            media_session_enabled: false,
            auto_launch_ice_notch: true,
            show_ice_card_in_sidebar: false,
            wavy_progress: false,
            spinning_cover: true,
            close_to_tray: true,
            artwork_cache_mb: 64,
            lyrics_style: crate::models::LyricsStyle::Rain,
            backdrop_motion: crate::models::BackdropMotion::Lively,
            crossfade_seconds: 40.0,
            call_action: crate::models::CallAction::Pause,
            shuffle_mode: crate::models::ShuffleMode::Magic,
            repeat_mode: crate::models::RepeatMode::One,
            experimental: crate::models::ExperimentalSettings {
                smooth_transitions: false,
                beat_pulse: false,
                gentle_sleep: true,
            },
        });
        assert!(updated.settings.artwork_accents);
        assert!((updated.settings.default_volume - 1.0).abs() < 0.001);
        assert!(updated.settings.auto_launch_ice_notch);
        assert!(updated.settings.close_to_tray);
        assert!((updated.settings.crossfade_seconds - crate::models::MAX_CROSSFADE_S).abs() < 0.001);

        let reloaded = LibraryStore::load_at(db_path, dir.join("cache")).snapshot();
        assert_eq!(reloaded.settings.theme, crate::models::PandoraTheme::Daylight);
        assert!(reloaded.settings.artwork_accents);
        assert!(reloaded.settings.auto_launch_ice_notch);
        assert!(reloaded.settings.close_to_tray);
        assert_eq!(reloaded.settings.artwork_cache_mb, 64);
        assert_eq!(reloaded.settings.lyrics_style, crate::models::LyricsStyle::Rain);
        assert_eq!(reloaded.settings.shuffle_mode, crate::models::ShuffleMode::Magic);
        assert_eq!(reloaded.settings.repeat_mode, crate::models::RepeatMode::One);
        assert_eq!(reloaded.settings.backdrop_motion, crate::models::BackdropMotion::Lively);
        assert!((reloaded.settings.crossfade_seconds - crate::models::MAX_CROSSFADE_S).abs() < 0.001);
        assert!(!reloaded.settings.experimental.beat_pulse);
        assert!(reloaded.settings.experimental.gentle_sleep);

        let reset = store.reset_settings();
        assert_eq!(reset.settings.theme, crate::models::PandoraTheme::Midnight);
        assert!(!reset.settings.artwork_accents);
        assert!(!reset.settings.close_to_tray);
        assert_eq!(reset.eq.preset, "Flat");
        assert_eq!(reset.liked.len(), 1);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn older_settings_get_the_default_artwork_budget() {
        let old: PandoraSettings = serde_json::from_str(r#"{"theme":"midnight"}"#).unwrap();
        assert_eq!(old.artwork_cache_mb, 256);
        assert_eq!(old.lyrics_style, crate::models::LyricsStyle::Default);
        assert_eq!(old.backdrop_motion, crate::models::BackdropMotion::Blend);
        assert_eq!(old.experimental, crate::models::ExperimentalSettings::default());
        let partial: PandoraSettings = serde_json::from_str(r#"{"experimental":{"beatPulse":true}}"#).unwrap();
        assert!(partial.experimental.beat_pulse && !partial.experimental.smooth_transitions);
        let odd: PandoraSettings = serde_json::from_str(r#"{"backdropMotion":"wild"}"#).unwrap();
        assert_eq!(odd.backdrop_motion, crate::models::BackdropMotion::Blend);
        let calm: PandoraSettings = serde_json::from_str(r#"{"backdropMotion":"calm"}"#).unwrap();
        assert_eq!(calm.backdrop_motion, crate::models::BackdropMotion::Calm);
        let newer: PandoraSettings = serde_json::from_str(r#"{"lyricsStyle":"branches"}"#).unwrap();
        assert_eq!(newer.lyrics_style, crate::models::LyricsStyle::Default);
        let ice: PandoraSettings = serde_json::from_str(r#"{"theme":"ice"}"#).unwrap();
        assert_eq!(ice.theme, crate::models::PandoraTheme::Ice);
        let ice_light: PandoraSettings = serde_json::from_str(r#"{"theme":"iceLight"}"#).unwrap();
        assert_eq!(ice_light.theme, crate::models::PandoraTheme::IceLight);
        let unknown: PandoraSettings = serde_json::from_str(r#"{"theme":"aurora"}"#).unwrap();
        assert_eq!(unknown.theme, crate::models::PandoraTheme::Midnight);
        // The old on-by-default switch no longer turns artwork accents on.
        let legacy: PandoraSettings = serde_json::from_str(r#"{"dynamicTheme":true}"#).unwrap();
        assert!(!legacy.artwork_accents);
        assert_eq!(old.crossfade_seconds, 0.0);
        assert_eq!(old.call_action, crate::models::CallAction::Off);
        let call: PandoraSettings = serde_json::from_str(r#"{"callAction":"duck"}"#).unwrap();
        assert_eq!(call.call_action, crate::models::CallAction::Duck);
        let newer: PandoraSettings = serde_json::from_str(r#"{"callAction":"fadeOut"}"#).unwrap();
        assert_eq!(newer.call_action, crate::models::CallAction::Off);
        assert_eq!(old.shuffle_mode, crate::models::ShuffleMode::Off);
        assert_eq!(old.repeat_mode, crate::models::RepeatMode::Off);
        let modes: PandoraSettings = serde_json::from_str(r#"{"shuffleMode":"magic","repeatMode":"all"}"#).unwrap();
        assert_eq!(
            (modes.shuffle_mode, modes.repeat_mode),
            (crate::models::ShuffleMode::Magic, crate::models::RepeatMode::All)
        );
        let odd: PandoraSettings = serde_json::from_str(r#"{"shuffleMode":"smart","repeatMode":"twice"}"#).unwrap();
        assert_eq!(
            (odd.shuffle_mode, odd.repeat_mode),
            (crate::models::ShuffleMode::Off, crate::models::RepeatMode::Off)
        );
    }

    #[test]
    fn smooth_transitions_graduate_to_a_crossfade_and_are_not_written_back() {
        let mut was_on: PandoraSettings =
            serde_json::from_str(r#"{"experimental":{"smoothTransitions":true,"beatPulse":true}}"#).unwrap();
        was_on.upgrade();
        assert!(was_on.crossfade_seconds > 0.0);
        assert!(!was_on.experimental.smooth_transitions && was_on.experimental.beat_pulse);
        assert!(!serde_json::to_string(&was_on).unwrap().contains("smoothTransitions"));

        let mut chosen: PandoraSettings =
            serde_json::from_str(r#"{"crossfadeSeconds":2,"experimental":{"smoothTransitions":true}}"#).unwrap();
        chosen.upgrade();
        assert_eq!(chosen.crossfade_seconds, 2.0);

        let mut odd: PandoraSettings = serde_json::from_str(r#"{"crossfadeSeconds":-3}"#).unwrap();
        odd.clamp();
        assert_eq!(odd.crossfade_seconds, 0.0);
    }
}
