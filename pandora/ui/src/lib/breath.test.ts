import { describe, expect, it } from "vitest";
import { BassBreath } from "./breath";

const DT = 1 / 30;

function settled(level = -30): BassBreath {
  const b = new BassBreath();
  for (let i = 0; i < 30; i++) b.update(level, DT);
  return b;
}

describe("BassBreath", () => {
  it("rests on a steady level", () => {
    const b = new BassBreath();
    for (let i = 0; i < 60; i++) expect(b.update(-30, DT)).toBe(0);
  });

  it("swells at once on a kick above the average, then exhales", () => {
    const b = settled();
    const kick = b.update(-18, DT);
    expect(kick).toBeGreaterThan(0.5);
    let last = kick;
    for (let i = 0; i < 10; i++) {
      const next = b.update(-30, DT);
      expect(next).toBeLessThanOrEqual(last);
      last = next;
    }
    expect(last).toBeLessThan(kick);
  });

  it("ignores rises too small to count as a kick", () => {
    expect(settled().update(-27, DT)).toBe(0);
  });

  it("reports in 0.02 steps and treats silence (-Infinity) as no kick", () => {
    const b = settled();
    const v = b.update(-20, DT);
    expect(Math.abs(v / 0.02 - Math.round(v / 0.02))).toBeLessThan(1e-9);
    expect(b.update(Number.NEGATIVE_INFINITY, DT)).toBeLessThanOrEqual(v);
  });

  it("reset goes back to rest and forgets the average", () => {
    const b = settled();
    b.update(-15, DT);
    b.reset();
    expect(b.update(-15, DT)).toBe(0);
  });
});
