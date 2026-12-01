<script lang="ts">
  import type { ToastKind } from "../lib/toasts.svelte";
  import { audioEngine } from "../lib/audio";
  import { MAX_CROSSFADE_S, type CallAction, type PandoraSettings } from "../lib/types";
  import ChipGroup from "./ChipGroup.svelte";
  import SettingsPanel from "./SettingsPanel.svelte";
  import SettingToggle from "./SettingToggle.svelte";

  /** Settings → Playback: autoplay radio, during calls, Windows media controls, crossfade, startup volume. */
  interface Props {
    settings: PandoraSettings;
    onUpdateSettings: (patch: Partial<PandoraSettings>) => void;
    onNotify: (msg: string, kind?: ToastKind) => void;
  }

  let { settings, onUpdateSettings, onNotify }: Props = $props();

  let startupVolPct = $derived(Math.round((settings.defaultVolume ?? 0.85) * 100));
  let crossfade = $derived(Math.round(settings.crossfadeSeconds ?? 0));

  const CALL_OPTIONS: { id: CallAction; label: string }[] = [
    { id: "off", label: "Keep playing" },
    { id: "pause", label: "Pause" },
    { id: "duck", label: "Lower" },
  ];
</script>

<SettingsPanel title="Playback">
  <SettingToggle
    title="Autoplay Radio"
    sub="Queue similar songs automatically"
    checked={settings.autoQueueRelated}
    onChange={(autoQueueRelated) => onUpdateSettings({ autoQueueRelated })}
  />
  <SettingToggle
    title="During calls"
    sub="Uses Ice's call mode (turn it on in Ice → Settings). Pause plays again when the call ends."
  >
    {#snippet control()}
      <ChipGroup
        label="During calls"
        options={CALL_OPTIONS}
        value={settings.callAction ?? "off"}
        onSelect={(callAction) => onUpdateSettings({ callAction })}
      />
    {/snippet}
  </SettingToggle>
  <SettingToggle
    title="Windows Media Controls"
    sub="Show track info in Windows & Ice Notch"
    checked={settings.mediaSessionEnabled}
    onChange={(mediaSessionEnabled) => onUpdateSettings({ mediaSessionEnabled })}
  />

  <div class="slider-block">
    <div class="slider-top">
      <div>
        <div class="row-title">Crossfade</div>
        <div class="row-sub">The next song starts under the end of this one; skipping crosses over quickly</div>
      </div>
      <strong>{crossfade > 0 ? `${crossfade} s` : "Off"}</strong>
    </div>
    <input
      type="range"
      aria-label="Crossfade seconds"
      aria-valuetext={crossfade > 0 ? `${crossfade} seconds` : "Off"}
      min="0"
      max={MAX_CROSSFADE_S}
      step="1"
      value={crossfade}
      oninput={(e) => onUpdateSettings({ crossfadeSeconds: Number((e.target as HTMLInputElement).value) })}
    />
  </div>

  <div class="slider-block">
    <div class="slider-top">
      <div>
        <div class="row-title">Startup Volume</div>
        <div class="row-sub">Default volume when Pandora opens</div>
      </div>
      <div class="slider-right">
        <strong>{startupVolPct}%</strong>
        <button
          class="btn-mini"
          onclick={() => {
            audioEngine.setVolume(settings.defaultVolume);
            onNotify(`Volume set to ${startupVolPct}%`);
          }}
        >
          Apply
        </button>
      </div>
    </div>
    <input
      type="range"
      aria-label="Startup volume"
      min="0"
      max="100"
      value={startupVolPct}
      oninput={(e) => onUpdateSettings({ defaultVolume: Number((e.target as HTMLInputElement).value) / 100 })}
    />
  </div>
</SettingsPanel>

<style>
  .slider-block {
    margin-top: 10px;
    padding: 12px;
    border-radius: 12px;
    background: var(--p-fill);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .slider-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
  }

  .slider-right {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .slider-block input[type="range"] {
    width: 100%;
    accent-color: var(--p-accent);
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

  .btn-mini {
    padding: 4px 10px;
    border-radius: 8px;
    font-size: 11px;
    font-weight: 600;
    background: var(--p-fill);
    border: 1px solid var(--p-border);
  }

  .btn-mini:hover {
    background: color-mix(in srgb, var(--p-text) 12%, var(--p-fill));
  }
</style>
