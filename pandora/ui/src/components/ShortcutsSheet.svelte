<script lang="ts">
  import { SHORTCUT_LIST } from "../lib/shortcuts";
  import Icon from "./Icon.svelte";

  /** The "?" sheet: every in-app keyboard shortcut (`lib/shortcuts.ts`). */
  interface Props {
    open: boolean;
    onClose: () => void;
  }

  let { open, onClose }: Props = $props();
</script>

{#if open}
  <div class="backdrop" role="presentation" onclick={onClose} onkeydown={(e) => e.key === "Escape" && onClose()}>
    <div
      class="sheet card-glass"
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      tabindex="-1"
      onclick={(e) => e.stopPropagation()}
      onkeydown={(e) => e.key === "Escape" && onClose()}
    >
      <div class="head">
        <h3>Keyboard shortcuts</h3>
        <button class="btn-icon" aria-label="Close" onclick={onClose}><Icon name="x" size={16} /></button>
      </div>
      <dl>
        {#each SHORTCUT_LIST as item (item.label)}
          <div class="row">
            <dt>{item.label}</dt>
            <dd>
              {#each item.keys as k, i (i)}<kbd>{k}</kbd>{/each}
            </dd>
          </div>
        {/each}
      </dl>
      <p class="hint">Shortcuts work while Pandora's window is in front, not while you type in a box.</p>
    </div>
  </div>
{/if}

<svelte:window onkeydown={(e) => open && e.key === "Escape" && onClose()} />

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 80;
    display: grid;
    place-items: center;
    background: rgb(0 0 0 / 0.45);
  }

  .sheet {
    width: min(440px, calc(100vw - 32px));
    padding: 18px 20px 16px;
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
  }

  h3 {
    margin: 0;
    font-size: 16px;
  }

  dl {
    margin: 0;
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 7px 0;
    border-top: 1px solid var(--p-border);
  }

  dt {
    font-size: 13px;
  }

  dd {
    margin: 0;
    display: flex;
    gap: 4px;
  }

  kbd {
    min-width: 24px;
    padding: 2px 7px;
    border-radius: 6px;
    border: 1px solid var(--p-border);
    background: var(--p-fill);
    font-family: inherit;
    font-size: 12px;
    font-weight: 650;
    text-align: center;
  }

  .hint {
    margin: 10px 0 0;
    font-size: 12px;
    color: var(--p-text-dim);
  }
</style>
