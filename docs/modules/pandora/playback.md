# Pandora playback

> Paths: `pandora/ui/src/lib/{audio,audioGraph,decks,fader,listens,queue,mediaSession,session,spectrum,wave,parametricEq}.ts`; components `PlayerBar`,
> `NowPlayingOverlay` (+ `NowPlayingCover`, `NowPlayingSpectrum`, `NowPlayingControls`, `NowPlayingLyrics`,
> `NowPlayingQueue`), `NowPlayingBackdrop`, `SeekBar`, `VolumeControl`, `OutputPicker`, `QueuePanel`, `EqDrawer`,
> `EqBand`, `HeartButton` ·
> Part of [Pandora](README.md)

## Engine (`lib/audio.ts`)

`audioEngine` (one `PandoraAudioEngine`) owns an `<audio>` element and `playerStore` (queue, index, track, `upNext`,
time, volume, shuffle / repeat, EQ, lyrics state). Sources come from the local proxy (`/stream/yt/<id>`,
`/stream/local`). The Web Audio graph (`lib/audioGraph.ts`, `AudioGraph`: EQ, analyser, spectrum read, silence test,
volume) is built on first play:

```
deck A → gain A ┐
                ├→ 10 biquads → preamp → [AutoEq filters] → compressor → analyser → sleep → volume → out
deck B → gain B ┘
```

- **Crossfade** (`settings.crossfadeSeconds`, 0 = off, up to 12 s; Settings → Playback): two `<audio>` decks
  (`lib/decks.ts`). Within `crossfadeSeconds` of a song's end (`checkCrossfade` in `timeupdate`, once per song),
  `next({ fadeS })` loads the next song on the other deck and the deck gains cross on equal-power curves
  (`lib/fader.ts` `fadeCurve` / `rampGain`, on the audio clock); the outgoing deck is stopped when its fade ends.
  A skip while playing crosses over 0.8 s. No crossfade on repeat-one, when the sleep timer stops at the song's end,
  or for songs shorter than two fades plus 5 s; if nothing plays next the song just ends. Only the active deck's
  events drive the player; pausing stops the outgoing deck. Graduated from the experimental "Smooth transitions"
  (an old `experimental.smoothTransitions: true` becomes a 5 s crossfade on load, `PandoraSettings::upgrade`).
- Experimental (Settings → Experimental, `settings.experimental`, all off): **Gentle sleep** (the sleep timer ramps
  the sleep stage down over its last 30 s, back to full after the pause), **Beat pulse** (`lib/beatPulse.ts`, a
  Svelte action on Now Playing's cover: `scale` on bass kicks, ≤ 30 Hz while playing). The sleep stage sits after
  the analyser, so the spectrum doesn't dip with it.
- Listening stats (`lib/listens.ts`, `ListenTracker`): per playthrough, the forward progress between `timeupdate`s
  (steps over 2 s are seeks, not listening) is reported with `record_listen` on song change, pause, `pagehide`, every
  minute, and once when it becomes a play (30 s, or half of a shorter song). Repeat-one starting over is a new
  playthrough. Stored by `stats.rs`; shown on "Your top" (`TopView`).

- EQ: presets in `EQ_PRESETS`; AutoEq `ParametricEQ.txt` import (`lib/parametricEq.ts`) adds peaking / shelf / pass
  filters plus preamp. Normalize turns the compressor on (threshold −20 dB, ratio 5).
- Skip silence: while playing, RMS from the analyser; quiet for > 450 ms jumps ahead.
- Speed (`playbackRate`), sleep timer (minutes or end of track).
- `playTrack(track, queue)` sets the queue, records history, loads lyrics, extracts cover colours, updates the media
  session. Autoplay radio (`autoQueueRelated`) appends `ytm_related` songs when two or fewer remain.
- Queue logic is pure and tested (`lib/queue.ts`, `queue.test.ts`): queue edits, `listKey`, `ShuffleOrder` and
  `upNext`. Shuffle (`playerStore.shuffle`: `off` → `on` → `magic`, `cycleShuffle`) plays every song of the list once
  per pass in an order picked ahead of time (`ShuffleOrder`), so "Next up" shows what will really play; songs added
  mid-pass land at a random spot in what is left, removed ones drop out. Switching shuffle on reshuffles what is left.
  The pass stops at its end unless repeat all is on, which shuffles the next pass at once (without the song playing
  then). A new list (`noteSource`: its song ids, Magic additions excluded) starts a new pass. With shuffle on,
  Previous goes back to the song that actually played before (`PlayedStack`, cleared with a new list); with shuffle
  off it steps back in list order.
- Play next (`audioEngine.playNext`, plan F10): the song goes right after the current one, behind earlier picks
  (`queuePlayNext`), and its id joins `priority`; `next()` plays the first pick still queued before the shuffle,
  Magic shuffle (no turn used) or list order goes on (`nextPriority`). Picks lead "Next up". A new list clears them.
  Every `TrackTable` row has a queue menu (Play next / Add to queue).
- `playerStore.upNext` (`refreshUpNext`, after every queue, song or mode change): list order after the current song
  (wrapping on repeat all), or the shuffle order. Both `QueuePanel` and Now Playing's Up next tab render it.
- Magic shuffle (`lib/magicShuffle.ts`): after every 2–4 list songs, `next()` plays a recommended song, inserted right
  after the current one. Recommendations come from `ytm_recommend` seeded by the list, a batch at a time (each batch
  skips earlier suggestions); `playerStore.magicIds` marks them with a sparkle in the queue panel. `peek()` gives the
  coming pick and how many list songs play first, so "Next up" shows it in its slot (no play / remove: it isn't
  queued yet; only the first pick is known). Offline, it simply shuffles.
- Stream sources (`lib/sources.ts`, `playbackUrl`): demo data URLs, otherwise the local proxy. A song that won't play
  becomes an error toast naming it (`playbackErrorMessage`, key `player`); a `play()` cut short by a newer song
  (`AbortError`, a quick skip) is not an error.
- Shuffle and repeat are kept between launches: `settings.shuffleMode` / `repeatMode` (Rust `ShuffleMode` /
  `RepeatMode`, unknown values read as off) are read by `init` and saved through `onModesChange` on every change.
- Keyboard shortcuts (`lib/shortcuts.ts`, `lib/shortcutActions.ts`, `ShortcutsSheet`): Space play / pause, ← / → 5 s,
  Ctrl+← / → previous / next, Ctrl+↑ / ↓ volume, M mute, L like, N Now Playing, ? the list (also in the title bar
  menu). The app window's own `keydown` only (no global hooks); ignored while typing, on a focused slider, tab or
  (for Space) button, and while a dialog (`aria-modal`) is open. Alt+← / → stay Back / Forward, Ctrl+K / Ctrl+L / /
  stay search.
- Windows media controls through `navigator.mediaSession` (`lib/mediaSession.ts`, when enabled); Ice's notch picks
  this up via SMTC.
- `applySettings` is called with every settings change (artwork accents, media session).

## Last session (`lib/session.ts`)

Queue, index and position in `localStorage` (`pandora.session.v1`), saved every 5 s while playing, on pause and on
`pagehide`. At launch `restoreSession(history[0])` shows that song paused at its spot without streaming; Play resumes
there. If the saved song is no longer the latest in history, the latest song starts from 0:00.

## Mini player (`mini.rs`, `MiniPlayer.svelte`, `lib/miniBridge.ts`)

- A 360 × 96 frameless, always-on-top window without a taskbar button (`toggle_mini_player`, an **async** command;
  the tray item spawns a task: building a window from a sync command or an event handler deadlocks WebView2), opened from the player
  bar's mini player button, the title bar menu or the tray. It opens bottom-right of the main window's screen, then
  where it was last dragged (`localStorage` `pandora.miniPosition`, only if that spot is still on a monitor).
- It plays nothing: the main window keeps the audio and sends `mini://state/v1` (`MiniState`: title, artist, cover
  URL, playing, liked, position, theme) while the mini window is open. It starts on the mini window's `hello` and
  stops on `bye` / Rust's `closed`. Clock-only changes go out at most twice a second (`shouldSend`), so there's no
  timer; the progress bar eases between updates.
- Buttons send `mini://command/v1`: play / pause, previous, next, like, open Pandora (`show_main`). Closing the main
  window for real (not to the tray) closes the mini player too.

## Player bar and panels

`QueuePanel`'s "Save as playlist" saves the current song and what follows, in play order (`audioEngine.playOrder`),
as "Queue <date>" (`save_collection`). `PlayerBar`: cover, title, heart, transport, `SeekBar`, `VolumeControl` (wheel 5 %, arrows 2 %), `OutputPicker`
(devices with headphone / speaker icons), mini player, queue and EQ toggles. `QueuePanel` (right side): Queue and Recently played;
open state in `localStorage` (`pandora.queuePanelOpen`). `EqDrawer`: right sheet with `EqBand` sliders, response curve,
presets, sound toggles, speed, sleep timer, AutoEq import.

## Seek bar (`SeekBar.svelte`, `lib/wave.ts`)

Follows Ice's notch scrubber: one pointer slider with keyboard steps, a rail that thickens on hover, and with
`wavyProgress` a travelling wave on the played part (`wave.ts`, Twin of `app/ui/src/lib/notch/waves.ts`), animated at
most 30 Hz while playing, with a round accent dot at the play head (always shown with the wave; on hover otherwise).

## Now Playing (`NowPlayingOverlay`, `NowPlayingBackdrop`)

`NowPlayingOverlay` is the shell (top bar, two columns, Lyrics / Up next tabs). Left: `NowPlayingCover` (cover,
optionally spinning, beat pulse, title, like / add), `NowPlayingSpectrum`, `SeekBar`, `NowPlayingControls`. Right:
`NowPlayingLyrics` (style switch; Default list with follow / Sync) or `NowPlayingQueue` (`upNext`). Backdrop (`NowPlayingBackdrop`): blurred cover + tint;
with Animated Backdrop, art-coloured orbs (`--art-*`) that pause with the song, in one of two motions
(`settings.backdropMotion`):

- **Blend** (default): `LavaLamp` with `cover`: the blurred cover is drawn inside the lamp's field (so the bass breath
  swells it too) under the same nine orbs at lower opacity. With no artwork it is Lively.
- **Calm**: five orbs on slow circles.
- **Lively** (`LavaLamp.svelte`, after Ice's `NotchBackdrop.svelte`): nine orbs, each looping around its own spot while
  its distance and size change (one `wander` keyframe driven by per-orb CSS variables, periods 26 s × 0.77–1.37), and
  the field swells on bass kicks (`lib/breath.ts`, Twin of Ice's `BreathEnvelope`; kicks are the 55–110 Hz level rising
  over its recent average). The breath samples the analyser at most 30 Hz, only while playing and Now Playing is open;
  not at all with reduced motion.

Spectrum: a 4096-point FFT (~12 Hz bins) read as
log-spaced bands from 55 Hz to 15 kHz (`AudioGraph.spectrumDb` via `getSpectrumDb`; bands narrower than two bins interpolate at their centre, so
bass bars don't move in lockstep), shaped by `lib/spectrum.ts` (Twin of Ice's `beat.ts` / `visualizer.ts`: per-band
range, tilt, gate, springs, resting texture; Pandora adds an −8 dB bass trim and caps the lowest bars at 72 % height,
opening to full over the first 30 % of bars), drawn DPR-sharp at 30 Hz while playing, all in the accent colour.
