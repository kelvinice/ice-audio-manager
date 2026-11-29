# Pandora appearance and shell

> Paths: `pandora/ui/src/{App.svelte,app.css,palettes.css}`, `lib/{theme.ts,router.svelte.ts}`, components `TitleBar`, `Sidebar`,
> `ThemePicker`, `SettingsView` (+ `AppearanceSettings`, `PlaybackSettings`, `IceBridgeSettings`, `SettingsPanel`,
> `SettingToggle`, `ChipGroup`), `PageHero`, `MoreMenu`, `ConfirmModal`, `Icon` · Part of [Pandora](README.md)

## Themes and accents

- `settings.theme`: Midnight (default), Ice, Light Ice (`iceLight`, Ice's `ice_light` palette), Daylight, Ember, Use
  Windows (follows the system scheme live). Light themes (Daylight, Light Ice) blend backdrop orbs with `multiply`. `App.svelte`
  sets `data-theme` on the root; `palettes.css` defines every `--p-*` token with `light-dark()`.
- Accent: `--p-tone` → `--p-accent`, `--p-accent-bright`, `--p-accent-soft`, `--p-glow-1`, `--p-surface-tint`. It is the
  theme's `--p-seed` unless **Album artwork accents** (`settings.artworkAccents`, off by default) is on; then
  `setArtworkAccents` puts `data-artwork-accents` on the root and `--p-tone` follows `--art-primary`.
- Cover colours: `applyMaterialThemeFromArt` (`lib/theme.ts`) decodes the cover through the `/art` proxy into
  `--art-primary/secondary/tertiary` on every track change; only the latest decode may write them. The Now Playing
  backdrop always uses them.
- `ThemePicker` previews use the same tokens with the `--art-*` values cleared.
- Liked hearts use `--p-love`, apart from the accent. Use tokens in components, never colour literals.

## Shell

- `TitleBar`: native frame off (`decorations: false`). App menu (incl. Mini player, Keyboard shortcuts and Quit), Back / Forward over the route history in
  `lib/router.svelte.ts` (`Router`; App also maps Alt+Left/Right and mouse buttons 4/5), Home, search, Identify, the Ice snowflake (`ice_wake_and_peek`
  starts Ice and peeks its notch for 2 s), minimize / maximize / close. Empty space is `data-tauri-drag-region`.
- Close-to-tray (`closeToTray`): closing hides the window; Quit really exits.
- Toasts (`lib/toasts.svelte.ts`, `Toaster`): bottom centre above the player bar, newest at the bottom, at most 3.
  Kinds `success` (check, `--p-success`), `info` (`--p-accent-bright`) and `error` (`--p-danger`, stays 7 s instead
  of 3.5 s); hovering or focusing one holds it; a close button on each; a `key` updates one in place (download
  progress, player errors). `PandoraApp.showNotice(msg, kind, key)` and every view's `onNotify(msg, kind?)` use it;
  player errors (`playerStore.error`) become error toasts. Errors use `role="alert"`, the stack is `aria-live="polite"`;
  no animation with reduced motion.
- `Sidebar`: navigation panel and "Your Library" panel; optional Ice audio card (`showIceCardInSidebar`).
- `SettingsView` (header, segmented tabs) with one component per section: General (inline; opens first; Startup:
  launch at sign-in via `LaunchAtSignIn`, minimize to tray), `AppearanceSettings` (theme, Appearance & Lyrics),
  `PlaybackSettings`, `IceBridgeSettings`, `StorageSettings`, `ExperimentalPanel`. Sections build on `SettingsPanel`
  (card + heading), `SettingToggle` (title, one-line explanation, checkbox or a `control` snippet) and `ChipGroup`
  (pill radio group).
  The tabs are a segmented control (icons, a sliding highlight, arrow keys); the chosen section slides in from the side you moved
  towards. Library tab content fades in on change. Both animations are off with reduced motion.

## Building blocks

Buttons in `app.css`: solid accent `btn-primary` / `btn-play`, translucent pill `btn-ghost`, bare `btn-icon` with
`.solid` (dark circle) for the one key control in a spot. Closing uses icons, not "Close" labels. `PageHero` is the
playlist / album header; `MoreMenu` is every "…" menu (`checked`, `hint`, `heading`, `danger`). Font: Figtree
(bundled, OFL-1.1), with Segoe UI / Yu Gothic UI / Malgun Gothic for other scripts. Windows icons and the sidebar mark
share the Pandora diamond; regenerate them as described in [asset credits](../../../assets/CREDITS.md).
