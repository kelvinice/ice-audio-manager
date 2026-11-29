# Pandora plan

> Living roadmap for the Pandora player (`pandora/`). What exists today is in
> [modules/pandora](modules/pandora/README.md); the user guide is [pandora.md](pandora.md). Ice Audio Manager's own plan
> is [plan.md](plan.md). Last updated 2026-11-29.

## Where it stands

Pandora plays YouTube Music and local files, with playlists, downloads, recommendations, Magic shuffle, an EQ, synced
lyrics in three styles, song recognition and full Ice integration. It is a prototype: features move fast, quality gates
are lighter than Ice's, and some files have grown large.

## Now: make it solid

Done 2026-11-29: `build check` now runs `svelte-check` (warnings fail), Vitest (helpers, queue, router), the UI build,
`cargo fmt --check`, `clippy -D warnings` and the Rust tests.

| # | Task | Status |
|---|---|---|
| N1 | `svelte-check` and Vitest in `pandora/ui`, run from `build check` | Done: tests for `magicShuffle`, `breath`, `spectrum`, `lyricWords`, `fader`, `queue`, `router` |
| N2 | `pandora/src-tauri` clean under `cargo fmt` and `clippy -D warnings` | Done, and enforced by `build check` |
| N3 | Split the large files | Done: `lib/audio.ts` 820 → 565 (`queue.ts`, `audioGraph.ts`, `mediaSession.ts`); `App.svelte` 854 → 429 (`router.svelte.ts`, `app.svelte.ts`); `NowPlayingOverlay.svelte` 900 → 283 (Cover, Spectrum, Controls, Lyrics, Queue); `SettingsView.svelte` 794 → 292 (a component per section) |
| N4 | Queue panel shows the real shuffle order | Done: `ShuffleOrder` picks each pass ahead; both queue views render `playerStore.upNext`, Magic shuffle's coming pick included |
| N5 | A short rule for settings changes | Done: [backend.md § Changing settings](modules/pandora/backend.md#changing-settings) |

Still to do, smaller:

- **More splits:** `RecognizeView` (~660), `ImportPlaylistModal` (~580), `LibraryView` (~540), `App.svelte` (~500),
  `TrackTable` (~480), `Sidebar` (~440), `EqDrawer` and `StorageSettings` (~420 each) are over the ~300-line component
  target.
- **Magic shuffle preview** shows only the next recommendation (the gaps after it are picked as it plays).

## Done features

| # | Feature | What shipped (2026-11-29) |
|---|---|---|
| F1 | Local file tags | `lofty` (approved): title, artist, album, length, embedded or folder covers (`local_tags.rs`) |
| F2 | True crossfade | Two decks, Settings → Playback → Crossfade; Smooth transitions graduated into it |
| F3 | Mini player | Always-on-top `mini` window (cover, title, transport, like), its own capability |
| F4 | Listening stats | `stats.json`, "Your top" page (4 weeks / 3 months / all time) |
| F5 | Lyrics timing per song | ± 0.25 s offset per song and a tap-to-sync editor (also syncs plain lyrics) |
| F6 | In-app shortcuts | Space, ←/→, Ctrl+←/→, Ctrl+↑/↓, M, L, N and a "?" sheet; app window only |
| F7 | Playlist editing | Drag or Alt+↑/↓ to reorder, sort, duplicate, folders |

## Next: features

Order is a suggestion; the owner picks. **Size**: S = a day or less, M = a few days, L = a week or more.

| # | Feature | Size | Notes |
|---|---|---|---|
| F8 | Rust audio pipeline | L | Replaces `<audio>` + Web Audio with decoding and output in Rust. Phases below; each phase ships behind Settings → Experimental until it matches the Web Audio path |
| F9 | Smart playlists | M | Playlists built from rules and kept up to date. Details below |
| F10 | Play next and save the queue | S | **Done 2026-11-29**: a queue menu (Play next / Add to queue) on every song row; "Save as playlist" in the queue panel |
| F11 | Faster local rescans | S | Cache tags by path + modified time + size so a rescan only reads changed files; optional folder watching (`ReadDirectoryChangesW`, event-driven, off by default) |
| F12 | Listening stats, part 2 | S | A Settings switch to stop counting (off keeps what's there), artist pages from "Your top" (their songs, plays, time), a yearly recap card |
| F13 | Lyrics: pick another version | S | When LRCLIB's lyrics are wrong, list its other matches for the song and keep the chosen one per song (tap-sync and offset follow the chosen version) |
| F14 | Keep a playlist downloaded | S | **Done 2026-11-29**: "Keep downloaded" in a playlist's menu; a background thread downloads its songs as they arrive |
| F15 | Library backup and export | S | Export / import `library.json` and playlists as M3U or CSV to a file the user picks. Local only; no cloud |
| F16 | Recognition extras | S | A "Recognised" playlist that recognised songs can join automatically (switch); retry a failed lookup from the history |

### F8: Rust audio pipeline (phases)

Goal: gapless playback, WASAPI exclusive (bit-perfect) output, real loudness normalisation, and lower idle memory,
with the WebView only drawing the UI. Rust owns decode, DSP and output; the UI keeps its controls and gets state and
a ≤ 30 Hz meter as events (the same shape Ice's `audio://meter/v1` uses). See "Option C" in [pandora.md](pandora.md).

| Phase | What | Notes |
|---|---|---|
| P1 | Decode + shared-mode WASAPI output for local files | All `unsafe` / COM in `ice-win` (project rule), on its own MTA thread with a bounded channel. Behind an experimental switch; Web Audio stays the default |
| P2 | EQ, preamp, AutoEq bands, normalize and the analyser in Rust | Biquads ported from the current graph's settings; spectrum and Lively backdrop read Rust meter events |
| P3 | YouTube Music streams | Feed the proxy's ranged bytes to the decoder; offline cache unchanged |
| P4 | Gapless and crossfade in Rust | Next song pre-decoded; F2's crossfade moves from two decks to one mixer |
| P5 | Exclusive mode, ReplayGain / EBU R128 | Per-device exclusive switch (falls back to shared if the device is busy); loudness measured once per song and stored |
| P6 | Retire the Web Audio path | Once P1–P5 have run a week without problems (the experimental graduation rule) |

**Decoder: kept open for now (owner, 2026-11-29);** both options stay on the table until F8 starts: **symphonia** (pure Rust, broad formats, but **MPL-2.0**, not MIT; the project's
dependency rule asks for MIT-compatible licences) or **Windows Media Foundation** (no new dependency, through
`ice-win`; MP3 / AAC / FLAC / ALAC built in, Opus / Vorbis only with Windows' optional media extensions).

### F9: Smart playlists

- **Rules** on: title / artist / album contains, source (local / YouTube Music), liked, downloaded, play count
  (from stats), last played (within / not in N days), added to the library (within N days), length. Match all or any.
- **Then**: sort (most played, recently played, recently added, title, random) and an optional limit (e.g. 50 songs).
- **Live**: evaluated in Rust over the library and `stats.json` whenever either changes; shown with their own icon,
  read-only order, and "Save as a normal playlist" to freeze one. They live in folders like other playlists.
- **Needs** an "added" time per song (`tracksIndex` has none today): a new field with a safe default (follow
  [backend.md § Changing settings](modules/pandora/backend.md#changing-settings) for the library too).
- Starter set offered once: "Most played this month", "Liked, not played lately", "Recently added".

## With Ice Audio Manager

Pandora and Ice already share devices, volume, spatial sound, the meter and the notch (Pandora → Ice), and Ice can
launch Pandora and ask it to recognise a song (Ice → Pandora, `ice_core::companion`). These build on that; they are
also listed in Ice's [plan.md § Pandora integration](plan.md#pandora-integration). Items marked **Ice** also change Ice (its own rules apply: `docs/code-practices.md`, schema bumps in `ice-core`, an entry
in [plan.md](plan.md)).

| # | Feature | Size | Notes |
|---|---|---|---|
| I1 | EQ per output device | M | Remember an EQ (preset or AutoEq profile) per device and switch when Ice reports a new default output (`ice://snapshot/v1`, `isDefault`). With headphones it can suggest the AutoEq profile matching the device name |
| I2 | Pause or duck for calls | S | **Done 2026-11-29**: Settings → Playback → During calls (keep playing / pause / lower), from Ice's call mode over the companion bridge or the built-in engine |
| I3 | Ice hotkeys for Pandora | S | Ice's global hotkeys (`RegisterHotKey`, owned by Ice) gain Pandora actions: like the playing song, open the mini player, recognise. Pandora itself never registers global keys. **Ice**: new companion requests `like`, `mini` |
| I4 | Notch lyrics follow Pandora's timing | M | When Pandora is the playing source, Ice's notch shows Pandora's lyrics with the song's offset and tap-sync applied, instead of fetching its own. **Ice**: a companion `lyrics` request (lines + times), used only when the SMTC source is Pandora |
| I5 | Notch widget buttons for Pandora | S | Like and "Open mini player" as notch widget buttons, next to the existing Recognise song / Open Pandora. **Ice**: widget kinds (schema bump) |
| I6 | Shared `ice-ipc` crate | M | Move the two loopback bridges (Ice's `bridge.json`, Pandora's `companion.rs`) onto one small crate (protocol, token handling, framing) so new requests are added in one place. "Option D" in [pandora.md](pandora.md); worth doing before I2–I5 grow the protocol |
| I7 | Pandora in Ice's tray and Activities | S | Ice's tray menu shows Pandora's song with play / pause / next while Pandora is the source. **Ice**: reads it from SMTC, which Pandora already publishes |

## Later: bigger moves

- **Native UI** (WinUI 3 or GPUI) instead of the WebView, once F8 has moved all audio to Rust ("Option C").
- **Phone or second-PC remote** over the local network: off by default, paired with a code, LAN only.
- Anything that syncs between PCs must stay opt-in (no silent network).

## Experimental

Settings → Experimental (`settings.experimental`, `ExperimentalPanel.svelte`). Rules:

- Off by default, one switch each, explained in one line.
- Bounded work only: no timers except ≤ 30 Hz while visible and playing, with a clear stop; nothing with reduced motion.
- Cheap to remove: its own module where possible (`lib/fader.ts`, `lib/beatPulse.ts`).
- **Graduate** to a normal setting once it has run a week without problems; **remove** it if nobody turns it on.

| Feature | Status | What it does |
|---|---|---|
| Smooth transitions | Graduated (2026-11-29) | Became Settings → Playback → Crossfade (F2); an enabled one became a 5 s crossfade |
| Beat pulse | Experimental (2026-11-28) | The Now Playing cover swells on bass kicks. `lib/beatPulse.ts`, kick detection from `lib/breath.ts` |
| Gentle sleep timer | Experimental (2026-11-28) | The sleep timer lowers the music over its last 30 s |

Ideas not started yet:

- **Energy-matched Magic shuffle:** prefer recommendations close in tempo and loudness to the song just played.
- **Lyrics glow on the beat:** the current lyric line brightens on kicks (reuses `BassBreath`).
- **Focus mode:** Now Playing without lyrics or controls, only the backdrop and a large clock, for long listening.

## Decisions

- **Ice's stricter rules** (CSP, profiling budgets, UI tests) before a first public build: no (owner, 2026-11-29).
- **Packaging:** Pandora ships with Ice; Ice itself can still be installed on its own (owner, 2026-11-29).
- **F8 decoder:** keep both options (symphonia, Media Foundation) open until F8 starts (owner, 2026-11-29).
- **Ice items** (I1–I7) are listed in Ice's [plan.md](plan.md) too (owner, 2026-11-29).

## Open questions for the owner

1. Which next? Done so far from this list: F10, F14, I2. Still open: F9 (smart playlists), F11–F13, F15–F16, I1, I3–I7.
2. F8's decoder, when F8 starts: symphonia (MPL-2.0, needs an exception to the MIT-compatible rule) or Windows Media
   Foundation?
