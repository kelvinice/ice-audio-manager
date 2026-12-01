import type { Track } from "./types";

/**
 * The play queue's pure logic: queue edits, the shuffle order and the "Next up" list. `lib/audio.ts` owns the state
 * and calls these; nothing here touches audio or the store, so it is unit-tested on its own (`queue.test.ts`).
 */

export type ShuffleMode = "off" | "on" | "magic";
export type RepeatMode = "off" | "all" | "one";

/** Shuffle button labels: the current mode and what a click does. */
export const SHUFFLE_TITLES: Record<ShuffleMode, string> = {
  off: "Shuffle: off (click for shuffle)",
  on: "Shuffle: on (click for Magic shuffle)",
  magic: "Magic shuffle: recommended songs play in between (click to turn off)",
};

export function nextShuffleMode(mode: ShuffleMode): ShuffleMode {
  return mode === "off" ? "on" : mode === "on" ? "magic" : "off";
}

export function nextRepeatMode(mode: RepeatMode): RepeatMode {
  return mode === "off" ? "all" : mode === "all" ? "one" : "off";
}

/** The queue to play `track` in: `queue` as given, or with `track` put in front when it isn't there. */
export function queueWith(track: Track, queue: Track[]): { queue: Track[]; index: number } {
  const index = queue.findIndex((t) => t.id === track.id);
  return index === -1 ? { queue: [track, ...queue], index: 0 } : { queue: [...queue], index };
}

/** `queue` plus the songs of `tracks` it doesn't hold yet. */
export function appendNew(queue: Track[], tracks: Track[]): Track[] {
  const have = new Set(queue.map((t) => t.id));
  const additions = tracks.filter((t) => !have.has(t.id) && have.add(t.id));
  return additions.length > 0 ? [...queue, ...additions] : queue;
}

/** `queue` without the song at `index` (never the current one), or null when nothing changes. */
export function removeAt(
  queue: Track[],
  currentIndex: number,
  index: number,
): { queue: Track[]; currentIndex: number } | null {
  if (index < 0 || index >= queue.length || index === currentIndex) return null;
  return {
    queue: queue.filter((_, i) => i !== index),
    currentIndex: index < currentIndex ? currentIndex - 1 : currentIndex,
  };
}

/** Keeps only the song at `currentIndex` (or empties when none is playing), dropping everything queued around it. */
export function keepOnlyCurrent(queue: Track[], currentIndex: number): { queue: Track[]; currentIndex: number } {
  const current = currentIndex >= 0 ? queue[currentIndex] : undefined;
  return current ? { queue: [current], currentIndex: 0 } : { queue: [], currentIndex: -1 };
}

/** `queue` with `track` moved (or added) right after the song at `currentIndex`. */
export function insertAfterCurrent(queue: Track[], currentIndex: number, track: Track): Track[] {
  const current = queue[currentIndex];
  const out = queue.filter((t) => t.id !== track.id);
  out.splice(current ? out.indexOf(current) + 1 : 0, 0, track);
  return out;
}

/**
 * "Play next" (plan F10): where `track` goes so it plays after the current song and after songs already marked to
 * play next (`priority`), in the order they were picked. Returns the new queue; the song moves if it was queued.
 */
export function queuePlayNext(
  queue: Track[],
  currentIndex: number,
  track: Track,
  priority: readonly string[],
): Track[] {
  const out = queue.filter((t) => t.id !== track.id);
  const current = queue[currentIndex];
  let pos = current ? out.indexOf(current) + 1 : 0;
  const pending = new Set(priority);
  while (pos < out.length && pending.has(out[pos].id)) pos += 1;
  out.splice(pos, 0, track);
  return out;
}

/** The first "play next" song still in the queue (and not the current one), if any. */
export function nextPriority(queue: Track[], currentId: string | null, priority: readonly string[]): Track | null {
  for (const id of priority) {
    if (id === currentId) continue;
    const t = queue.find((q) => q.id === id);
    if (t) return t;
  }
  return null;
}

/** Identifies a list by its songs (order ignored), so a reordered or re-opened list is not a new one. */
export function listKey(queue: Track[], excluded: ReadonlySet<string>): string {
  return queue
    .filter((t) => !excluded.has(t.id))
    .map((t) => t.id)
    .sort()
    .join("|");
}

/**
 * Shuffle plays every song of the list once per pass, in an order picked ahead of time so "Next up" shows what will
 * really play. Songs that join the queue mid-pass (Add to queue, autoplay radio) land at a random spot in what is
 * left; removed ones drop out. With repeat all, the next pass is shuffled as soon as this one runs out.
 */
export class ShuffleOrder {
  private order: string[] = [];
  private played = new Set<string>();

  constructor(private readonly random: () => number = Math.random) {}

  /** A new list: nothing played yet. */
  reset(): void {
    this.order = [];
    this.played.clear();
  }

  /** Shuffle switched on again: same played songs, a fresh order for the rest. */
  reshuffle(): void {
    this.order = [];
  }

  markPlayed(id: string): void {
    this.played.add(id);
    this.order = this.order.filter((o) => o !== id);
  }

  /** What is left of this pass, in play order (`sync` first); playing a song (`markPlayed`) takes it off. */
  get upcoming(): readonly string[] {
    return this.order;
  }

  /**
   * Brings the order in line with the queue: drops songs that are gone, played or `excluded` (Magic shuffle's own),
   * slots in new ones, and on repeat all starts the next pass once this one is empty.
   */
  sync(queue: Track[], currentId: string | null, excluded: ReadonlySet<string>, repeat: RepeatMode): void {
    const open = (id: string) => id !== currentId && !excluded.has(id);
    const listIds = queue.map((t) => t.id).filter(open);
    const inList = new Set(listIds);
    this.order = this.order.filter((id) => inList.has(id) && !this.played.has(id));
    const placed = new Set(this.order);
    let fresh = listIds.filter((id) => !placed.has(id) && !this.played.has(id));
    if (this.order.length === 0 && fresh.length === 0 && repeat === "all") {
      this.played.clear();
      if (currentId) this.played.add(currentId);
      fresh = listIds;
    }
    for (const id of fresh) {
      this.order.splice(Math.floor(this.random() * (this.order.length + 1)), 0, id);
    }
  }
}

/**
 * The songs actually played, newest last, so Previous with shuffle on goes back to the song before (list order would
 * jump to a random neighbour). Capped; cleared when a new list starts.
 */
export class PlayedStack {
  private ids: string[] = [];

  constructor(private readonly limit = 200) {}

  push(id: string): void {
    if (this.ids.at(-1) === id) return;
    this.ids.push(id);
    if (this.ids.length > this.limit) this.ids.shift();
  }

  /** Steps back: drops the current song and returns the one before it (null when there is none). */
  back(): string | null {
    if (this.ids.length < 2) return null;
    this.ids.pop();
    return this.ids.at(-1) ?? null;
  }

  reset(): void {
    this.ids = [];
  }
}

/** One "Next up" row: a queue song (`index` into the queue) or Magic shuffle's coming pick (not in the queue yet). */
export interface UpNextItem {
  track: Track;
  index: number | null;
}

export interface UpNextInput {
  queue: Track[];
  currentIndex: number;
  shuffle: ShuffleMode;
  repeat: RepeatMode;
  /** The shuffle order's upcoming ids (used when shuffle is on). */
  shuffled: readonly string[];
  /** Magic shuffle's next recommendation and how many list songs play before it. */
  magicNext: { track: Track; after: number } | null;
  /** "Play next" songs, in order; they come before everything else. */
  priority?: readonly string[];
}

/** The songs that will play after the current one, in order. */
export function upNext(input: UpNextInput): UpNextItem[] {
  const { queue, currentIndex } = input;
  const current = queue[currentIndex]?.id ?? null;
  const pending = (input.priority ?? []).filter((id) => id !== current);
  if (pending.length === 0) return upNextInOrder(input);
  const indexById = new Map(queue.map((t, i) => [t.id, i]));
  const first: UpNextItem[] = [];
  for (const id of pending) {
    const index = indexById.get(id);
    if (index !== undefined) first.push({ track: queue[index], index });
  }
  const taken = new Set(first.map((i) => i.track.id));
  return [...first, ...upNextInOrder(input).filter((i) => !taken.has(i.track.id))];
}

function upNextInOrder({ queue, currentIndex, shuffle, repeat, shuffled, magicNext }: UpNextInput): UpNextItem[] {
  if (shuffle === "off") {
    const after = queue.map((track, index) => ({ track, index })).filter(({ index }) => index > currentIndex);
    if (repeat !== "all") return after;
    return [...after, ...queue.slice(0, Math.max(0, currentIndex)).map((track, index) => ({ track, index }))];
  }
  const indexById = new Map(queue.map((t, i) => [t.id, i]));
  const items: UpNextItem[] = [];
  for (const id of shuffled) {
    const index = indexById.get(id);
    if (index !== undefined) items.push({ track: queue[index], index });
  }
  if (shuffle === "magic" && magicNext && magicNext.after <= items.length) {
    items.splice(magicNext.after, 0, { track: magicNext.track, index: null });
  }
  return items;
}
