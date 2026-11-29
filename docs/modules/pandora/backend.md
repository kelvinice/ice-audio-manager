# Pandora backend: commands, storage, proxy

> Paths: `pandora/src-tauri/src/{main,models,library,http,proxy,artcache}.rs`, `pandora/ui/src/lib/{ipc,types}.ts` ·
> Part of [Pandora](README.md)

## Commands (`main.rs`)

`AppState` holds the proxy port, demo flag, `YtMusicClient`, `LibraryStore`, `ArtCache`, `IceBridge` and cancel flags
for recognition and import. Blocking work (network, disk) runs in `spawn_blocking`. Groups in `generate_handler!`:

| Group | Commands |
|---|---|
| App | `get_proxy_port`, `quit_app` (skips close-to-tray), `toggle_mini_player`, `show_main`, `is_demo_mode`, `get_app_paths`, `get_launch_at_sign_in`, `set_launch_at_sign_in` |
| YouTube Music | `ytm_home`, `ytm_search`, `ytm_collection`, `save_collection`, `ytm_related`, `ytm_recommend` |
| Library | `get_library`, `toggle_like`, `record_history`, `set_lyrics_offset`, `save_lyrics_sync`, playlist CRUD (`create_` / `rename_` / `delete_playlist`, `add_to_` / `remove_from_playlist`), playlist editing
(`reorder_playlist`, `duplicate_playlist`, `set_playlist_folder`, `rename_playlist_folder`,
`set_playlist_keep_downloaded`), `save_eq`, `save_settings`, `reset_settings` |
| Local and offline | `add_local_folder`, `remove_local_folder`, `rescan_local`, `download_track`, `delete_cached_track`, `clear_offline_cache`, `artwork_cache_bytes`, `clear_artwork_cache` |
| Stats | `record_listen`, `listening_stats` (range `month` / `quarter` / `all`, limit ≤ 200), `clear_listening_stats` |
| Lyrics | `fetch_lyrics` |
| Ice | `ice_status`, `ice_snapshot`, `ice_set_mode_pref`, `ice_switch_device`, `ice_set_volume`, `ice_toggle_mute`, `ice_toggle_mic_mute`, `ice_set_spatial`, `ice_patch_settings`, `ice_set_meter_active`, `ice_launch_standalone`, `ice_stop_standalone`, `ice_ping_bridge`, `ice_toggle_notch`, `ice_show_notch`, `ice_wake_and_peek`, `ice_open_settings` |
| Recognition | `recognize_music`, `cancel_recognition`, `delete_recognition_item`, `clear_recognition_history` |
| Import and sync | `import_playlist`, `cancel_playlist_import` (also cancels a sync preview), `preview_playlist_sync`, `apply_playlist_sync` |

There is no per-command permission file; registering in `generate_handler!` and adding a wrapper in `lib/ipc.ts` is
enough. Windows get core permissions from `capabilities/`: `default.json` (main) and `mini.json` (the mini player:
listen / emit-to events, drag, close, position, monitors only). Wrappers return harmless defaults outside Tauri (`inTauri`), so `npm run dev` previews still render.

Events: `library://changed/v1` (library edited from Rust, e.g. a recognition), `playlist://import/v1` (import
progress), `recognition://status/v1`, `ice://status/v1`, `ice://snapshot/v1`, `ice://meter/v1`,
`companion://recognized/v1`, `ice://call/v1` (a call started / ended, from Ice or the built-in engine). Listeners are
in `lib/ipc.ts`. Between windows (`lib/miniBridge.ts`): `mini://hello/v1`,
`mini://bye/v1`, `mini://command/v1` (mini → main), `mini://state/v1` (main → mini), `mini://closed/v1` (Rust → main
when the mini window is destroyed).

Startup flags: `--demo` (offline demo tracks), `--fake-engine` (Ice embedded engine with fake devices),
`--background` (stay in the tray; used when Ice starts Pandora and by launch at sign-in). The window starts hidden and
`setup` shows it.

Launch at sign-in (`startup.rs`): Pandora's own `HKCU\…\Run` value `Pandora` = `"<exe>" --background`, through
`ice_win::autostart` (`set_enabled_as`). Settings → General → Startup (`LaunchAtSignIn.svelte`) and a tray check item (re-read on
right-click) share it. Debug builds (`cfg!(debug_assertions)`) refuse to change it, so `target\debug` never lands in
the Run key; the toggle shows why it is locked.

## Library store (`library.rs`, `models.rs`)

- `%APPDATA%\Pandora\library.json`: liked, playlists, history, local folders and tracks, `tracksIndex` (id → `Track`,
  so playlists only store ids), cached ids, EQ, settings, recognition history, Ice mode preference. One `Mutex`,
  saved after each change.
- `lyricsOffsets` (track id → ms, only adjusted songs) and `lyricsSyncs` (track id → tapped line times): per-song
  lyrics timing ([lyrics](lyrics.md)).
- `Playlist.link` (optional, `PlaylistLink`): service, canonical URL, last sync time, the song ids that came from the
  link, and (Spotify) seed → YouTube Music id matches. Set by link imports and `apply_playlist_sync`.
- `Playlist.addedAtMs` (song id → ms, omitted when empty): when each song was added. Written by
  `Playlist::push_track` (create, add, import, sync) and dropped by `Playlist::retain_tracks` (remove, sync); Duplicate
  copies it. Songs from before it existed have none, and the UI shows the playlist's `createdAtMs` for them.
- `PandoraSettings` is `#[serde(default)]`: missing fields take defaults, enums use `#[serde(other)]`. `save_settings`
  clamps values (volume 0–1). `reset_settings` resets settings and EQ but keeps the library. Rules for changing
  settings: [Changing settings](#changing-settings).
- Offline audio: `%LOCALAPPDATA%\Pandora\cache\<id>`; `snapshot()` re-syncs `cached` flags from disk.
- Local folders: scanned for `.mp3 .flac .wav .ogg .m4a .opus …` (4 levels deep). Title, artist, album and length
  come from the file's tags (`local_tags.rs`, `lofty`: ID3, Vorbis comments, MP4 atoms …); a missing field falls back
  to `Artist - Title` file names and folder names. A song with a cover (embedded front cover, else any embedded
  picture, else `cover` / `folder` / `front` / `album` / `albumart` .jpg / .png / .webp next to it) gets
  `artworkUrl: "local-cover:<id>"`; covers are not copied, the proxy reads them when shown. The scan runs without
  the library lock (`rescan_local`: folder list in, result applied after). Libraries scanned before tags were read
  (no local song has a length) are rescanned once at startup on a background thread (`needs_tag_scan`), then the UI
  gets `library://changed/v1`.

## Changing settings

`library.json` has no schema version and no migrations: old files are read through serde defaults. So:

1. **New field:** add it to `PandoraSettings` (`models.rs`) with a value in `impl Default` that is safe for everyone
   who never sees the switch (off for anything new; experiments go in `ExperimentalSettings`). The struct is
   `#[serde(default)]`, so older files load with that value. Mirror it in `lib/types.ts` and
   `DEFAULT_PANDORA_SETTINGS`.
2. **New enum value:** keep one variant `#[serde(other)]` (the default), so a value from a newer build reads as it.
3. **Clamp in `save_settings`** anything with a range (as `default_volume`); the UI is not trusted to.
4. **Change a default for everyone, or drop a meaning:** rename the key (`dynamicTheme` → `artworkAccents`). The
   old key is then ignored, so every library starts on the new default; editing `impl Default` alone only reaches
   people who never saved settings.
5. **Never reuse a removed key** for something else; older files still carry it.
6. **Test it** in `library.rs` `older_settings_get_the_default_artwork_budget`: an old JSON without the field, an
   unknown enum value, and (for a rename) the old key.

Unknown keys are ignored on load and dropped on the next save, so an older build that saves loses newer settings
(they come back as defaults). `reset_settings` restores `PandoraSettings::default()` and the EQ, nothing else.

## Listening stats (`stats.rs`)

- `%APPDATA%\Pandora\stats.json`, apart from `library.json` so the library payload stays small. Per song: the
  `Track` as last played (liked / cached flags cleared), plays, listened ms, last played, and `(day, plays, ms)`
  buckets for the last 92 days; plus `sinceMs` (first listen). One report adds at most 30 min.
- `summary` ranks only songs with at least one play in the range (skips count in the total time, not the lists); it
  sorts them by plays, then time; artists add up their songs by name (case-insensitive), with the top
  song's cover. Ranges: `month` = last 28 days, `quarter` = last 90, `all` = totals.
- Local only, never sent anywhere, no titles in logs. Cleared from "Your top" (`clear_listening_stats`).
- Saved through `persist::write_json_atomic` (temp file + rename, as `library.json`).

## Network and proxy

- `http.rs`: WinHTTP (Windows' own TLS and proxy settings), so no TLS crates. `post_json`, `get` with headers.
- `proxy.rs`: a `127.0.0.1:<ephemeral>` HTTP/1.1 server. `/stream/yt/<id>` serves the offline file or resolves and
  streams the YouTube audio with Range pass-through; `/stream/local?path=` streams a local file with seeking;
  `/art?url=` fetches allowed art hosts (through `artcache.rs`) so `<canvas>` can read pixels; `/cover/local/<id>` reads
  a local song's cover from its file (ids `[A-Za-z0-9_-]` only, path looked up in the library, ≤ 16 MB, kept in the
  art memory cache). The UI turns remote URLs and `local-cover:` markers into proxy URLs with `resolveArtworkUrl`
  (`lib/theme.ts`).
- `artcache.rs`: `%LOCALAPPDATA%\Pandora\artwork\<sha256(url)>.<ext>` with a 128-entry memory map in front. A hit
  refreshes the file time; over `settings.artworkCacheMb` (default 256, 0 = off) the oldest go until 90 % remains.

## Tests

`cargo test --manifest-path pandora/src-tauri/Cargo.toml`: library migration / persistence / reset (`library.rs`),
proxy helpers, art cache, feed parsing, import parsing, lyrics, recommendations, recognition maths, stats (counts,
ranges, artists, cap, clear), settings upgrade (Smooth transitions → crossfade), atomic writes.
