<script lang="ts">
  // D-27 hibernate, always the last of the card's buttons (owner, 2026-11-29): the bottom of the Floating side rail or
  // the end of the Edge Nook toolbar, set apart by a hairline like a window's close button. Never a widget choice.
  import DeviceIcon from './DeviceIcon.svelte';

  interface Props {
    variant: 'rail' | 'toolbar';
    onHibernate: () => void;
  }

  let { variant, onHibernate }: Props = $props();
</script>

<span class="edge" class:rail={variant === 'rail'}>
  <button
    class="hb"
    type="button"
    title="Hibernate: a plain notch for meetings and screen sharing. Wake it from the tray icon or Settings."
    aria-label="Hibernate the notch"
    onclick={onHibernate}
  >
    <DeviceIcon kind="moon" size={variant === 'rail' ? 13 : 12} />
  </button>
</span>

<style>
  .edge {
    display: inline-flex;
    align-items: center;
    margin-left: 2px;
    padding-left: 3px;
    border-left: 1px solid var(--ice-control-border);
  }

  .edge.rail {
    margin: 0;
    padding: 3px 0 0;
    border-left: none;
    border-top: 1px solid var(--ice-control-border);
  }

  .hb {
    appearance: none;
    width: 22px;
    height: 22px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid transparent;
    border-radius: var(--ice-radius-pill);
    background: transparent;
    color: var(--ice-fg-muted);
    cursor: pointer;
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .rail .hb {
    width: 24px;
    height: 24px;
  }

  .hb:hover {
    background: var(--ice-control-bg-hover);
    color: var(--ice-fg);
  }

  .hb:focus-visible {
    outline: 2px solid var(--ice-accent);
    outline-offset: 1px;
  }
</style>
