//! Playlist editing (plan F7): reorder (drag, keyboard or a sort, all as a new order of the same songs), duplicate,
//! and folders. A folder is a name on its playlists (`Playlist.folder`): it exists while a playlist uses it, renaming
//! renames it on all of them, removing it leaves the playlists ungrouped. Pure edits on `LibraryState`; the store
//! saves them (`LibraryStore::update`).

use std::collections::HashSet;

use crate::models::{LibraryState, Playlist, Track};

/// Longest folder name kept.
pub const MAX_FOLDER_LEN: usize = 60;
/// Cap per playlist so ignored recommendation lists stay bounded in `library.json`.
pub const MAX_IGNORED_RECOMMENDATIONS: usize = 500;

fn playlist_mut<'a>(state: &'a mut LibraryState, playlist_id: &str) -> Result<&'a mut Playlist, String> {
    state.playlists.iter_mut().find(|p| p.id == playlist_id).ok_or_else(|| "Playlist not found".to_string())
}

/// Trimmed, at most `MAX_FOLDER_LEN` characters; empty means "no folder".
pub fn clean_folder(name: Option<&str>) -> Option<String> {
    let trimmed = name?.trim();
    (!trimmed.is_empty()).then(|| trimmed.chars().take(MAX_FOLDER_LEN).collect())
}

/// Puts the playlist's songs in `order`, which must be exactly its songs (so a stale order can't drop or add any).
pub fn reorder(state: &mut LibraryState, playlist_id: &str, order: Vec<String>) -> Result<(), String> {
    let playlist = playlist_mut(state, playlist_id)?;
    let current: HashSet<&String> = playlist.track_ids.iter().collect();
    let next: HashSet<&String> = order.iter().collect();
    if order.len() != playlist.track_ids.len() || next.len() != order.len() || current != next {
        return Err("The playlist changed meanwhile; try again".into());
    }
    playlist.track_ids = order;
    Ok(())
}

/// A copy named "<name> (copy)" right after the original, in the same folder, without its sync link (two playlists
/// syncing from one link would fight). Returns the new playlist's id.
pub fn duplicate(state: &mut LibraryState, playlist_id: &str, new_id: String, now_ms: u64) -> Result<String, String> {
    let index =
        state.playlists.iter().position(|p| p.id == playlist_id).ok_or_else(|| "Playlist not found".to_string())?;
    let original = &state.playlists[index];
    let base = format!("{} (copy)", original.name);
    let taken: HashSet<&str> = state.playlists.iter().map(|p| p.name.as_str()).collect();
    let name = (2..)
        .map(|n| format!("{} (copy {n})", original.name))
        .find(|n| !taken.contains(n.as_str()))
        .filter(|_| taken.contains(base.as_str()))
        .unwrap_or(base);
    let copy = Playlist {
        id: new_id.clone(),
        name,
        track_ids: original.track_ids.clone(),
        created_at_ms: now_ms,
        link: None,
        folder: original.folder.clone(),
        keep_downloaded: original.keep_downloaded,
        // The songs' own dates: a copy holds the same songs, added when they were.
        added_at_ms: original.added_at_ms.clone(),
        ignored_track_ids: original.ignored_track_ids.clone(),
    };
    state.playlists.insert(index + 1, copy);
    Ok(new_id)
}

/// Hides `track` from a playlist's recommendations (`recommend.rs`), keeping its metadata in `tracks_index` so other
/// uploads of the same song (`song_key`) are hidden too.
pub fn ignore_recommendation(state: &mut LibraryState, playlist_id: &str, mut track: Track) -> Result<(), String> {
    if track.id.is_empty() {
        return Err("Missing track id".into());
    }
    track.liked = state.liked.iter().any(|t| t.id == track.id);
    track.cached = state.cached_ids.iter().any(|id| id == &track.id);
    let id = track.id.clone();
    state.tracks_index.entry(id.clone()).or_insert(track);
    let playlist = playlist_mut(state, playlist_id)?;
    if !playlist.track_ids.contains(&id) && !playlist.ignored_track_ids.contains(&id) {
        if playlist.ignored_track_ids.len() >= MAX_IGNORED_RECOMMENDATIONS {
            let drop_n = playlist.ignored_track_ids.len() + 1 - MAX_IGNORED_RECOMMENDATIONS;
            playlist.ignored_track_ids.drain(0..drop_n);
        }
        playlist.ignored_track_ids.push(id);
    }
    Ok(())
}

/// Allows a previously ignored song to be recommended for this playlist again.
pub fn unignore_recommendation(state: &mut LibraryState, playlist_id: &str, track_id: &str) -> Result<(), String> {
    playlist_mut(state, playlist_id)?.ignored_track_ids.retain(|id| id != track_id);
    Ok(())
}

/// Clears every ignored recommendation on a playlist.
pub fn clear_ignored_recommendations(state: &mut LibraryState, playlist_id: &str) -> Result<(), String> {
    playlist_mut(state, playlist_id)?.ignored_track_ids.clear();
    Ok(())
}

/// Turns "Keep downloaded" on or off for a playlist (`offline.rs` does the downloading).
pub fn set_keep_downloaded(state: &mut LibraryState, playlist_id: &str, on: bool) -> Result<(), String> {
    playlist_mut(state, playlist_id)?.keep_downloaded = on;
    Ok(())
}

pub fn set_folder(state: &mut LibraryState, playlist_id: &str, folder: Option<&str>) -> Result<(), String> {
    playlist_mut(state, playlist_id)?.folder = clean_folder(folder);
    Ok(())
}

/// Renames folder `from` on every playlist in it (an empty `to` ungroups them).
pub fn rename_folder(state: &mut LibraryState, from: &str, to: &str) {
    let to = clean_folder(Some(to));
    for p in state.playlists.iter_mut().filter(|p| p.folder.as_deref() == Some(from)) {
        p.folder = to.clone();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn playlist(id: &str, name: &str, ids: &[&str], folder: Option<&str>) -> Playlist {
        Playlist {
            id: id.into(),
            name: name.into(),
            track_ids: ids.iter().map(|s| s.to_string()).collect(),
            created_at_ms: 1,
            link: None,
            folder: folder.map(str::to_string),
            keep_downloaded: false,
            added_at_ms: Default::default(),
            ignored_track_ids: Vec::new(),
        }
    }

    fn state() -> LibraryState {
        LibraryState {
            playlists: vec![playlist("p1", "Mix", &["a", "b", "c"], Some("Moods")), playlist("p2", "Run", &[], None)],
            ..LibraryState::default()
        }
    }

    fn ids(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn reorder_takes_only_the_same_songs() {
        let mut s = state();
        reorder(&mut s, "p1", ids(&["c", "a", "b"])).unwrap();
        assert_eq!(s.playlists[0].track_ids, ids(&["c", "a", "b"]));
        assert!(reorder(&mut s, "p1", ids(&["c", "a"])).is_err());
        assert!(reorder(&mut s, "p1", ids(&["c", "a", "a"])).is_err());
        assert!(reorder(&mut s, "p1", ids(&["c", "a", "x"])).is_err());
        assert!(reorder(&mut s, "nope", vec![]).is_err());
    }

    #[test]
    fn duplicate_names_copies_and_keeps_the_folder_but_not_the_link() {
        let mut s = state();
        duplicate(&mut s, "p1", "p3".into(), 9).unwrap();
        duplicate(&mut s, "p1", "p4".into(), 9).unwrap();
        let names: Vec<&str> = s.playlists.iter().map(|p| p.name.as_str()).collect();
        assert_eq!(names, vec!["Mix", "Mix (copy 2)", "Mix (copy)", "Run"]);
        let copy = s.playlists.iter().find(|p| p.id == "p3").unwrap();
        assert_eq!(copy.track_ids, ids(&["a", "b", "c"]));
        assert_eq!(copy.folder.as_deref(), Some("Moods"));
        assert!(copy.link.is_none());
    }

    #[test]
    fn folders_set_rename_and_ungroup() {
        let mut s = state();
        set_folder(&mut s, "p2", Some("  Moods ")).unwrap();
        assert_eq!(s.playlists[1].folder.as_deref(), Some("Moods"));
        rename_folder(&mut s, "Moods", "Feelings");
        assert!(s.playlists.iter().all(|p| p.folder.as_deref() == Some("Feelings")));
        rename_folder(&mut s, "Feelings", "  ");
        assert!(s.playlists.iter().all(|p| p.folder.is_none()));
        set_folder(&mut s, "p1", Some(&"x".repeat(100))).unwrap();
        assert_eq!(s.playlists[0].folder.as_ref().map(|f| f.chars().count()), Some(MAX_FOLDER_LEN));
        set_folder(&mut s, "p1", None).unwrap();
        assert!(s.playlists[0].folder.is_none());
    }

    #[test]
    fn ignore_unignore_and_clear_recommendations() {
        let mut s = state();
        let rec = Track {
            id: "rec1".into(),
            source: "ytmusic".into(),
            title: "Suggestion".into(),
            artist: "Band".into(),
            album: String::new(),
            duration_ms: None,
            artwork_url: None,
            local_path: None,
            cached: false,
            liked: false,
        };
        ignore_recommendation(&mut s, "p1", rec.clone()).unwrap();
        ignore_recommendation(&mut s, "p1", rec).unwrap();
        assert_eq!(s.playlists[0].ignored_track_ids, ids(&["rec1"]));
        assert!(s.tracks_index.contains_key("rec1"));

        unignore_recommendation(&mut s, "p1", "rec1").unwrap();
        assert!(s.playlists[0].ignored_track_ids.is_empty());

        for i in 0..(MAX_IGNORED_RECOMMENDATIONS + 3) {
            let id = format!("r{i}");
            let t = Track {
                id,
                source: "ytmusic".into(),
                title: "S".into(),
                artist: "A".into(),
                album: String::new(),
                duration_ms: None,
                artwork_url: None,
                local_path: None,
                cached: false,
                liked: false,
            };
            ignore_recommendation(&mut s, "p1", t).unwrap();
        }
        assert_eq!(s.playlists[0].ignored_track_ids.len(), MAX_IGNORED_RECOMMENDATIONS);
        assert_eq!(s.playlists[0].ignored_track_ids[0], "r3");

        clear_ignored_recommendations(&mut s, "p1").unwrap();
        assert!(s.playlists[0].ignored_track_ids.is_empty());
    }
}
