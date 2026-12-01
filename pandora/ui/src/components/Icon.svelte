<script lang="ts">
  export type IconName =
    | "home"
    | "search"
    | "radar"
    | "mic"
    | "library"
    | "snowflake"
    | "settings"
    | "list-music"
    | "play"
    | "pause"
    | "skip-back"
    | "skip-forward"
    | "shuffle"
    | "shuffle-magic"
    | "repeat"
    | "repeat-1"
    | "loader"
    | "heart"
    | "heart-filled"
    | "plus"
    | "list-plus"
    | "queue-plus"
    | "download"
    | "check"
    | "x"
    | "trash"
    | "edit"
    | "music"
    | "volume-2"
    | "volume-1"
    | "volume-x"
    | "headphones"
    | "speaker"
    | "sliders"
    | "lyrics"
    | "maximize"
    | "refresh"
    | "panel-top"
    | "power"
    | "folder"
    | "link"
    | "arrow-left"
    | "chevron-left"
    | "chevron-right"
    | "more"
    | "queue"
    | "collapse"
    | "expand"
    | "win-min"
    | "win-max"
    | "win-restore"
    | "sparkles"
    | "chart"
    | "playlist-add"
    | "play-next"
    | "grip"
    | "info"
    | "alert"
    | "sort"
    | "pip"
    | "keyboard"
    | "flask"
    | "ban"
    | "undo";

  interface Props {
    name: IconName;
    size?: number;
    strokeWidth?: number;
    spin?: boolean;
    class?: string;
  }

  let {
    name,
    size = 16,
    strokeWidth = 1.9,
    spin = false,
    class: className = "",
  }: Props = $props();
</script>

<svg
  xmlns="http://www.w3.org/2000/svg"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width={strokeWidth}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  class="p-icon {className}"
  class:spin
>
  {#if name === "home"}
    <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
    <path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  {:else if name === "search"}
    <circle cx="11" cy="11" r="8" />
    <path d="m21 21-4.3-4.3" />
  {:else if name === "radar"}
    <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
    <path d="M16.24 7.76a6 6 0 0 1 0 8.49" />
    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
    <path d="M7.76 16.24a6 6 0 0 1 0-8.49" />
    <path d="M4.93 19.07a10 10 0 0 1 0-14.14" />
  {:else if name === "mic"}
    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
    <line x1="12" x2="12" y1="19" y2="22" />
  {:else if name === "library"}
    <path d="m16 6 4 14" />
    <path d="M12 6v14" />
    <path d="M8 8v12" />
    <path d="M4 4v16" />
  {:else if name === "snowflake"}
    <line x1="2" x2="22" y1="12" y2="12" />
    <line x1="12" x2="12" y1="2" y2="22" />
    <path d="m20 16-4-4 4-4" />
    <path d="m4 8 4 4-4 4" />
    <path d="m16 4-4 4-4-4" />
    <path d="m8 20 4-4 4 4" />
  {:else if name === "settings"}
    <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
    <circle cx="12" cy="12" r="3" />
  {:else if name === "list-music"}
    <path d="M21 15V6" />
    <path d="M18.5 18a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />
    <path d="M12 12H3" />
    <path d="M16 6H3" />
    <path d="M12 18H3" />
  {:else if name === "play"}
    <polygon points="7 4 20 12 7 20 7 4" fill="currentColor" stroke="none" />
  {:else if name === "pause"}
    <rect x="6" y="4" width="4.5" height="16" rx="1.2" fill="currentColor" stroke="none" />
    <rect x="13.5" y="4" width="4.5" height="16" rx="1.2" fill="currentColor" stroke="none" />
  {:else if name === "skip-back"}
    <polygon points="19 20 9 12 19 4 19 20" fill="currentColor" />
    <line x1="5" x2="5" y1="19" y2="5" />
  {:else if name === "skip-forward"}
    <polygon points="5 4 15 12 5 20 5 4" fill="currentColor" />
    <line x1="19" x2="19" y1="5" y2="19" />
  {:else if name === "shuffle"}
    <path d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22" />
    <path d="m18 2 4 4-4 4" />
    <path d="M2 6h1.9c1.5 0 2.9.9 3.6 2.2" />
    <path d="M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8" />
    <path d="m18 14 4 4-4 4" />
  {:else if name === "shuffle-magic"}
    <!-- Magic shuffle: the shuffle arrows, a little smaller toward the bottom right, with a four-point star at top left. -->
    <g transform="translate(4 4.3) scale(0.82)">
      <path vector-effect="non-scaling-stroke" d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22" />
      <path vector-effect="non-scaling-stroke" d="m18 2 4 4-4 4" />
      <path vector-effect="non-scaling-stroke" d="M2 6h1.9c1.5 0 2.9.9 3.6 2.2" />
      <path vector-effect="non-scaling-stroke" d="M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8" />
      <path vector-effect="non-scaling-stroke" d="m18 14 4 4-4 4" />
    </g>
    <path d="M4.2 .4Q4.9 3.5 8 4.2 4.9 4.9 4.2 8 3.5 4.9 .4 4.2 3.5 3.5 4.2 .4Z" fill="currentColor" stroke="none" />
  {:else if name === "repeat"}
    <path d="m17 2 4 4-4 4" />
    <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
    <path d="m7 22-4-4 4-4" />
    <path d="M21 13v1a4 4 0 0 1-4 4H3" />
  {:else if name === "repeat-1"}
    <path d="m17 2 4 4-4 4" />
    <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
    <path d="m7 22-4-4 4-4" />
    <path d="M21 13v1a4 4 0 0 1-4 4H3" />
    <path d="M11 10h1v4" />
  {:else if name === "loader"}
    <path d="M21 12a9 9 0 1 1-6.219-8.56" />
  {:else if name === "heart"}
    <path d="M12 20.6c-.28 0-.55-.1-.76-.28C6.6 16.3 2.6 12.9 2.6 8.7 2.6 5.8 4.85 3.6 7.6 3.6c1.75 0 3.3.86 4.4 2.3 1.1-1.44 2.65-2.3 4.4-2.3 2.75 0 5 2.2 5 5.1 0 4.2-4 7.6-8.64 11.62-.21.18-.48.28-.76.28Z" />
  {:else if name === "heart-filled"}
    <path d="M12 20.6c-.28 0-.55-.1-.76-.28C6.6 16.3 2.6 12.9 2.6 8.7 2.6 5.8 4.85 3.6 7.6 3.6c1.75 0 3.3.86 4.4 2.3 1.1-1.44 2.65-2.3 4.4-2.3 2.75 0 5 2.2 5 5.1 0 4.2-4 7.6-8.64 11.62-.21.18-.48.28-.76.28Z" fill="currentColor" />
  {:else if name === "plus"}
    <path d="M5 12h14" />
    <path d="M12 5v14" />
  {:else if name === "list-plus"}
    <path d="M11 12H3" />
    <path d="M16 6H3" />
    <path d="M16 18H3" />
    <path d="M18 9v6" />
    <path d="M21 12h-6" />
  {:else if name === "queue-plus"}
    <path d="M12 15H3" />
    <path d="M12 9H3" />
    <path d="M17 3H3" />
    <path d="M18 11v6" />
    <path d="M21 14h-6" />
  {:else if name === "download"}
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" x2="12" y1="15" y2="3" />
  {:else if name === "check"}
    <polyline points="20 6 9 17 4 12" />
  {:else if name === "x"}
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  {:else if name === "trash"}
    <path d="M3 6h18" />
    <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
  {:else if name === "edit"}
    <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
  {:else if name === "music"}
    <path d="M9 18V5l12-2v13" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="18" cy="16" r="3" />
  {:else if name === "volume-2"}
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
  {:else if name === "volume-1"}
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
  {:else if name === "volume-x"}
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <line x1="22" x2="16" y1="9" y2="15" />
    <line x1="16" x2="22" y1="9" y2="15" />
  {:else if name === "headphones"}
    <path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3" />
  {:else if name === "speaker"}
    <rect width="16" height="20" x="4" y="2" rx="2" />
    <circle cx="12" cy="14" r="4" />
    <line x1="12" x2="12.01" y1="6" y2="6" />
  {:else if name === "sliders"}
    <line x1="4" x2="4" y1="21" y2="14" />
    <line x1="4" x2="4" y1="10" y2="3" />
    <line x1="12" x2="12" y1="21" y2="12" />
    <line x1="12" x2="12" y1="8" y2="3" />
    <line x1="20" x2="20" y1="21" y2="16" />
    <line x1="20" x2="20" y1="12" y2="3" />
    <line x1="2" x2="6" y1="14" y2="14" />
    <line x1="10" x2="14" y1="8" y2="8" />
    <line x1="18" x2="22" y1="16" y2="16" />
  {:else if name === "lyrics"}
    <path d="m12 8-9.04 9.06a2.82 2.82 0 1 0 3.98 3.98L16 12" />
    <circle cx="17" cy="7" r="5" />
  {:else if name === "maximize"}
    <polyline points="15 3 21 3 21 9" />
    <polyline points="9 21 3 21 3 15" />
    <line x1="21" x2="14" y1="3" y2="10" />
    <line x1="3" x2="10" y1="21" y2="14" />
  {:else if name === "refresh"}
    <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
    <path d="M3 3v5h5" />
    <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
    <path d="M16 16h5v5" />
  {:else if name === "panel-top"}
    <rect width="18" height="18" x="3" y="3" rx="2" />
    <path d="M3 9h18" />
  {:else if name === "power"}
    <path d="M12 2v10" />
    <path d="M18.4 6.6a9 9 0 1 1-12.77.04" />
  {:else if name === "folder"}
    <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
  {:else if name === "link"}
    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
  {:else if name === "arrow-left"}
    <path d="m12 19-7-7 7-7" />
    <path d="M19 12H5" />
  {:else if name === "chevron-left"}
    <path d="m15 18-6-6 6-6" />
  {:else if name === "chevron-right"}
    <path d="m9 18 6-6-6-6" />
  {:else if name === "win-min"}
    <path d="M5 12h14" />
  {:else if name === "win-max"}
    <rect x="5" y="5" width="14" height="14" rx="1.5" />
  {:else if name === "win-restore"}
    <rect x="5" y="8" width="11" height="11" rx="1.5" />
    <path d="M8 8V6.5A1.5 1.5 0 0 1 9.5 5h8A1.5 1.5 0 0 1 19 6.5v8a1.5 1.5 0 0 1-1.5 1.5H16" />
  {:else if name === "collapse"}
    <path d="M4 14h6v6" />
    <path d="M20 10h-6V4" />
    <path d="m14 10 7-7" />
    <path d="m3 21 7-7" />
  {:else if name === "expand"}
    <path d="M15 3h6v6" />
    <path d="M9 21H3v-6" />
    <path d="m21 3-7 7" />
    <path d="m3 21 7-7" />
  {:else if name === "queue"}
    <path d="M4 5h16" />
    <path d="M4 10h16" />
    <rect x="4" y="14.5" width="16" height="5.5" rx="1.5" />
  {:else if name === "more"}
    <circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
    <circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none" />
  {:else if name === "flask"}
    <path d="M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2" />
    <path d="M6.453 15h11.094" />
    <path d="M8.5 2h7" />
  {:else if name === "keyboard"}
    <rect x="2" y="6" width="20" height="12" rx="2" />
    <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" />
  {:else if name === "pip"}
    <rect x="2" y="4" width="20" height="16" rx="2" />
    <rect x="12" y="11" width="7" height="6" rx="1" />
  {:else if name === "sort"}
    <path d="M3 6h18" />
    <path d="M6 12h12" />
    <path d="M10 18h4" />
  {:else if name === "info"}
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5" />
    <path d="M12 7.5h.01" />
  {:else if name === "alert"}
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5v5" />
    <path d="M12 16h.01" />
  {:else if name === "playlist-add"}
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v8" />
    <path d="M8 12h8" />
  {:else if name === "play-next"}
    <polygon points="4 5 10 9 4 13 4 5" fill="currentColor" />
    <path d="M14 7h7" />
    <path d="M14 11h7" />
    <path d="M4 17h17" />
  {:else if name === "grip"}
    <circle cx="9" cy="6" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="15" cy="6" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="9" cy="12" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="15" cy="12" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="9" cy="18" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="15" cy="18" r="1.3" fill="currentColor" stroke="none" />
  {:else if name === "chart"}
    <path d="M4 20h16" />
    <path d="M7 16v-5" />
    <path d="M12 16V6" />
    <path d="M17 16v-8" />
  {:else if name === "sparkles"}
    <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" />
  {:else if name === "ban"}
    <circle cx="12" cy="12" r="9" />
    <path d="m5.7 5.7 12.6 12.6" />
  {:else if name === "undo"}
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  {/if}
</svg>

<style>
  .p-icon {
    display: inline-block;
    flex-shrink: 0;
    vertical-align: middle;
  }

  .p-icon.spin {
    animation: iconSpin 0.9s linear infinite;
  }

  @keyframes iconSpin {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }
</style>
