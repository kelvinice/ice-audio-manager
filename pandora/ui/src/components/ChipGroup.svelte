<script lang="ts" generics="T extends string">
  /** A row of pill choices, one selected (a radio group). */
  interface Props {
    label: string;
    options: readonly { id: T; label: string }[];
    value: T;
    disabled?: boolean;
    onSelect: (id: T) => void;
  }

  let { label, options, value, disabled = false, onSelect }: Props = $props();
</script>

<div class="pref-row" role="radiogroup" aria-label={label}>
  {#each options as option (option.id)}
    <button
      class="chip"
      role="radio"
      aria-checked={value === option.id}
      class:active={value === option.id}
      {disabled}
      onclick={() => onSelect(option.id)}
    >
      {option.label}
    </button>
  {/each}
</div>

<style>
  .pref-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 4px;
  }

  .chip {
    padding: 6px 13px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 600;
    background: var(--p-fill);
    border: 1px solid var(--p-border);
    transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease, transform 0.12s ease;
  }

  .chip:active {
    transform: scale(0.95);
  }

  .chip.active {
    background: var(--p-accent-soft);
    color: var(--p-accent-bright);
    border-color: var(--p-accent);
  }
</style>
