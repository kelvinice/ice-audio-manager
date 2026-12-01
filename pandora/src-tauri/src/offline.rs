//! "Keep downloaded" playlists (plan F14): songs in a playlist with `keep_downloaded` on are downloaded for offline
//! play as they arrive (added by hand, by a sync, or the switch just turned on). One `pandora-offline` thread does it,
//! one song at a time like the UI's "Download songs". It sleeps on its channel until `wake()` (no timer); a song that
//! fails is skipped until the next wake, so a missing network never makes it spin. Network use only happens for
//! playlists the listener switched on.

use std::collections::HashSet;
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex};

use tauri::{AppHandle, Emitter};

use crate::library::LibraryStore;
use crate::models::{LibraryState, Track};
use crate::ytmusic::YtMusicClient;

pub struct OfflineKeeper {
    tx: Sender<()>,
    rx: Mutex<Option<Receiver<()>>>,
}

impl Default for OfflineKeeper {
    fn default() -> Self {
        let (tx, rx) = mpsc::channel();
        Self { tx, rx: Mutex::new(Some(rx)) }
    }
}

impl OfflineKeeper {
    /// Something may have added songs to a kept playlist: look again.
    pub fn wake(&self) {
        let _ = self.tx.send(());
    }

    /// Starts the thread (once) and checks right away. It ends with the app (its channel closes).
    pub fn start(&self, app: AppHandle, library: Arc<LibraryStore>, ytm: Arc<YtMusicClient>) {
        let Some(rx) = self.rx.lock().unwrap_or_else(|e| e.into_inner()).take() else {
            return;
        };
        let spawned =
            std::thread::Builder::new().name("pandora-offline".into()).spawn(move || run(&rx, &app, &library, &ytm));
        if let Err(error) = spawned {
            tracing::warn!(%error, "Could not start the keep-downloaded thread");
        }
        self.wake();
    }
}

fn run(rx: &Receiver<()>, app: &AppHandle, library: &LibraryStore, ytm: &YtMusicClient) {
    while rx.recv().is_ok() {
        let mut failed: HashSet<String> = HashSet::new();
        loop {
            // Later wakes are covered by looking at the library again.
            while rx.try_recv().is_ok() {}
            let Some(track) = wanted(&library.snapshot()).into_iter().find(|t| !failed.contains(&t.id)) else {
                break;
            };
            match library.download_track(track.clone(), ytm) {
                Ok(state) => {
                    let _ = app.emit("library://changed/v1", &state);
                }
                Err(error) => {
                    tracing::debug!(%error, "Keep downloaded: a song could not be downloaded");
                    failed.insert(track.id);
                }
            }
        }
    }
}

/// Songs of kept playlists that still need downloading: YouTube Music only, not already downloaded, each once, in
/// playlist order.
pub fn wanted(state: &LibraryState) -> Vec<Track> {
    let cached: HashSet<&str> = state.cached_ids.iter().map(String::as_str).collect();
    let mut seen = HashSet::new();
    state
        .playlists
        .iter()
        .filter(|p| p.keep_downloaded)
        .flat_map(|p| p.track_ids.iter())
        .filter(|id| !cached.contains(id.as_str()) && seen.insert(id.as_str()))
        .filter_map(|id| state.tracks_index.get(id))
        .filter(|t| t.source == "ytmusic")
        .cloned()
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::Playlist;

    fn track(id: &str, source: &str) -> Track {
        Track {
            id: id.into(),
            source: source.into(),
            title: id.into(),
            artist: String::new(),
            album: String::new(),
            duration_ms: None,
            artwork_url: None,
            local_path: None,
            cached: false,
            liked: false,
        }
    }

    fn playlist(id: &str, ids: &[&str], keep: bool) -> Playlist {
        Playlist {
            id: id.into(),
            name: id.into(),
            track_ids: ids.iter().map(|s| s.to_string()).collect(),
            created_at_ms: 0,
            link: None,
            folder: None,
            keep_downloaded: keep,
            added_at_ms: Default::default(),
            ignored_track_ids: Vec::new(),
        }
    }

    #[test]
    fn wants_missing_youtube_songs_of_kept_playlists_once() {
        let mut state = LibraryState::default();
        for t in [track("a", "ytmusic"), track("b", "ytmusic"), track("c", "local"), track("d", "ytmusic")] {
            state.tracks_index.insert(t.id.clone(), t);
        }
        state.cached_ids = vec!["b".into()];
        state.playlists = vec![
            playlist("kept", &["a", "b", "c", "ghost"], true),
            playlist("also", &["a", "d"], true),
            playlist("not", &["d"], false),
        ];
        let ids: Vec<String> = wanted(&state).into_iter().map(|t| t.id).collect();
        assert_eq!(ids, vec!["a", "d"]);
        state.playlists[0].keep_downloaded = false;
        state.playlists[1].keep_downloaded = false;
        assert!(wanted(&state).is_empty());
    }
}
