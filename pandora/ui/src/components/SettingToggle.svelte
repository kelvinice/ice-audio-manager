<script lang="ts">
  import type { Snippet } from "svelte";

  /**
   * A Settings row: title and one-line explanation on the left; a checkbox on the right, or `control` (chips, a
   * button) in its place. Twin: `.toggle-row` in LaunchAtSignIn.svelte.
   */
  interface Props {
    title: string;
    sub: string;
    checked?: boolean;
    onChange?: (checked: boolean) => void;
    /** Dimmed (the setting depends on another that is off). */
    muted?: boolean;
    /** Less space above (inside a column rather than a list). */
    compact?: boolean;
    control?: Snippet;
  }

  let { title, sub, checked = false, onChange, muted = false, compact = false, control }: Props = $props();
</script>

{#snippet text()}
  <div>
    <div class="row-title">{title}</div>
    <div class="row-sub">{sub}</div>
  </div>
{/snippet}

{#if control}
  <div class="toggle-row" class:muted class:compact>
    {@render text()}
    {@render control()}
  </div>
{:else}
  <label class="toggle-row" class:muted class:compact>
    {@render text()}
    <input type="checkbox" {checked} onchange={(e) => onChange?.((e.target as HTMLInputElement).checked)} />
  </label>
{/if}

<style>
  .toggle-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    padding: 12px 0;
    border-top: 1px solid var(--p-border);
  }

  label.toggle-row {
    cursor: pointer;
  }

  .toggle-row.muted {
    opacity: 0.55;
    cursor: default;
  }

  .toggle-row.compact {
    margin-top: 8px;
  }

  .row-title {
    font-size: 13px;
    font-weight: 600;
  }

  .row-sub {
    font-size: 12px;
    color: var(--p-text-dim);
    margin-top: 3px;
  }
</style>
