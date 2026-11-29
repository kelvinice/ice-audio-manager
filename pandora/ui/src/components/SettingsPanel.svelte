<script lang="ts">
  import type { Snippet } from "svelte";

  /** One Settings card: a heading (with optional extras on the right, e.g. status badges) over its rows. */
  interface Props {
    title: string;
    aside?: Snippet;
    children: Snippet;
  }

  let { title, aside, children }: Props = $props();
</script>

<section class="panel card-glass">
  <div class="panel-head">
    <h2>{title}</h2>
    {#if aside}{@render aside()}{/if}
  </div>
  {@render children()}
</section>

<style>
  .panel {
    padding: 18px 20px;
    display: flex;
    flex-direction: column;
  }

  .panel-head {
    margin-bottom: 12px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .panel-head h2 {
    margin: 0;
    font-size: 16px;
  }
</style>
