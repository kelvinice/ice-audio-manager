import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FADE_IN_S, Fader } from "./fader";

/** Records scheduled automation; the last event is where the gain ends up. */
class FakeParam {
  value = 1;
  readonly events: { kind: string; value: number; time: number }[] = [];
  cancelScheduledValues(): void {
    this.events.length = 0;
  }
  setValueAtTime(value: number, time: number): void {
    this.events.push({ kind: "set", value, time });
  }
  linearRampToValueAtTime(value: number, time: number): void {
    this.events.push({ kind: "ramp", value, time });
  }
  get target(): number | undefined {
    return this.events.at(-1)?.value;
  }
}

class FakeGain {
  readonly gain = new FakeParam();
  connect(): void {}
}

function makeFader(now = 10) {
  const ctx = { currentTime: now, createGain: () => new FakeGain() };
  const fader = new Fader(ctx as unknown as AudioContext);
  return {
    fader,
    input: fader.input.gain as unknown as FakeParam,
    output: fader.output.gain as unknown as FakeParam,
  };
}

describe("Fader", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("fades in from silence over FADE_IN_S", () => {
    const { fader, input } = makeFader();
    fader.fadeIn();
    expect(input.events).toEqual([
      { kind: "set", value: 0, time: 10 },
      { kind: "ramp", value: 1, time: 10 + FADE_IN_S },
    ]);
  });

  it("tracks the end-of-song fade-out and restore", () => {
    const { fader, input } = makeFader();
    fader.fadeOutBy(2);
    expect(fader.isFadingOut).toBe(true);
    expect(input.events.at(-1)).toEqual({ kind: "ramp", value: 0, time: 12 });
    fader.restore();
    expect(fader.isFadingOut).toBe(false);
    expect(input.target).toBe(1);
  });

  it("never schedules a zero-length fade-out", () => {
    const { fader, input } = makeFader();
    fader.fadeOutBy(0);
    expect(input.events.at(-1)?.time).toBeCloseTo(10.05);
  });

  it("dips to silence and resolves after the dip", async () => {
    const { fader, input } = makeFader();
    let done = false;
    void fader.dip().then(() => (done = true));
    expect(input.target).toBe(0);
    await vi.advanceTimersByTimeAsync(100);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(done).toBe(true);
  });

  it("clamps the sleep level on the output stage only", () => {
    const { fader, input, output } = makeFader();
    fader.setSleepLevel(2, 0);
    expect(output.target).toBe(1);
    fader.setSleepLevel(-1, 30);
    expect(output.events.at(-1)).toEqual({ kind: "ramp", value: 0, time: 40 });
    expect(input.events).toEqual([]);
  });
});
