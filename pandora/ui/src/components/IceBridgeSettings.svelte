<script lang="ts">
  import type { ToastKind } from "../lib/toasts.svelte";
  import { launchIceStandalone, openIceSettings, pingIceBridge, stopIceStandalone, toggleIceNotch } from "../lib/ipc";
  import type { EngineSnapshot, IceStatus, LibraryState, PandoraSettings } from "../lib/types";
  import ChipGroup from "./ChipGroup.svelte";
  import Icon from "./Icon.svelte";
  import SettingsPanel from "./SettingsPanel.svelte";
  import SettingToggle from "./SettingToggle.svelte";

  type ModePref = LibraryState["iceModePref"];

  /** Settings → Ice Audio: which engine Pandora uses (built-in or a running Ice), and Ice's notch and app. */
  interface Props {
    settings: PandoraSettings;
    modePref: ModePref;
    iceStatus: IceStatus;
    iceSnapshot: EngineSnapshot | null;
    onUpdateSettings: (patch: Partial<PandoraSettings>) => void;
    onSetModePref: (pref: ModePref) => void;
    onStatusChange: (status: IceStatus) => void;
    onNotify: (msg: string, kind?: ToastKind) => void;
  }

  let { settings, modePref, iceStatus, iceSnapshot, onUpdateSettings, onSetModePref, onStatusChange, onNotify }: Props =
    $props();

  const MODES: { id: ModePref; label: string }[] = [
    { id: "auto", label: "Auto" },
    { id: "embedded", label: "Built-in" },
    { id: "connected", label: "External" },
  ];

  let busy = $state(false);
  let bridgeError = $state<string | null>(null);
  let defaultPlayback = $derived(iceSnapshot?.playback.find((d) => d.isDefault));

  let bridgeLabel = $derived(
    iceStatus.bridgeConnected
      ? "Connected"
      : iceStatus.standaloneRunning
        ? "External"
        : iceStatus.mode === "embedded"
          ? "Built-in"
          : iceStatus.mode === "fake"
            ? "Fake"
            : "Offline",
  );

  async function run(fn: () => Promise<IceStatus | void>, okMsg: string) {
    busy = true;
    bridgeError = null;
    try {
      const res = await fn();
      if (res) onStatusChange(res);
      onNotify(okMsg, "success");
    } catch (e) {
      bridgeError = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }
</script>

<SettingsPanel title="Ice Audio Bridge">
  {#snippet aside()}
    <div class="bridge-badges">
      <span class="pill-badge" class:live={iceStatus.bridgeConnected}>{bridgeLabel}</span>
      {#if iceStatus.notchExpanded !== null}
        <span class="meta-chip">Notch: {iceStatus.notchExpanded ? "Expanded" : "Collapsed"}</span>
      {/if}
    </div>
  {/snippet}

  {#if bridgeError || iceStatus.error}
    <div class="err-box">{bridgeError ?? iceStatus.error}</div>
  {/if}

  <div class="bridge-grid">
    <div class="bridge-col">
      <div class="row-title">Engine Mode</div>
      <ChipGroup label="Engine mode" options={MODES} value={modePref} onSelect={onSetModePref} />
      <SettingToggle
        title="Launch Ice on Startup"
        sub="Start Ice Audio Manager automatically"
        compact
        checked={settings.autoLaunchIceNotch}
        onChange={(autoLaunchIceNotch) => onUpdateSettings({ autoLaunchIceNotch })}
      />
    </div>

    <div class="bridge-col">
      <div class="row-title">Controls</div>
      <div class="row-sub">Output: <strong>{defaultPlayback?.name ?? "Default Output"}</strong></div>
      <div class="btn-wrap">
        <button class="btn-ghost" disabled={busy} onclick={() => void run(pingIceBridge, "Refreshed status")}>
          <Icon name="refresh" size={14} spin={busy} />
          <span>Refresh</span>
        </button>
        <button
          class="btn-ghost"
          disabled={busy || !iceStatus.bridgeConnected}
          title={iceStatus.bridgeConnected ? "Toggle desktop Notch" : "Launch Ice to control Notch"}
          onclick={() => void run(toggleIceNotch, "Toggled Ice Notch")}
        >
          <Icon name="panel-top" size={14} />
          <span>{iceStatus.notchExpanded ? "Collapse Notch" : "Toggle Notch"}</span>
        </button>
        <button
          class="btn-ghost"
          disabled={busy || !iceStatus.bridgeConnected}
          onclick={() => void run(openIceSettings, "Opened Ice Settings")}
        >
          <Icon name="settings" size={14} />
          <span>Ice Settings</span>
        </button>
        {#if iceStatus.standaloneRunning}
          <button class="btn-ghost" disabled={busy} onclick={() => void run(stopIceStandalone, "Switched to built-in engine")}>
            <Icon name="power" size={14} />
            <span>Stop Ice</span>
          </button>
        {:else}
          <button
            class="btn-primary"
            disabled={busy || !iceStatus.standaloneExe}
            onclick={() => void run(launchIceStandalone, "Launched Ice Audio Manager")}
          >
            <Icon name="snowflake" size={15} />
            <span>Launch Ice</span>
          </button>
        {/if}
      </div>
    </div>
  </div>
</SettingsPanel>

<style>
  .bridge-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .pill-badge.live {
    background: rgba(52, 211, 153, 0.16);
    color: var(--p-success);
    border: 1px solid rgba(52, 211, 153, 0.45);
  }

  .meta-chip {
    font-size: 11px;
    padding: 4px 10px;
    border-radius: 999px;
    background: var(--p-fill);
    color: var(--p-text-muted);
  }

  .err-box {
    padding: 10px 14px;
    border-radius: 10px;
    background: rgba(239, 68, 68, 0.14);
    border: 1px solid rgba(239, 68, 68, 0.35);
    color: var(--p-danger);
    font-size: 12px;
  }

  .bridge-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
    gap: 16px;
  }

  .bridge-col {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  /* Twin: `.row-title` / `.row-sub` in SettingToggle.svelte. */
  .row-title {
    font-size: 13px;
    font-weight: 600;
  }

  .row-sub {
    font-size: 12px;
    color: var(--p-text-dim);
    margin-top: 3px;
  }

  .btn-wrap {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
</style>
