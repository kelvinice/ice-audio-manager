<script lang="ts">
  import type { BackdropMotion, PandoraSettings } from "../lib/types";
  import ChipGroup from "./ChipGroup.svelte";
  import SettingsPanel from "./SettingsPanel.svelte";
  import SettingToggle from "./SettingToggle.svelte";
  import ThemePicker from "./ThemePicker.svelte";

  /** Settings → Appearance: theme, artwork accents, Now Playing backdrop and lyrics, small visual extras. */
  interface Props {
    settings: PandoraSettings;
    onUpdateSettings: (patch: Partial<PandoraSettings>) => void;
  }

  let { settings, onUpdateSettings }: Props = $props();

  const MOTIONS: { id: BackdropMotion; label: string; sub: string }[] = [
    { id: "blend", label: "Blend", sub: "Blend: the blurred cover under a softer lava lamp, both breathing with the bass" },
    { id: "calm", label: "Calm", sub: "Calm: a few soft orbs on slow circles" },
    { id: "lively", label: "Lively", sub: "Lively: Ice's lava lamp, nine orbs wandering and breathing with the bass" },
  ];
  let motionSub = $derived(MOTIONS.find((m) => m.id === settings.backdropMotion)?.sub ?? MOTIONS[0].sub);
</script>

<ThemePicker theme={settings.theme} onSelect={(theme) => onUpdateSettings({ theme })} />

<SettingsPanel title="Appearance & Lyrics">
  <SettingToggle
    title="Album artwork accents"
    sub="Buttons and highlights take the playing cover’s color instead of your theme’s"
    checked={settings.artworkAccents}
    onChange={(artworkAccents) => onUpdateSettings({ artworkAccents })}
  />
  <SettingToggle
    title="Animated Backdrop"
    sub="Ambient glow in Now Playing"
    checked={settings.animatedCanvas}
    onChange={(animatedCanvas) => onUpdateSettings({ animatedCanvas })}
  />
  <SettingToggle title="Backdrop Motion" sub={motionSub} muted={!settings.animatedCanvas}>
    {#snippet control()}
      <ChipGroup
        label="Backdrop motion"
        options={MOTIONS}
        value={settings.backdropMotion}
        disabled={!settings.animatedCanvas}
        onSelect={(backdropMotion) => onUpdateSettings({ backdropMotion })}
      />
    {/snippet}
  </SettingToggle>
  <SettingToggle
    title="Lyrics Romanization"
    sub="Japanese, Korean, and Cyrillic offline romanization"
    checked={settings.showRomaji}
    onChange={(showRomaji) => onUpdateSettings({ showRomaji })}
  />
  <SettingToggle
    title="Wavy Progress Bar"
    sub="Animated wave along progress bar while playing"
    checked={settings.wavyProgress}
    onChange={(wavyProgress) => onUpdateSettings({ wavyProgress })}
  />
  <SettingToggle
    title="Spinning Vinyl Cover"
    sub="Rotate album artwork inside Now Playing"
    checked={settings.spinningCover}
    onChange={(spinningCover) => onUpdateSettings({ spinningCover })}
  />
  <SettingToggle
    title="Sidebar Audio Card"
    sub="Show output device in sidebar"
    checked={settings.showIceCardInSidebar}
    onChange={(showIceCardInSidebar) => onUpdateSettings({ showIceCardInSidebar })}
  />
</SettingsPanel>
