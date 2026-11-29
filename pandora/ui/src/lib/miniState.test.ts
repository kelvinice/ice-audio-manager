import { describe, expect, it } from "vitest";
import { track } from "../test/tracks";
import { MINI_POSITION_EVERY_MS, progress, shouldSend, toMiniState, type MiniState } from "./miniState";

const playing = {
  currentTrack: track("a", { artworkUrl: "data:image/png;base64,AA" }),
  playing: true,
  currentTimeMs: 10_000,
  durationMs: 200_000,
};

describe("toMiniState", () => {
  it("carries the song, liked and theme", () => {
    const s = toMiniState(playing, new Set(["a"]), "ice", 4000);
    expect(s).toMatchObject({ hasTrack: true, title: "Song a", liked: true, theme: "ice", playing: true });
    expect(s.artworkUrl).toBe("data:image/png;base64,AA");
  });

  it("is empty without a song", () => {
    const s = toMiniState({ ...playing, currentTrack: null }, new Set(), "midnight", 4000);
    expect(s).toMatchObject({ hasTrack: false, title: "", liked: false, artworkUrl: null });
  });
});

describe("shouldSend", () => {
  const base: MiniState = toMiniState(playing, new Set(), "midnight", 0);

  it("sends the first state and any real change at once", () => {
    expect(shouldSend(null, base, 0, 0)).toBe(true);
    expect(shouldSend(base, { ...base, playing: false }, 1_000, 1_001)).toBe(true);
    expect(shouldSend(base, { ...base, title: "Other" }, 1_000, 1_001)).toBe(true);
  });

  it("sends clock-only changes at most twice a second, and nothing for no change", () => {
    const moved = { ...base, positionMs: base.positionMs + 250 };
    expect(shouldSend(base, moved, 1_000, 1_000 + MINI_POSITION_EVERY_MS - 1)).toBe(false);
    expect(shouldSend(base, moved, 1_000, 1_000 + MINI_POSITION_EVERY_MS)).toBe(true);
    expect(shouldSend(base, { ...base }, 0, 99_999)).toBe(false);
  });
});

describe("progress", () => {
  it("is a clamped fraction", () => {
    expect(progress({ positionMs: 50, durationMs: 200 })).toBe(0.25);
    expect(progress({ positionMs: 500, durationMs: 200 })).toBe(1);
    expect(progress({ positionMs: 5, durationMs: 0 })).toBe(0);
  });
});
