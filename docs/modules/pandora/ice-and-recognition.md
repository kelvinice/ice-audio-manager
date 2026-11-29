# Pandora, Ice and song recognition

> Paths: `pandora/src-tauri/src/{ice_bridge,companion,recognition}.rs`, components `IceHubView`, `IceSoundCard`,
> `IceNotchCard`, `RecognizeView`, `lib/devices.ts` ·
> Part of [Pandora](README.md). The user-level story (modes, launching each other, notch widget) is in
> [docs/pandora.md](../../pandora.md).

## Pandora → Ice (`ice_bridge.rs`, `IceHubView`)

- **Embedded:** no Ice running → Pandora runs `ice_win::audio_engine::AudioEngine` in process (devices, volume, mic,
  spatial, hotkeys, call mode, 14-band meter).
- **Connected:** Ice running (probed with `OpenMutexW` on `Local\IceAudioManager.Desktop`, closed at once, never held)
  → the embedded engine stops so Ice keeps hotkeys, call mode and the notch. Commands go over Ice's loopback bridge
  (`%LOCALAPPDATA%\IceAudioManager\bridge.json`), or for older Ice, direct `ice_win` calls plus `config.toml` edits.
- `ice_launch_standalone` stops the embedded engine, then starts Ice found via Ice's `install.json` (then
  `target\{release,debug}`; `find_standalone_ice_exe`). The mode preference is `library.iceModePref`.
- Events `ice://status/v1`, `ice://snapshot/v1`, `ice://meter/v1` (meter only while `ice_set_meter_active`).
- The Ice Audio page (`IceHubView`): a header with the engine status and the main actions (refresh, Ice settings,
  Start / Stop Ice); `IceSoundCard` (output devices as a list, volume with mute, live meter, microphone, spatial sound,
  call ducking) beside `IceNotchCard` (theme, style, performance pickers; lyrics, spectrum, moving background,
  hibernate switches; show / hide notch); and a Connection card with the engine mode (Auto / Built-in / External)
  and what it means. Device names and spatial labels come from `lib/devices.ts` (shared with `OutputPicker`).

## Ice → Pandora (`companion.rs`, experimental)

A loopback listener with a per-run token in `%LOCALAPPDATA%\Pandora\bridge.json` (removed on exit), protocol in
`ice_core::companion`: `ping`, `show`, `recognize`. One short thread per connection, at most four, since a recognition
blocks ~10 s. `install.json` is written at every start so Ice can launch Pandora (`--background` keeps it in the tray).
A recognition Ice asked for emits `companion://recognized/v1` so the UI shows a notice.

`call { active }` (plan I2): Ice's call mode saw a call start or end; Pandora emits `ice://call/v1`. The built-in
engine (no Ice running) emits the same from its own `EngineEvent::CallChanged`. The player (`lib/callMode.ts`,
`audioEngine.onCall`) follows `settings.callAction`: **Pause** (and play again when the call ends, unless the listener
pressed play / pause meanwhile), **Lower** (Pandora's own level × 0.25 for the whole call, 0.4 s fades), or **Keep
playing** (default; Ice's call mode still lowers the playing app while people talk).

## Recognition (`recognition.rs`, `RecognizeView`)

WASAPI capture of system playback (loopback) or the microphone, a pure-Rust Shazam-compatible fingerprint (2048-point
FFT), then the Shazam discovery lookup. `recognize_now` in `main.rs` is the only path (Recognize view and Ice): it
refuses a second capture while one runs, saves the match in `recognitionHistory` and emits `library://changed/v1`.
Status streams on `recognition://status/v1`; `cancel_recognition` stops it. Matches can be played on YouTube Music,
liked or added to a playlist.
