<script lang="ts">
  import type { ToastKind } from "../lib/toasts.svelte";
  import type { AppPaths, EngineSnapshot, IceStatus, LibraryState, PandoraSettings } from "../lib/types";
  import AppearanceSettings from "./AppearanceSettings.svelte";
  import ExperimentalPanel from "./ExperimentalPanel.svelte";
  import IceBridgeSettings from "./IceBridgeSettings.svelte";
  import Icon from "./Icon.svelte";
  import LaunchAtSignIn from "./LaunchAtSignIn.svelte";
  import PlaybackSettings from "./PlaybackSettings.svelte";
  import SettingsPanel from "./SettingsPanel.svelte";
  import SettingToggle from "./SettingToggle.svelte";
  import StorageSettings from "./StorageSettings.svelte";

  /** Settings: a segmented tab per section; each section is its own component (General is short enough to stay). */
  interface Props {
    settings: PandoraSettings;
    library: LibraryState;
    iceStatus: IceStatus;
    iceSnapshot: EngineSnapshot | null;
    appPaths: AppPaths | null;
    onUpdateSettings: (patch: Partial<PandoraSettings>) => void;
    onResetSettings: () => void;
    onSetModePref: (pref: "auto" | "embedded" | "connected") => void;
    onStatusChange: (status: IceStatus) => void;
    onOpenEq: () => void;
    onOpenIceHub: () => void;
    onRescanLocal: () => void;
    onClearCache: () => void;
    onOpenDownloads: () => void;
    onNotify: (msg: string, kind?: ToastKind) => void;
  }

  let {
    settings,
    library,
    iceStatus,
    iceSnapshot,
    appPaths,
    onUpdateSettings,
    onResetSettings,
    onSetModePref,
    onStatusChange,
    onOpenEq,
    onOpenIceHub,
    onRescanLocal,
    onClearCache,
    onOpenDownloads,
    onNotify,
  }: Props = $props();

  const sections = [
    { id: "General", icon: "settings" },
    { id: "Appearance", icon: "sparkles" },
    { id: "Playback", icon: "play" },
    { id: "Ice Audio", icon: "snowflake" },
    { id: "Storage", icon: "folder" },
    { id: "Experimental", icon: "flask" },
  ] as const;
  type Section = (typeof sections)[number]["id"];
  let section = $state<Section>("General");
  let sectionIdx = $derived(sections.findIndex((s) => s.id === section));
  /** Which way the new section slides in: from the right when moving right, from the left when moving left. */
  let direction = $state(1);

  function selectSection(idx: number) {
    const next = sections[(idx + sections.length) % sections.length];
    if (next.id === section) return;
    direction = idx > sectionIdx ? 1 : -1;
    section = next.id;
  }

  function onTabKey(e: KeyboardEvent) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    selectSection(sectionIdx + (e.key === "ArrowRight" ? 1 : -1));
    (e.currentTarget as HTMLElement).querySelector<HTMLElement>(`[data-idx="${sectionIdx}"]`)?.focus();
  }
</script>

<div class="page">
  <header class="hero">
    <div>
      <h1>Settings</h1>
    </div>
    <div class="hero-actions">
      <button class="btn-ghost" onclick={onOpenEq}>
        <Icon name="sliders" size={15} />
        <span>Equalizer</span>
      </button>
      <button class="btn-primary" onclick={onOpenIceHub}>
        <Icon name="snowflake" size={15} />
        <span>Ice Audio</span>
      </button>
    </div>
  </header>

  <!-- svelte-ignore a11y_interactive_supports_focus -->
  <div
    class="tabs"
    role="tablist"
    aria-label="Settings sections"
    tabindex="-1"
    style:--count={sections.length}
    style:--index={sectionIdx}
    onkeydown={onTabKey}
  >
    <span class="indicator" aria-hidden="true"></span>
    {#each sections as item, i (item.id)}
      <button
        role="tab"
        data-idx={i}
        aria-selected={section === item.id}
        tabindex={section === item.id ? 0 : -1}
        class:active={section === item.id}
        onclick={() => selectSection(i)}
      >
        <Icon name={item.icon} size={15} />
        <span>{item.id}</span>
      </button>
    {/each}
  </div>

  {#key section}
  <div class="section-body" role="tabpanel" aria-label={section} style:--dir={direction}>
  {#if section === "General"}
    <SettingsPanel title="Startup">
      <LaunchAtSignIn {onNotify} />
      <SettingToggle
        title="Minimize to System Tray on Close"
        sub="Keep music playing in the tray when clicking the close button"
        checked={settings.closeToTray}
        onChange={(closeToTray) => onUpdateSettings({ closeToTray })}
      />
    </SettingsPanel>
  {:else if section === "Appearance"}
    <AppearanceSettings {settings} {onUpdateSettings} />
  {:else if section === "Playback"}
    <PlaybackSettings {settings} {onUpdateSettings} {onNotify} />
  {:else if section === "Ice Audio"}
    <IceBridgeSettings
      {settings}
      modePref={library.iceModePref}
      {iceStatus}
      {iceSnapshot}
      {onUpdateSettings}
      {onSetModePref}
      {onStatusChange}
      {onNotify}
    />
  {:else if section === "Experimental"}
    <ExperimentalPanel {settings} {onUpdateSettings} />
  {:else}
    <StorageSettings
      {settings}
      {library}
      {appPaths}
      {onUpdateSettings}
      {onOpenDownloads}
      {onClearCache}
      {onRescanLocal}
      {onResetSettings}
      {onNotify}
    />
  {/if}
  </div>
  {/key}
</div>

<style>
  .page {
    padding: 24px 28px 40px;
    display: flex;
    flex-direction: column;
    gap: 18px;
  }

  .hero {
    padding: 4px 0;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 16px;

  }

  .hero h1 {
    margin: 0;
    font-size: clamp(28px, 3vw, 40px);
    letter-spacing: -.04em;
  }

  .hero-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }

  .page { max-width: 1100px; margin-inline: auto; }

  /* Segmented tabs: one pill slides under the chosen tab. */
  .tabs {
    position: relative;
    display: grid;
    grid-template-columns: repeat(var(--count), minmax(0, 1fr));
    max-width: 880px;
    padding: 4px;
    border-radius: 999px;
    background: var(--p-fill);
  }

  .indicator {
    position: absolute;
    top: 4px;
    bottom: 4px;
    left: 4px;
    width: calc((100% - 8px) / var(--count));
    border-radius: 999px;
    background: var(--p-surface-elevated);
    box-shadow: 0 1px 6px rgb(0 0 0 / 0.22);
    transform: translateX(calc(var(--index) * 100%));
    transition: transform 0.34s cubic-bezier(0.3, 1.25, 0.5, 1);
  }

  .tabs button {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-width: 0;
    height: 38px;
    padding: 0 10px;
    border-radius: 999px;
    color: var(--p-text-muted);
    font-size: 13.5px;
    font-weight: 600;
    white-space: nowrap;
    transition: color 0.2s ease;
  }

  .tabs button span {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .tabs button:hover {
    color: var(--p-text);
  }

  .tabs button.active {
    color: var(--p-text);
  }

  .tabs button.active :global(.p-icon) {
    color: var(--p-accent-bright);
  }

  .tabs button:focus-visible {
    outline: 2px solid var(--p-accent);
    outline-offset: -2px;
  }

  .section-body {
    display: flex;
    flex-direction: column;
    gap: 18px;
    animation: section-in 0.3s cubic-bezier(0.2, 0.8, 0.2, 1) both;
  }

  @keyframes section-in {
    from {
      opacity: 0;
      transform: translateX(calc(var(--dir) * 22px));
    }
  }

  @media (max-width: 620px) {
    .tabs button span {
      display: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .indicator {
      transition: none;
    }

    .section-body {
      animation: none;
    }
  }
</style>
