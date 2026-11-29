<script lang="ts">
  import { toasts, type ToastKind } from "../lib/toasts.svelte";
  import Icon from "./Icon.svelte";

  /**
   * The toast stack (`lib/toasts.svelte.ts`): bottom centre, above the player bar, newest at the bottom. Each one has
   * an icon for its kind, the message, and a close button; pointing at it (or focusing it) holds it open.
   */
  const ICONS: Record<ToastKind, "check" | "info" | "alert"> = { success: "check", info: "info", error: "alert" };
</script>

<section class="stack" aria-label="Notifications" aria-live="polite">
  {#each toasts.items as toast (toast.id)}
    <div
      class="toast {toast.kind}"
      class:leaving={toast.leaving}
      role={toast.kind === "error" ? "alert" : "status"}
      onpointerenter={() => toasts.pause(toast.id)}
      onpointerleave={() => toasts.resume(toast.id)}
      onfocusin={() => toasts.pause(toast.id)}
      onfocusout={() => toasts.resume(toast.id)}
    >
      <span class="badge" aria-hidden="true"><Icon name={ICONS[toast.kind]} size={15} /></span>
      <span class="message">{toast.message}</span>
      <button class="close" aria-label="Dismiss" title="Dismiss" onclick={() => toasts.dismiss(toast.id)}>
        <Icon name="x" size={14} />
      </button>
    </div>
  {/each}
</section>

<style>
  .stack {
    position: fixed;
    left: 50%;
    bottom: 104px;
    z-index: 70;
    translate: -50% 0;
    width: max-content;
    max-width: min(440px, calc(100vw - 32px));
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    pointer-events: none;
  }

  .toast {
    --kind: var(--p-accent-bright);
    pointer-events: auto;
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    max-width: 100%;
    padding: 7px 6px 7px 8px;
    border-radius: 12px;
    border: 1px solid var(--p-border);
    background: var(--p-surface-elevated);
    color: var(--p-text);
    box-shadow:
      0 12px 32px rgb(0 0 0 / 0.32),
      0 2px 6px rgb(0 0 0 / 0.18);
    animation: toast-in 0.22s cubic-bezier(0.2, 0.9, 0.3, 1.15) both;
    transition:
      opacity 0.16s ease,
      translate 0.16s ease;
  }

  .toast.success {
    --kind: var(--p-success);
  }

  .toast.error {
    --kind: var(--p-danger);
    border-color: color-mix(in srgb, var(--p-danger) 45%, var(--p-border));
  }

  .toast.leaving {
    opacity: 0;
    translate: 0 6px;
  }

  .badge {
    width: 28px;
    height: 28px;
    flex-shrink: 0;
    display: grid;
    place-items: center;
    border-radius: 50%;
    color: var(--kind);
    background: color-mix(in srgb, var(--kind) 16%, transparent);
  }

  .message {
    flex: 1;
    min-width: 0;
    font-size: 13px;
    font-weight: 550;
    line-height: 1.35;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .close {
    width: 26px;
    height: 26px;
    flex-shrink: 0;
    display: grid;
    place-items: center;
    border-radius: 50%;
    color: var(--p-text-dim);
    transition:
      background 0.14s ease,
      color 0.14s ease;
  }

  .close:hover,
  .close:focus-visible {
    background: var(--p-fill);
    color: var(--p-text);
  }

  @keyframes toast-in {
    from {
      opacity: 0;
      translate: 0 10px;
      scale: 0.97;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .toast {
      animation: none;
      transition: none;
    }
  }
</style>
