import { describe, expect, it } from "vitest";
import { formatAddedDate, formatCount, formatListened } from "./format";

describe("formatListened", () => {
  it("reads as hours and minutes", () => {
    expect(formatListened(30_000)).toBe("< 1 min");
    expect(formatListened(43 * 60_000 + 59_000)).toBe("43 min");
    expect(formatListened(125 * 60_000)).toBe("2 hr 5 min");
  });
});

describe("formatAddedDate", () => {
  const now = Date.UTC(2026, 10, 29, 12);
  const ago = (ms: number) => formatAddedDate(now - ms, now);

  it("reads recent dates relative to now", () => {
    expect(ago(20_000)).toBe("Just now");
    expect(ago(-5_000)).toBe("Just now");
    expect(ago(5 * 60_000)).toBe("5 min ago");
    expect(ago(3 * 3_600_000)).toBe("3 hr ago");
    expect(ago(30 * 3_600_000)).toBe("Yesterday");
    expect(ago(4 * 86_400_000)).toBe("4 days ago");
    expect(ago(7 * 86_400_000)).toBe("1 week ago");
    expect(ago(20 * 86_400_000)).toBe("2 weeks ago");
  });

  it("shows the date from four weeks on", () => {
    expect(formatAddedDate(Date.UTC(2025, 2, 14, 12), now)).toContain("2025");
  });
});

describe("formatCount", () => {
  it("picks singular or plural", () => {
    expect(formatCount(1, "play")).toBe("1 play");
    expect(formatCount(3, "play")).toBe("3 plays");
  });
});
