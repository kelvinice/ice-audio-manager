//! Local file tags (plan F1): title, artist, album, length and cover from the file's own tags (ID3, Vorbis comments,
//! MP4 atoms, … through `lofty`), falling back to the file and folder names when a field is missing. A cover is the
//! file's front cover, else its first picture, else a `cover` / `folder` / `front` image next to it. Covers are not
//! copied anywhere: a local track's `artwork_url` is `local-cover:<track id>`, and the proxy reads the picture from
//! the file when it is shown (`proxy.rs` `/cover/local/<id>`).

use std::path::{Path, PathBuf};

use lofty::config::ParseOptions;
use lofty::picture::{Picture, PictureType};
use lofty::prelude::*;
use lofty::probe::Probe;

/// Marks a local track whose cover the proxy can serve.
pub const COVER_PREFIX: &str = "local-cover:";
/// Image files next to the songs that count as the folder's cover, best first (any case, `.jpg` / `.jpeg` / `.png`).
const FOLDER_IMAGES: &[&str] = &["cover", "folder", "front", "album", "albumart"];
const IMAGE_EXTENSIONS: &[&str] = &["jpg", "jpeg", "png", "webp"];
/// Pictures larger than this are skipped (a broken or hostile tag shouldn't fill memory).
const MAX_COVER_BYTES: usize = 16 * 1024 * 1024;

/// What a file's tags say; `None` fields fall back to names. `has_cover` covers folder images too.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct LocalTags {
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub duration_ms: Option<u64>,
    pub has_cover: bool,
}

fn clean(value: Option<std::borrow::Cow<'_, str>>) -> Option<String> {
    let v = value?.trim().trim_matches('\0').trim().to_string();
    (!v.is_empty()).then_some(v)
}

/// Reads `path`'s tags and length; `None` when it can't be parsed (then names are used as before).
pub fn read_tags(path: &Path) -> Option<LocalTags> {
    let file = Probe::open(path).ok()?.options(ParseOptions::new()).read().ok()?;
    let duration = file.properties().duration().as_millis() as u64;
    let mut tags = LocalTags { duration_ms: (duration > 0).then_some(duration), ..LocalTags::default() };
    if let Some(tag) = file.primary_tag().or_else(|| file.first_tag()) {
        tags.title = clean(tag.title());
        tags.artist = clean(tag.artist());
        tags.album = clean(tag.album());
        tags.has_cover = tag.pictures().iter().any(|p| p.data().len() <= MAX_COVER_BYTES);
    }
    if !tags.has_cover {
        tags.has_cover = path.parent().and_then(folder_image).is_some();
    }
    Some(tags)
}

fn pick_picture(pictures: &[Picture]) -> Option<&Picture> {
    let fits = |p: &&Picture| !p.data().is_empty() && p.data().len() <= MAX_COVER_BYTES;
    pictures
        .iter()
        .filter(fits)
        .find(|p| p.pic_type() == PictureType::CoverFront)
        .or_else(|| pictures.iter().find(fits))
}

/// The image's type from its first bytes (tags often leave it out or get it wrong).
fn sniff_mime(bytes: &[u8]) -> &'static str {
    match bytes {
        [0x89, b'P', b'N', b'G', ..] => "image/png",
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => "image/webp",
        [b'G', b'I', b'F', ..] => "image/gif",
        _ => "image/jpeg",
    }
}

/// The cover for `path` as `(content type, bytes)`: embedded first, then the folder's image.
pub fn read_cover(path: &Path) -> Option<(String, Vec<u8>)> {
    let embedded = Probe::open(path)
        .ok()
        .and_then(|p| p.options(ParseOptions::new().read_properties(false)).read().ok())
        .and_then(|file| {
            let tag = file.primary_tag().or_else(|| file.first_tag())?;
            pick_picture(tag.pictures()).map(|p| p.data().to_vec())
        });
    let bytes = match embedded {
        Some(bytes) => bytes,
        None => {
            let image = path.parent().and_then(folder_image)?;
            let bytes = std::fs::read(image).ok()?;
            if bytes.is_empty() || bytes.len() > MAX_COVER_BYTES {
                return None;
            }
            bytes
        }
    };
    Some((sniff_mime(&bytes).to_string(), bytes))
}

/// `cover.jpg`, `Folder.png`, … in `dir`, by the order of `FOLDER_IMAGES`.
pub fn folder_image(dir: &Path) -> Option<PathBuf> {
    let entries: Vec<PathBuf> =
        std::fs::read_dir(dir).ok()?.flatten().map(|e| e.path()).filter(|p| p.is_file()).collect();
    FOLDER_IMAGES.iter().find_map(|name| {
        entries
            .iter()
            .find(|p| {
                let stem = p.file_stem().and_then(|s| s.to_str()).map(str::to_ascii_lowercase);
                let ext = p.extension().and_then(|s| s.to_str()).map(str::to_ascii_lowercase);
                stem.as_deref() == Some(name) && ext.is_some_and(|e| IMAGE_EXTENSIONS.contains(&e.as_str()))
            })
            .cloned()
    })
}

/// The artwork marker for a local track id.
pub fn cover_marker(track_id: &str) -> String {
    format!("{COVER_PREFIX}{track_id}")
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("pandora-tags-{name}-{}", crate::persist::now_ms()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    /// A minimal MP3: an ID3v2.3 tag (title, artist, album, front cover) and one silent MPEG frame.
    pub(crate) fn tagged_mp3(cover: &[u8]) -> Vec<u8> {
        fn frame(id: &str, body: &[u8]) -> Vec<u8> {
            let mut f = id.as_bytes().to_vec();
            f.extend_from_slice(&(body.len() as u32).to_be_bytes());
            f.extend_from_slice(&[0, 0]);
            f.extend_from_slice(body);
            f
        }
        let text = |s: &str| [&[0u8][..], s.as_bytes()].concat();
        let mut apic = vec![0u8];
        apic.extend_from_slice(b"image/png\0");
        apic.push(3);
        apic.push(0);
        apic.extend_from_slice(cover);
        let frames = [
            frame("TIT2", &text("Night Drive")),
            frame("TPE1", &text("Aurora")),
            frame("TALB", &text("Lights")),
            frame("APIC", &apic),
        ]
        .concat();
        let size = frames.len() as u32;
        let syncsafe =
            [(size >> 21) as u8 & 0x7f, (size >> 14) as u8 & 0x7f, (size >> 7) as u8 & 0x7f, size as u8 & 0x7f];
        let mut out = b"ID3\x03\x00\x00".to_vec();
        out.extend_from_slice(&syncsafe);
        out.extend_from_slice(&frames);
        // MPEG-1 Layer III, 128 kbps, 44.1 kHz frame header, then a frame's worth of silence (417 bytes).
        for _ in 0..8 {
            out.extend_from_slice(&[0xFF, 0xFB, 0x90, 0x00]);
            out.extend_from_slice(&[0u8; 413]);
        }
        out
    }

    #[test]
    fn reads_id3_text_and_the_embedded_cover() {
        let dir = temp_dir("id3");
        let path = dir.join("track.mp3");
        let png = [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3];
        std::fs::write(&path, tagged_mp3(&png)).unwrap();
        let tags = read_tags(&path).expect("tags");
        assert_eq!(tags.title.as_deref(), Some("Night Drive"));
        assert_eq!(tags.artist.as_deref(), Some("Aurora"));
        assert_eq!(tags.album.as_deref(), Some("Lights"));
        assert!(tags.has_cover);
        let (mime, bytes) = read_cover(&path).expect("cover");
        assert_eq!(mime, "image/png");
        assert_eq!(bytes, png);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn falls_back_to_a_folder_image_and_ignores_unreadable_files() {
        let dir = temp_dir("folder");
        let song = dir.join("song.mp3");
        std::fs::write(&song, b"not really audio").unwrap();
        assert!(read_tags(&song).is_none());
        std::fs::write(dir.join("Folder.JPG"), [0xFF, 0xD8, 0xFF, 0x00]).unwrap();
        std::fs::write(dir.join("notes.txt"), b"x").unwrap();
        assert_eq!(folder_image(&dir).and_then(|p| p.file_name().map(|n| n.to_owned())), Some("Folder.JPG".into()));
        let (mime, bytes) = read_cover(&song).expect("folder cover");
        assert_eq!((mime.as_str(), bytes.len()), ("image/jpeg", 4));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn sniffs_image_types_and_makes_markers() {
        assert_eq!(sniff_mime(&[0x89, b'P', b'N', b'G']), "image/png");
        assert_eq!(sniff_mime(b"RIFF\0\0\0\0WEBPVP8 "), "image/webp");
        assert_eq!(sniff_mime(&[0xFF, 0xD8]), "image/jpeg");
        assert_eq!(cover_marker("local-1"), "local-cover:local-1");
    }
}
