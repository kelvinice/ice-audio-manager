import { describe, expect, it } from "vitest";
import { clampOffset, formatOffset, LYRICS_OFFSET_MAX_MS, lyricTime, nudgeOffset, seekForLine } from "./lyricOffset";

describe("lyrics offset", () => {
  it("clamps and rounds like Rust", () => {
    expect(clampOffset(520)).toBe(500);
    expect(clampOffset(-99_000)).toBe(-LYRICS_OFFSET_MAX_MS);
    expect(clampOffset(Number.NaN)).toBe(0);
    expect(Object.is(clampOffset(-10), 0)).toBe(true);
  });

  it("nudges by a quarter second and stops at the limit", () => {
    expect(nudgeOffset(0, 1)).toBe(250);
    expect(nudgeOffset(250, -1)).toBe(0);
    expect(nudgeOffset(LYRICS_OFFSET_MAX_MS, 1)).toBe(LYRICS_OFFSET_MAX_MS);
  });

  it("shifts lookups and undoes the shift when seeking from a line", () => {
    expect(lyricTime(10_000, 500)).toBe(10_500);
    expect(seekForLine(10_500, 500)).toBe(10_000);
    expect(seekForLine(200, 500)).toBe(0);
  });

  it("reads naturally", () => {
    expect(formatOffset(0)).toBe("In sync");
    expect(formatOffset(250)).toBe("+0.25 s");
    expect(formatOffset(-1500)).toBe("−1.5 s");
    expect(formatOffset(2000)).toBe("+2 s");
  });
});
