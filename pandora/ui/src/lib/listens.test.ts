import { describe, expect, it } from "vitest";
import { track } from "../test/tracks";
import { countsAsPlay, ListenTracker, PLAY_AFTER_MS } from "./listens";

function tracker() {
  const reports: { id: string; ms: number; counted: boolean }[] = [];
  const t = new ListenTracker((tr, ms, counted) => reports.push({ id: tr.id, ms, counted }));
  return { t, reports };
}

/** Plays from `from` to `to` ms in 250 ms steps, like `timeupdate`. */
function play(t: ListenTracker, from: number, to: number, durationMs = 180_000) {
  for (let pos = from; pos <= to; pos += 250) t.tick(pos, durationMs);
}

describe("countsAsPlay", () => {
  it("needs 30 s, or half of a shorter song", () => {
    expect(countsAsPlay(PLAY_AFTER_MS - 1, 180_000)).toBe(false);
    expect(countsAsPlay(PLAY_AFTER_MS, 180_000)).toBe(true);
    expect(countsAsPlay(10_000, 20_000)).toBe(true);
    expect(countsAsPlay(10_000, 0)).toBe(false);
  });
});

describe("ListenTracker", () => {
  it("counts a play once, the moment it qualifies", () => {
    const { t, reports } = tracker();
    t.start(track("a"));
    play(t, 0, 45_000);
    t.pause();
    expect(reports.filter((r) => r.counted)).toHaveLength(1);
    expect(reports.reduce((sum, r) => sum + r.ms, 0)).toBe(45_000);
  });

  it("doesn't count seeks as listening", () => {
    const { t, reports } = tracker();
    t.start(track("a"));
    play(t, 0, 10_000);
    t.seek();
    play(t, 150_000, 155_000);
    t.tick(170_000, 180_000);
    t.pause();
    expect(reports.reduce((sum, r) => sum + r.ms, 0)).toBe(15_000);
    expect(reports.some((r) => r.counted)).toBe(false);
  });

  it("keeps one playthrough across a pause, and a new start is a new play", () => {
    const { t, reports } = tracker();
    t.start(track("a"));
    play(t, 0, 20_000);
    t.pause();
    play(t, 20_000, 40_000);
    t.start(track("a"));
    play(t, 0, 31_000);
    t.flush();
    expect(reports.filter((r) => r.counted)).toHaveLength(2);
    expect(reports.reduce((sum, r) => sum + r.ms, 0)).toBe(71_000);
  });

  it("reports every minute of listening and nothing when nothing changed", () => {
    const { t, reports } = tracker();
    t.start(track("a"));
    play(t, 0, 130_000, 600_000);
    expect(reports.map((r) => r.counted)).toEqual([true, false]);
    const before = reports.length;
    t.flush();
    t.flush();
    expect(reports.length).toBe(before + 1);
    t.flush();
    expect(reports.length).toBe(before + 1);
  });

  it("reports the previous song when the next starts", () => {
    const { t, reports } = tracker();
    t.start(track("a"));
    play(t, 0, 5_000);
    t.start(track("b"));
    expect(reports).toEqual([{ id: "a", ms: 5_000, counted: false }]);
  });
});
