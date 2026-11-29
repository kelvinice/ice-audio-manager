<script lang="ts">
  import Icon from "./Icon.svelte";

  /** "Move to folder": pick a folder in use, type a new one, or no folder (`playlist_edit.rs`). */
  interface Props {
    playlistName: string;
    current: string | null;
    folders: string[];
    onSave: (folder: string | null) => void;
    onClose: () => void;
  }

  let { playlistName, current, folders, onSave, onClose }: Props = $props();

  // svelte-ignore state_referenced_locally
  let choice = $state<string | null>(current);
  let newName = $state("");

  function submit(e: Event) {
    e.preventDefault();
    const typed = newName.trim();
    onSave(typed ? typed : choice);
  }
</script>

<div class="backdrop" role="presentation" onclick={onClose} onkeydown={(e) => e.key === "Escape" && onClose()}>
  <div
    class="modal card-glass"
    role="dialog"
    aria-modal="true"
    aria-label={`Move ${playlistName} to a folder`}
    tabindex="-1"
    onclick={(e) => e.stopPropagation()}
    onkeydown={(e) => e.key === "Escape" && onClose()}
  >
  <form class="form" onsubmit={submit}>
    <div class="head">
      <h3>Move “{playlistName}” to a folder</h3>
      <button type="button" class="btn-icon" aria-label="Close" onclick={onClose}><Icon name="x" size={16} /></button>
    </div>

    <div class="choices" role="radiogroup" aria-label="Folder">
      <label class="choice">
        <input type="radio" name="folder" checked={choice === null} onchange={() => (choice = null)} />
        <span>No folder</span>
      </label>
      {#each folders as folder (folder)}
        <label class="choice">
          <input type="radio" name="folder" checked={choice === folder} onchange={() => (choice = folder)} />
          <Icon name="folder" size={14} />
          <span>{folder}</span>
        </label>
      {/each}
    </div>

    <label class="new">
      <span>Or a new folder</span>
      <input type="text" maxlength="60" placeholder="Folder name" bind:value={newName} />
    </label>

    <div class="actions">
      <button type="button" class="btn-ghost" onclick={onClose}>Cancel</button>
      <button type="submit" class="btn-primary">Move</button>
    </div>
  </form>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 80;
    display: grid;
    place-items: center;
    background: rgb(0 0 0 / 0.45);
  }

  .modal {
    width: min(420px, calc(100vw - 32px));
    padding: 18px 20px;
  }

  .form {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  h3 {
    margin: 0;
    font-size: 16px;
    overflow-wrap: anywhere;
  }

  .choices {
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-height: 240px;
    overflow-y: auto;
  }

  .choice {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 8px;
    font-size: 13px;
    cursor: pointer;
  }

  .choice:hover {
    background: var(--p-fill);
  }

  .choice input {
    accent-color: var(--p-accent);
  }

  .new {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 12px;
    color: var(--p-text-muted);
  }

  .new input {
    height: 36px;
    padding: 0 14px;
    border-radius: 999px;
    border: 1px solid var(--p-border);
    background: var(--p-surface-solid);
    font-size: 13px;
    outline: none;
  }

  .new input:focus {
    border-color: var(--p-accent);
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
</style>
