import { describe, expect, it } from "vitest";
import { SpectrumShaper } from "./spectrum";

const DT = 1 / 30;
const COUNT = 24;

function run(shaper: SpectrumShaper, db: number[] | null, frames: number) {
  let out = shaper.step(db, COUNT, DT);
  for (let i = 1; i < frames; i++) out = shaper.step(db, COUNT, DT);
  return out;
}

describe("SpectrumShaper", () => {
  it("shows the low, uneven resting texture and settles while paused", () => {
    const out = run(new SpectrumShaper(), null, 5);
    expect(out.moving).toBe(false);
    expect(out.levels).toHaveLength(COUNT);
    for (const v of out.levels) {
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThan(0.1);
    }
    expect(new Set(out.levels).size).toBeGreaterThan(1);
  });

  it("keeps bars at rest below the gate", () => {
    const out = run(new SpectrumShaper(), new Array(COUNT).fill(-100), 30);
    expect(Math.max(...out.levels)).toBeLessThan(0.1);
  });

  it("raises bars for loud music and keeps every height within 0–1", () => {
    const out = run(new SpectrumShaper(), new Array(COUNT).fill(-30), 10);
    expect(Math.max(...out.levels)).toBeGreaterThan(0.3);
    for (const v of out.levels) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it("caps the lowest bar below full height (bass reach)", () => {
    const out = run(new SpectrumShaper(), new Array(COUNT).fill(0), 60);
    expect(out.levels[0]).toBeLessThanOrEqual(0.73);
  });

  it("survives non-finite input and a bar count change", () => {
    const shaper = new SpectrumShaper();
    const bad = shaper.step([Number.NaN, Number.NEGATIVE_INFINITY], 2, DT);
    expect(bad.levels.every(Number.isFinite)).toBe(true);
    expect(shaper.step(null, 8, DT).levels).toHaveLength(8);
  });
});
