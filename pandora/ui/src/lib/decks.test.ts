import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AudioGraph } from "./audioGraph";
import { Decks } from "./decks";

/** Just enough of an `<audio>` element: src, paused, playbackRate. */
class FakeAudio {
  crossOrigin = "";
  preload = "";
  volume = 1;
  playbackRate = 1;
  paused = true;
  currentSrc = "";
  set src(value: string) {
    this.currentSrc = value;
  }
  get src(): string {
    return this.currentSrc;
  }
  play(): void {
    this.paused = false;
  }
  pause(): void {
    this.paused = true;
  }
  removeAttribute(): void {
    this.currentSrc = "";
  }
  load(): void {}
}

function setup() {
  const fades: [number, number, number][] = [];
  const graph = { fadeDeck: (i: number, to: number, s: number) => fades.push([i, to, s]) } as unknown as AudioGraph;
  const decks = new Decks(() => {});
  decks.attach(graph);
  const [a, b] = decks.elements as unknown as FakeAudio[];
  return { decks, fades, a, b };
}

describe("Decks", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("Audio", FakeAudio);
    vi.stubGlobal("window", globalThis);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("reuses the active deck when there's no crossfade", () => {
    const { decks, fades, a } = setup();
    const el = decks.load("one", 0) as unknown as FakeAudio;
    expect(el).toBe(a);
    el.play();
    expect(decks.load("two", 0)).toBe(a as unknown as HTMLAudioElement);
    expect(fades.at(-1)).toEqual([0, 1, 0]);
  });

  it("crosses to the other deck while a song plays, then stops the old one", async () => {
    const { decks, fades, a, b } = setup();
    (decks.load("one", 3) as unknown as FakeAudio).play();
    const next = decks.load("two", 3);
    expect(next).toBe(b as unknown as HTMLAudioElement);
    expect(decks.isActive(next)).toBe(true);
    expect(fades.slice(-2)).toEqual([
      [0, 0, 3],
      [1, 1, 3],
    ]);
    expect(a.paused).toBe(false);
    await vi.advanceTimersByTimeAsync(3_200);
    expect(a.paused).toBe(true);
    expect(a.currentSrc).toBe("");
  });

  it("doesn't crossfade from a paused song", () => {
    const { decks, a } = setup();
    decks.load("one", 3);
    expect(decks.load("two", 3)).toBe(a as unknown as HTMLAudioElement);
  });

  it("a skip during a crossfade takes over the deck that was fading out", async () => {
    const { decks, a, b } = setup();
    (decks.load("one", 3) as unknown as FakeAudio).play();
    (decks.load("two", 3) as unknown as FakeAudio).play();
    const third = decks.load("three", 0.8) as unknown as FakeAudio;
    expect(third).toBe(a);
    third.play();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(a.paused).toBe(false);
    expect(a.currentSrc).toBe("three");
    expect(b.paused).toBe(true);
  });

  it("stopRetiring cuts the outgoing song at once", () => {
    const { decks, a } = setup();
    (decks.load("one", 3) as unknown as FakeAudio).play();
    decks.load("two", 3);
    decks.stopRetiring();
    expect(a.paused).toBe(true);
  });

  it("sets the speed on both decks", () => {
    const { decks, a, b } = setup();
    decks.setRate(1.25);
    expect([a.playbackRate, b.playbackRate]).toEqual([1.25, 1.25]);
  });
});
