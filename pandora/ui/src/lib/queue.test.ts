import { describe, expect, it } from "vitest";
import { track, tracks } from "../test/tracks";
import {
  appendNew,
  insertAfterCurrent,
  keepOnlyCurrent,
  listKey,
  nextRepeatMode,
  nextShuffleMode,
  PlayedStack,
  queueWith,
  removeAt,
  ShuffleOrder,
  upNext,
  type UpNextInput,
} from "./queue";

const ids = (list: { id: string }[]) => list.map((t) => t.id);
const none = new Set<string>();

/** A seeded generator, so shuffles are repeatable. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1_103_515_245 + 12_345) % 2_147_483_648;
    return s / 2_147_483_648;
  };
}

describe("queue edits", () => {
  it("plays a song from its queue, or puts it in front", () => {
    const q = tracks(3);
    expect(queueWith(q[1], q)).toEqual({ queue: q, index: 1 });
    const extra = track("x");
    const out = queueWith(extra, q);
    expect(out.index).toBe(0);
    expect(ids(out.queue)).toEqual(["x", "t0", "t1", "t2"]);
  });

  it("appends only songs the queue lacks, once each", () => {
    const q = tracks(2);
    expect(ids(appendNew(q, [track("t1"), track("n"), track("n")]))).toEqual(["t0", "t1", "n"]);
    expect(appendNew(q, [track("t0")])).toBe(q);
  });

  it("removes a song and keeps the current index on the same song", () => {
    const q = tracks(4);
    expect(removeAt(q, 2, 2)).toBeNull();
    expect(removeAt(q, 2, 9)).toBeNull();
    const out = removeAt(q, 2, 0);
    expect(out && ids(out.queue)).toEqual(["t1", "t2", "t3"]);
    expect(out?.currentIndex).toBe(1);
    expect(removeAt(q, 2, 3)?.currentIndex).toBe(2);
  });

  it("moves or adds a song right after the current one", () => {
    const q = tracks(4);
    expect(ids(insertAfterCurrent(q, 1, track("r")))).toEqual(["t0", "t1", "r", "t2", "t3"]);
    expect(ids(insertAfterCurrent(q, 1, q[3]))).toEqual(["t0", "t1", "t3", "t2"]);
    expect(ids(insertAfterCurrent([], -1, track("r")))).toEqual(["r"]);
  });

  it("keys a list by its songs, ignoring order and excluded songs", () => {
    const q = tracks(3);
    expect(listKey([q[2], q[0], q[1]], none)).toBe(listKey(q, none));
    expect(listKey([...q, track("m")], new Set(["m"]))).toBe(listKey(q, none));
  });

  it("cycles the modes", () => {
    expect([nextShuffleMode("off"), nextShuffleMode("on"), nextShuffleMode("magic")]).toEqual(["on", "magic", "off"]);
    expect([nextRepeatMode("off"), nextRepeatMode("all"), nextRepeatMode("one")]).toEqual(["all", "one", "off"]);
  });
});

/** Plays through `order` the way the engine does: sync, play the first upcoming song, repeat. */
function playThrough(order: ShuffleOrder, queue = tracks(6), startAt = 0, repeat: "off" | "all" = "off", steps = 20) {
  const played = [queue[startAt].id];
  order.markPlayed(queue[startAt].id);
  let current: string | null = queue[startAt].id;
  for (let i = 0; i < steps; i++) {
    order.sync(queue, current, none, repeat);
    const next: string | undefined = order.upcoming[0];
    if (!next) break;
    order.markPlayed(next);
    played.push(next);
    current = next;
  }
  return played;
}

describe("ShuffleOrder", () => {
  it("plays every song once per pass, then stops without repeat", () => {
    const played = playThrough(new ShuffleOrder(seeded(1)));
    expect(played).toHaveLength(6);
    expect(new Set(played).size).toBe(6);
  });

  it("shows ahead of time exactly the order that plays", () => {
    const queue = tracks(8);
    const order = new ShuffleOrder(seeded(7));
    order.markPlayed("t0");
    order.sync(queue, "t0", none, "off");
    const shown = [...order.upcoming];
    expect(shown).not.toContain("t0");
    expect(playThrough(new ShuffleOrder(seeded(7)), queue).slice(1)).toEqual(shown);
  });

  it("keeps the order when nothing changes", () => {
    const queue = tracks(6);
    const order = new ShuffleOrder(seeded(3));
    order.sync(queue, "t0", none, "off");
    const before = [...order.upcoming];
    order.sync(queue, "t0", none, "off");
    expect(order.upcoming).toEqual(before);
  });

  it("slots new songs into what is left and drops removed ones", () => {
    const queue = tracks(5);
    const order = new ShuffleOrder(seeded(5));
    order.sync(queue, "t0", none, "off");
    const kept = order.upcoming.filter((id) => id !== "t3");
    const next = [...queue.filter((t) => t.id !== "t3"), track("new")];
    order.sync(next, "t0", none, "off");
    expect(order.upcoming).toContain("new");
    expect(order.upcoming).not.toContain("t3");
    expect(order.upcoming.filter((id) => id !== "new")).toEqual(kept);
  });

  it("leaves out songs Magic shuffle added", () => {
    const order = new ShuffleOrder(seeded(2));
    order.sync([...tracks(3), track("magic")], "t0", new Set(["magic"]), "off");
    expect(order.upcoming).not.toContain("magic");
  });

  it("starts the next pass straight away on repeat all, without the song playing now", () => {
    const played = playThrough(new ShuffleOrder(seeded(4)), tracks(4), 0, "all", 9);
    expect(new Set(played.slice(0, 4)).size).toBe(4);
    expect(new Set(played.slice(4, 7)).size).toBe(3);
    expect(played.slice(4, 7)).not.toContain(played[3]);
  });

  it("reshuffles what is left without replaying songs", () => {
    const queue = tracks(6);
    const order = new ShuffleOrder(seeded(9));
    order.markPlayed("t0");
    order.markPlayed("t1");
    order.sync(queue, "t1", none, "off");
    order.reshuffle();
    order.sync(queue, "t1", none, "off");
    expect([...order.upcoming].sort()).toEqual(["t2", "t3", "t4", "t5"]);
  });
});

describe("upNext", () => {
  const base = (over: Partial<UpNextInput>): UpNextInput => ({
    queue: tracks(4),
    currentIndex: 1,
    shuffle: "off",
    repeat: "off",
    shuffled: [],
    magicNext: null,
    ...over,
  });

  it("lists the songs after the current one in list order", () => {
    expect(upNext(base({})).map((i) => i.index)).toEqual([2, 3]);
  });

  it("wraps around on repeat all", () => {
    expect(upNext(base({ repeat: "all" })).map((i) => i.index)).toEqual([2, 3, 0]);
  });

  it("follows the shuffle order, skipping ids no longer queued", () => {
    const items = upNext(base({ shuffle: "on", shuffled: ["t3", "gone", "t0"] }));
    expect(items.map((i) => [i.track.id, i.index])).toEqual([
      ["t3", 3],
      ["t0", 0],
    ]);
  });

  it("shows Magic shuffle's coming pick where it will play", () => {
    const magicNext = { track: track("rec"), after: 1 };
    const items = upNext(base({ shuffle: "magic", shuffled: ["t3", "t0"], magicNext }));
    expect(items.map((i) => [i.track.id, i.index])).toEqual([
      ["t3", 3],
      ["rec", null],
      ["t0", 0],
    ]);
    expect(upNext(base({ shuffle: "on", shuffled: ["t3"], magicNext })).map((i) => i.track.id)).toEqual(["t3"]);
  });
});

describe("PlayedStack", () => {
  it("steps back through what played and skips repeats of the same song", () => {
    const s = new PlayedStack();
    for (const id of ["a", "c", "c", "b"]) s.push(id);
    expect(s.back()).toBe("c");
    expect(s.back()).toBe("a");
    expect(s.back()).toBeNull();
  });

  it("keeps only the newest entries and clears", () => {
    const s = new PlayedStack(3);
    for (const id of ["a", "b", "c", "d"]) s.push(id);
    expect(s.back()).toBe("c");
    expect(s.back()).toBe("b");
    expect(s.back()).toBeNull();
    s.push("x");
    s.reset();
    expect(s.back()).toBeNull();
  });
});

describe("keepOnlyCurrent", () => {
  it("retains only the playing song and resets index to zero", () => {
    const q = [track("a"), track("b"), track("c")];
    expect(keepOnlyCurrent(q, 1)).toEqual({ queue: [track("b")], currentIndex: 0 });
    expect(keepOnlyCurrent(q, -1)).toEqual({ queue: [], currentIndex: -1 });
  });
});
