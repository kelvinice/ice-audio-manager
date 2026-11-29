import { describe, expect, it } from "vitest";
import { track, tracks } from "../test/tracks";
import { nextPriority, queuePlayNext, upNext, type UpNextInput } from "./queue";

const ids = (list: { id: string }[]) => list.map((t) => t.id);

describe("queuePlayNext", () => {
  it("puts the song right after the current one, behind earlier picks, moving it if queued", () => {
    const q = tracks(5);
    const once = queuePlayNext(q, 1, track("x"), []);
    expect(ids(once)).toEqual(["t0", "t1", "x", "t2", "t3", "t4"]);
    const twice = queuePlayNext(once, 1, track("y"), ["x"]);
    expect(ids(twice)).toEqual(["t0", "t1", "x", "y", "t2", "t3", "t4"]);
    expect(ids(queuePlayNext(q, 1, q[4], []))).toEqual(["t0", "t1", "t4", "t2", "t3"]);
    expect(ids(queuePlayNext([], -1, track("x"), []))).toEqual(["x"]);
  });
});

describe("nextPriority", () => {
  it("is the first pick still queued, skipping the current song", () => {
    const q = tracks(3);
    expect(nextPriority(q, "t0", ["gone", "t0", "t2", "t1"])?.id).toBe("t2");
    expect(nextPriority(q, "t0", [])).toBeNull();
  });
});

describe("upNext with play next", () => {
  const base = (over: Partial<UpNextInput>): UpNextInput => ({
    queue: tracks(5),
    currentIndex: 0,
    shuffle: "on",
    repeat: "off",
    shuffled: ["t3", "t1", "t4", "t2"],
    magicNext: null,
    ...over,
  });

  it("lists play-next songs first, then the rest without repeats", () => {
    expect(upNext(base({ priority: ["t4", "t2"] })).map((i) => i.track.id)).toEqual(["t4", "t2", "t3", "t1"]);
  });

  it("is unchanged without picks", () => {
    expect(upNext(base({ priority: [] })).map((i) => i.track.id)).toEqual(["t3", "t1", "t4", "t2"]);
  });
});
