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

## Next: features

Order is a suggestion; the owner picks.

| # | Feature | Notes |
|---|---|---|
| F1 | Local file tags (title, artist, album, cover from ID3 / Vorbis / MP4) | **Done 2026-11-29** with `lofty` (approved): tags, length, embedded or folder covers. Later: cache tags by file time to speed up big rescans |
| F2 | True crossfade (the next song starts under the current one) | **Done 2026-11-29**: two decks, Settings → Playback → Crossfade; Smooth transitions graduated into it |
| F3 | Mini player | **Done 2026-11-29**: always-on-top `mini` window (cover, title, transport, like), its own capability; player bar, title bar menu, tray |
| F4 | Listening stats | **Done 2026-11-29**: `stats.json`, "Your top" page (4 weeks / 3 months / all time). Later: a stats on/off switch, artist pages |
| F5 | Lyrics timing per song | **Done 2026-11-29**: ± 0.25 s offset per song, and a tap-to-sync editor (also turns plain lyrics into synced ones) |
| F6 | In-app shortcuts | **Done 2026-11-29**: Space, ←/→ seek, Ctrl+←/→ skip, Ctrl+↑/↓ volume, M, L, N, and a "?" sheet. App window only |
| F7 | Playlist editing | **Done 2026-11-29**: drag (or Alt+↑/↓) to reorder, sort, duplicate, folders in the sidebar and library |

## Later: bigger moves

- **Rust audio pipeline** (`symphonia` decode, WASAPI output): gapless playback, exclusive mode, lower idle memory.
  Large; see "Option C" in [pandora.md](pandora.md).
- **Smart playlists** built from rules (artist, liked, play count, added date).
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

## Open questions for the owner

1. All "Next" features are done. Pick from "Later" (Rust audio pipeline, smart playlists) or the smaller items above.
