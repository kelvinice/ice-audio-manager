import { describe, expect, it } from "vitest";
import { fadeCurve, rampGain, SleepFader } from "./fader";

/** Records scheduled automation; the last event is where the gain ends up. */
class FakeParam {
  value: number;
  readonly events: { kind: string; value: number | number[]; time: number; duration?: number }[] = [];
  holdable: boolean;
  throwOnCurve = false;

  constructor(value = 1, holdable = true) {
    this.value = value;
    this.holdable = holdable;
  }
  cancelScheduledValues(): void {
    this.events.length = 0;
  }
  get cancelAndHoldAtTime(): ((t: number) => void) | undefined {
    return this.holdable ? () => this.events.splice(0) : undefined;
  }
  setValueAtTime(value: number, time: number): void {
    this.events.push({ kind: "set", value, time });
  }
  linearRampToValueAtTime(value: number, time: number): void {
    this.events.push({ kind: "ramp", value, time });
  }
  setValueCurveAtTime(curve: Float32Array, time: number, duration: number): void {
    if (this.throwOnCurve) throw new Error("overlap");
    this.events.push({ kind: "curve", value: [...curve], time, duration });
  }
}

const param = (p: FakeParam) => p as unknown as AudioParam;

describe("fadeCurve", () => {
  it("starts and ends exactly at the given values", () => {
    const up = fadeCurve(0.2, 1);
    expect(up[0]).toBeCloseTo(0.2);
    expect(up.at(-1)).toBeCloseTo(1);
    const down = fadeCurve(0.8, 0);
    expect(down[0]).toBeCloseTo(0.8);
    expect(down.at(-1)).toBeCloseTo(0);
  });

  it("keeps the power of a full crossfade constant", () => {
    const up = fadeCurve(0, 1);
    const down = fadeCurve(1, 0);
    for (let i = 0; i < up.length; i++) expect(up[i] ** 2 + down[i] ** 2).toBeCloseTo(1, 5);
  });

  it("moves steadily in one direction", () => {
    const up = fadeCurve(0, 1);
    for (let i = 1; i < up.length; i++) expect(up[i]).toBeGreaterThanOrEqual(up[i - 1]);
  });
});

describe("rampGain", () => {
  it("schedules a curve from the current value", () => {
    const p = new FakeParam(0.5);
    rampGain(param(p), 0, 4, 10);
    const ev = p.events.at(-1);
    expect(ev?.kind).toBe("curve");
    expect(ev?.duration).toBe(4);
    expect((ev?.value as number[])[0]).toBeCloseTo(0.5);
  });

  it("applies very short ramps at once", () => {
    const p = new FakeParam(1);
    rampGain(param(p), 0, 0, 10);
    expect(p.events).toEqual([{ kind: "set", value: 0, time: 10 }]);
  });

  it("falls back to a linear ramp when a curve can't be scheduled", () => {
    const p = new FakeParam(1, false);
    p.throwOnCurve = true;
    rampGain(param(p), 0, 2, 10);
    expect(p.events.at(-1)).toEqual({ kind: "ramp", value: 0, time: 12 });
  });
});

describe("SleepFader", () => {
  it("clamps the level and ramps over the given time", () => {
    const gain = new FakeParam(1);
    const ctx = { currentTime: 10, createGain: () => ({ gain }) };
    const sleep = new SleepFader(ctx as unknown as AudioContext);
    sleep.setLevel(2, 0);
    expect(gain.events.at(-1)).toEqual({ kind: "set", value: 1, time: 10 });
    sleep.setLevel(-1, 30);
    expect(gain.events.at(-1)).toEqual({ kind: "ramp", value: 0, time: 40 });
  });
});
