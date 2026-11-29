import { beforeEach, describe, expect, it, vi } from "vitest";
import { track, tracks } from "../test/tracks";
import { MagicShuffle } from "./magicShuffle";

const ytmRecommend = vi.hoisted(() => vi.fn());
vi.mock("./ipc", () => ({ ytmRecommend }));

/** Lets a pending refill settle (a few microtask turns; no timers, so the tests stay fast). */
async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

async function turns(magic: MagicShuffle, count: number): Promise<(string | null)[]> {
  const out: (string | null)[] = [];
  for (let i = 0; i < count; i++) {
    out.push(magic.takeTurn()?.id ?? null);
    await flush();
  }
  return out;
}

describe("MagicShuffle", () => {
  beforeEach(() => {
    ytmRecommend.mockReset();
  });

  it("plays a recommendation after every 2 to 4 list songs", async () => {
    let n = 0;
    ytmRecommend.mockImplementation(async () => [track(`r${n++}`), track(`r${n++}`), track(`r${n++}`)]);
    const magic = new MagicShuffle();
    magic.reset(tracks(10));
    magic.prime();
    await flush();
    const played = await turns(magic, 60);
    const picks = played.flatMap((id, i) => (id ? [i] : []));
    expect(picks.length).toBeGreaterThan(10);
    for (let i = 1; i < picks.length; i++) {
      const listSongs = picks[i] - picks[i - 1] - 1;
      expect(listSongs).toBeGreaterThanOrEqual(1);
      expect(listSongs).toBeLessThanOrEqual(3);
    }
    for (const id of played) if (id) expect(magic.added.has(id)).toBe(true);
  });

  it("never repeats a suggestion and tells Rust what it already suggested", async () => {
    ytmRecommend.mockResolvedValueOnce([track("r1"), track("r2")]).mockResolvedValue([track("r1"), track("r3")]);
    const magic = new MagicShuffle();
    magic.reset(tracks(4));
    magic.prime();
    await flush();
    const played = (await turns(magic, 20)).filter((id) => id !== null);
    expect(played).toEqual(["r1", "r2", "r3"]);
    expect(ytmRecommend.mock.calls[1][1]).toBe(1);
    expect(ytmRecommend.mock.calls[1][2]).toEqual(["r1", "r2"]);
  });

  it("peeks the coming pick and when it plays, and tells when a batch arrives", async () => {
    ytmRecommend.mockResolvedValue([track("r1"), track("r2")]);
    const magic = new MagicShuffle();
    const onChange = vi.fn();
    magic.onChange = onChange;
    magic.reset(tracks(6));
    expect(magic.peek()).toBeNull();
    magic.prime();
    await flush();
    expect(onChange).toHaveBeenCalled();
    for (let i = 0; i < 8; i++) {
      const seen = magic.peek();
      expect(seen?.track.id).toBeDefined();
      const plays = magic.takeTurn();
      if (seen?.after === 0) {
        expect(plays?.id).toBe(seen.track.id);
        break;
      }
      expect(plays).toBeNull();
      expect(magic.peek()?.after).toBe((seen?.after ?? 0) - 1);
      await flush();
    }
  });

  it("does nothing for lists without YouTube Music songs", async () => {
    const magic = new MagicShuffle();
    magic.reset([track("a", { source: "local" })]);
    magic.prime();
    expect((await turns(magic, 10)).every((id) => id === null)).toBe(true);
    expect(ytmRecommend).not.toHaveBeenCalled();
  });

  it("drops a batch that arrives after the list changed", async () => {
    let resolve: (value: unknown) => void = () => {};
    ytmRecommend.mockImplementationOnce(() => new Promise((r) => (resolve = r))).mockResolvedValue([]);
    const magic = new MagicShuffle();
    magic.reset(tracks(3));
    magic.prime();
    magic.reset(tracks(3));
    resolve([track("stale")]);
    await flush();
    expect(await turns(magic, 10)).not.toContain("stale");
  });

  it("keeps shuffling the list when the fetch fails", async () => {
    ytmRecommend.mockRejectedValue(new Error("offline"));
    const magic = new MagicShuffle();
    magic.reset(tracks(3));
    magic.prime();
    await flush();
    expect((await turns(magic, 10)).every((id) => id === null)).toBe(true);
  });
});
