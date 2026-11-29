//! Listening stats (`%APPDATA%\Pandora\stats.json`): play counts and listening time per song, kept on this PC only
//! and never sent anywhere. Kept apart from `library.json` so the library sent to the UI on every change stays small.
//!
//! The UI reports each playthrough as it goes (`record`): listened milliseconds since the last report, and once
//! whether it now counts as a play (30 s, or half of a shorter song). Per song there are all-time totals plus daily
//! buckets for the last `KEEP_DAYS`, which the time ranges of "Your top" read.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

use crate::models::{ArtistStat, ListeningStats, SongStat, StatsRange, Track};
use crate::persist;

/// Daily buckets older than this are dropped (all-time totals keep them).
const KEEP_DAYS: u32 = 92;
/// One report never adds more than this (a stuck timer can't inflate the totals).
const MAX_REPORT_MS: u64 = 30 * 60 * 1000;
const DAY_MS: u64 = 24 * 60 * 60 * 1000;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct StatsFile {
    /// When the first listen was recorded (0 = never), so the page can say "since …".
    since_ms: u64,
    songs: HashMap<String, SongEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SongEntry {
    /// The song as last played, so "Your top" can show and play it even if it is in no list.
    track: Track,
    plays: u32,
    listened_ms: u64,
    last_played_ms: u64,
    /// `(unix day, plays, ms)`, oldest first, for the last `KEEP_DAYS`.
    #[serde(default)]
    days: Vec<(u32, u32, u64)>,
}

pub struct StatsStore {
    path: PathBuf,
    state: Mutex<StatsFile>,
}

fn day_of(ms: u64) -> u32 {
    (ms / DAY_MS) as u32
}

impl StatsStore {
    pub fn load() -> Self {
        let appdata = std::env::var_os("APPDATA").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("."));
        Self::load_at(appdata.join("Pandora").join("stats.json"))
    }

    pub fn load_at(path: PathBuf) -> Self {
        let loaded =
            std::fs::read_to_string(&path).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
        Self { path, state: Mutex::new(loaded) }
    }

    /// Adds `ms` of listening to `track` (and one play when `counted`), at `now_ms`.
    pub fn record(&self, mut track: Track, ms: u64, counted: bool, now_ms: u64) {
        let ms = ms.min(MAX_REPORT_MS);
        if ms == 0 && !counted {
            return;
        }
        // Library flags go stale here; the UI reads liked / cached from the library itself.
        track.liked = false;
        track.cached = false;
        let plays = u32::from(counted);
        let today = day_of(now_ms);
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        if guard.since_ms == 0 {
            guard.since_ms = now_ms;
        }
        let entry = guard.songs.entry(track.id.clone()).or_insert_with(|| SongEntry {
            track: track.clone(),
            plays: 0,
            listened_ms: 0,
            last_played_ms: 0,
            days: Vec::new(),
        });
        entry.track = track;
        entry.plays += plays;
        entry.listened_ms += ms;
        entry.last_played_ms = now_ms;
        match entry.days.last_mut() {
            Some(last) if last.0 == today => {
                last.1 += plays;
                last.2 += ms;
            }
            _ => entry.days.push((today, plays, ms)),
        }
        let oldest = today.saturating_sub(KEEP_DAYS);
        entry.days.retain(|d| d.0 >= oldest);
        persist::write_json_atomic(&self.path, &*guard, "stats");
    }

    /// Top songs and artists for `range`, at most `limit` of each.
    pub fn summary(&self, range: StatsRange, limit: usize, now_ms: u64) -> ListeningStats {
        let guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        let from_day = match range {
            StatsRange::Month => Some(day_of(now_ms).saturating_sub(27)),
            StatsRange::Quarter => Some(day_of(now_ms).saturating_sub(89)),
            StatsRange::All => None,
        };
        let all: Vec<SongStat> = guard
            .songs
            .values()
            .map(|e| {
                let (plays, listened_ms) = match from_day {
                    None => (e.plays, e.listened_ms),
                    Some(from) => e.days.iter().filter(|d| d.0 >= from).fold((0, 0), |a, d| (a.0 + d.1, a.1 + d.2)),
                };
                SongStat { track: e.track.clone(), plays, listened_ms }
            })
            .collect();
        // Totals count every second heard; the rankings only songs that became a play (skips aren't "top").
        let total_ms = all.iter().map(|s| s.listened_ms).sum();
        let mut songs: Vec<SongStat> = all.into_iter().filter(|s| s.plays > 0).collect();
        songs.sort_by(|a, b| {
            b.plays.cmp(&a.plays).then(b.listened_ms.cmp(&a.listened_ms)).then(a.track.title.cmp(&b.track.title))
        });

        let total_plays = songs.iter().map(|s| s.plays).sum();
        let song_count = songs.len() as u32;
        let artists = top_artists(&songs, limit);
        songs.truncate(limit);
        ListeningStats { range, total_ms, total_plays, song_count, since_ms: guard.since_ms, songs, artists }
    }

    pub fn clear(&self) {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        *guard = StatsFile::default();
        persist::write_json_atomic(&self.path, &*guard, "stats");
    }
}

/// Artists by plays (then time), from songs already sorted best first; each artist's cover is its top song's.
fn top_artists(songs: &[SongStat], limit: usize) -> Vec<ArtistStat> {
    let mut by_name: HashMap<String, ArtistStat> = HashMap::new();
    for song in songs {
        let name = song.track.artist.trim();
        if name.is_empty() {
            continue;
        }
        let artist = by_name.entry(name.to_lowercase()).or_insert_with(|| ArtistStat {
            name: name.to_string(),
            plays: 0,
            listened_ms: 0,
            song_count: 0,
            artwork_url: song.track.artwork_url.clone(),
            top_track: song.track.clone(),
        });
        artist.plays += song.plays;
        artist.listened_ms += song.listened_ms;
        artist.song_count += 1;
    }
    let mut artists: Vec<ArtistStat> = by_name.into_values().collect();
    artists.sort_by(|a, b| b.plays.cmp(&a.plays).then(b.listened_ms.cmp(&a.listened_ms)).then(a.name.cmp(&b.name)));
    artists.truncate(limit);
    artists
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: u64 = 1_800_000_000_000;

    fn track(id: &str, artist: &str) -> Track {
        Track {
            id: id.into(),
            source: "ytmusic".into(),
            title: format!("Song {id}"),
            artist: artist.into(),
            album: String::new(),
            duration_ms: Some(180_000),
            artwork_url: None,
            local_path: None,
            cached: true,
            liked: true,
        }
    }

    fn store() -> (StatsStore, PathBuf) {
        let dir =
            std::env::temp_dir().join(format!("pandora-stats-{}-{:?}", persist::now_ms(), std::thread::current().id()));
        (StatsStore::load_at(dir.join("stats.json")), dir)
    }

    #[test]
    fn counts_plays_and_time_and_survives_a_reload() {
        let (stats, dir) = store();
        stats.record(track("a", "X"), 20_000, false, NOW);
        stats.record(track("a", "X"), 15_000, true, NOW);
        stats.record(track("b", "Y"), 40_000, true, NOW);
        stats.record(track("a", "X"), 31_000, true, NOW);
        let reloaded = StatsStore::load_at(dir.join("stats.json"));
        let s = reloaded.summary(StatsRange::All, 10, NOW);
        assert_eq!(s.total_plays, 3);
        assert_eq!(s.total_ms, 106_000);
        assert_eq!(s.songs[0].track.id, "a");
        assert_eq!(s.songs[0].plays, 2);
        assert!(!s.songs[0].track.liked && !s.songs[0].track.cached);
        assert_eq!(s.since_ms, NOW);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn ranges_read_only_recent_days() {
        let (stats, dir) = store();
        stats.record(track("old", "X"), 60_000, true, NOW - 60 * DAY_MS);
        stats.record(track("new", "X"), 60_000, true, NOW);
        assert_eq!(stats.summary(StatsRange::Month, 10, NOW).songs.len(), 1);
        assert_eq!(stats.summary(StatsRange::Quarter, 10, NOW).songs.len(), 2);
        assert_eq!(stats.summary(StatsRange::All, 10, NOW).total_plays, 2);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn artists_add_up_across_songs_ignoring_case() {
        let (stats, dir) = store();
        stats.record(track("a", "Aurora"), 60_000, true, NOW);
        stats.record(track("b", "aurora "), 60_000, true, NOW);
        stats.record(track("c", "Other"), 90_000, true, NOW);
        stats.record(track("d", ""), 90_000, true, NOW);
        let s = stats.summary(StatsRange::All, 10, NOW);
        assert_eq!(s.artists.len(), 2);
        assert_eq!(s.artists[0].name, "Aurora");
        assert_eq!((s.artists[0].plays, s.artists[0].song_count), (2, 2));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn caps_a_report_and_clears() {
        let (stats, dir) = store();
        stats.record(track("a", "X"), u64::MAX, false, NOW);
        let capped = stats.summary(StatsRange::All, 10, NOW);
        assert_eq!(capped.total_ms, MAX_REPORT_MS);
        // Heard but never a play: counted in the time, not ranked.
        assert_eq!((capped.song_count, capped.songs.len(), capped.artists.len()), (0, 0, 0));
        stats.record(track("b", "X"), 0, false, NOW);
        stats.record(track("a", "X"), 0, true, NOW);
        assert_eq!(stats.summary(StatsRange::All, 10, NOW).song_count, 1);
        stats.clear();
        let s = stats.summary(StatsRange::All, 10, NOW);
        assert_eq!((s.song_count, s.since_ms), (0, 0));
        let _ = std::fs::remove_dir_all(dir);
    }
}
