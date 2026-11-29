//! Saving Pandora's JSON stores (`library.json`, `stats.json`) without ever leaving a half-written file: write a
//! `.tmp` next to the target, flush it, then rename over the target (retried briefly, as antivirus or the indexer can
//! hold the file for a moment).

use std::io::Write;
use std::path::Path;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;

/// Milliseconds since the Unix epoch (0 if the clock is before it).
pub fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

/// Writes `value` as pretty JSON to `path` atomically. Failures are logged (`what` names the store) and leave the
/// previous file in place.
pub fn write_json_atomic<T: Serialize>(path: &Path, value: &T, what: &str) {
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let Ok(json) = serde_json::to_string_pretty(value) else {
        return;
    };
    let tmp = path.with_extension("json.tmp");
    let written = std::fs::File::create(&tmp).and_then(|mut f| {
        f.write_all(json.as_bytes())?;
        f.sync_all()
    });
    if let Err(e) = written {
        tracing::warn!(error = %e, store = what, "Failed to write temp file");
        let _ = std::fs::remove_file(&tmp);
        return;
    }
    for attempt in 0..5 {
        match std::fs::rename(&tmp, path) {
            Ok(()) => return,
            Err(e) if attempt == 4 => tracing::warn!(error = %e, store = what, "Failed to commit file"),
            Err(_) => std::thread::sleep(Duration::from_millis(20 * (attempt + 1))),
        }
    }
    let _ = std::fs::remove_file(&tmp);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_and_replaces_without_leaving_a_temp_file() {
        let dir = std::env::temp_dir().join(format!("pandora-persist-{}", now_ms()));
        let path = dir.join("store.json");
        write_json_atomic(&path, &serde_json::json!({ "a": 1 }), "test");
        write_json_atomic(&path, &serde_json::json!({ "a": 2 }), "test");
        let text = std::fs::read_to_string(&path).unwrap();
        assert!(text.contains('2'));
        assert!(!path.with_extension("json.tmp").exists());
        let _ = std::fs::remove_dir_all(dir);
    }
}
