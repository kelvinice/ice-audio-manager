<script lang="ts">
  import { tick } from "svelte";
  import Icon from "./Icon.svelte";

  /**
   * A search button that grows into a filter field in place (a page's action row). Escape, the clear button, or
   * leaving it empty folds it back; a filter in use keeps it open.
   */
  interface Props {
    value: string;
    placeholder?: string;
    /** What it searches, for the button ("Search in playlist"). */
    label?: string;
  }

  let { value = $bindable(), placeholder = "Filter by title, artist or album", label = "Search" }: Props = $props();

  let open = $state(false);
  let input = $state<HTMLInputElement>();
  let button = $state<HTMLButtonElement>();

  async function reveal() {
    if (open && !value) {
      open = false;
      return;
    }
    open = true;
    await tick();
    input?.focus();
  }

  function fold(refocus: boolean) {
    value = "";
    open = false;
    if (refocus) button?.focus();
  }

  function onKey(e: KeyboardEvent) {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    fold(true);
  }
</script>

<div class="ft" class:open role="search">
  <button bind:this={button} class="btn-icon toggle" title={label} aria-label={label} aria-expanded={open} onclick={reveal}>
    <Icon name="search" size={17} />
  </button>
  <div class="field" inert={!open}>
    <input
      bind:this={input}
      bind:value
      type="text"
      {placeholder}
      aria-label={label}
      onkeydown={onKey}
      onblur={() => {
        if (!value) open = false;
      }}
    />
    <button
      class="btn-icon sm clear"
      class:shown={Boolean(value)}
      aria-label="Clear search"
      title="Clear search"
      tabindex={value ? 0 : -1}
      onclick={() => fold(true)}
    >
      <Icon name="x" size={13} />
    </button>
  </div>
</div>

<style>
  /* The pill's fill and the field grow out of the button, right to left when the row pins it to the end. */
  .ft {
    display: inline-flex;
    align-items: center;
    height: 38px;
    border-radius: 999px;
    background: transparent;
    transition: background 0.22s ease;
  }

  .ft.open {
    background: var(--p-fill);
  }

  .toggle {
    flex-shrink: 0;
  }

  .ft.open .toggle {
    color: var(--p-text);
    background: transparent;
  }

  .field {
    display: flex;
    align-items: center;
    width: 0;
    overflow: hidden;
    opacity: 0;
    translate: 8px 0;
    transition:
      width 0.28s cubic-bezier(0.2, 0.8, 0.2, 1),
      opacity 0.18s ease,
      translate 0.28s cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  .ft.open .field {
    width: min(260px, 42vw);
    opacity: 1;
    translate: 0 0;
  }

  .field input {
    flex: 1;
    min-width: 0;
    border: none;
    outline: none;
    background: transparent;
    color: var(--p-text);
    font-size: 13px;
  }

  .field input::placeholder {
    color: var(--p-text-dim);
  }

  .clear {
    flex-shrink: 0;
    margin-right: 4px;
    opacity: 0;
    scale: 0.8;
    pointer-events: none;
    transition:
      opacity 0.14s ease,
      scale 0.14s ease;
  }

  .clear.shown {
    opacity: 1;
    scale: 1;
    pointer-events: auto;
  }

  .ft:focus-within {
    outline: 2px solid var(--p-accent);
    outline-offset: 1px;
  }

  .ft:not(.open):focus-within {
    outline: none;
  }
</style>
