import { describe, expect, it } from "vitest";
import { formatCount, formatListened } from "./format";

describe("formatListened", () => {
  it("reads as hours and minutes", () => {
    expect(formatListened(30_000)).toBe("under a minute");
    expect(formatListened(43 * 60_000 + 59_000)).toBe("43 min");
    expect(formatListened(125 * 60_000)).toBe("2 hr 5 min");
  });
});

describe("formatCount", () => {
  it("picks singular or plural", () => {
    expect(formatCount(1, "play")).toBe("1 play");
    expect(formatCount(3, "play")).toBe("3 plays");
  });
});
