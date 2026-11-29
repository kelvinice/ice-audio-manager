import { describe, expect, it } from "vitest";
import { joinsWithoutSpaces, quickenWords, timedWords, type TimedWord } from "./lyricWords";
import type { PandoraLyricLine } from "./types";

function line(text: string, timeMs: number, endMs: number | null, words: PandoraLyricLine["words"] = []): PandoraLyricLine {
  return { timeMs, endMs, text, subtitle: null, romaji: null, words };
}

describe("timedWords", () => {
  it("keeps provider word timings", () => {
    const words = [{ text: "hi", startMs: 10, endMs: 20 }];
    expect(timedWords(line("hi", 0, 100, words), null)).toEqual(words);
  });

  it("shares the line's time out by word length", () => {
    const out = timedWords(line("a bbb", 1_000, 2_000), null);
    expect(out.map((w) => w.text)).toEqual(["a", "bbb"]);
    expect(out[0]).toMatchObject({ startMs: 1_000, endMs: 1_250 });
    expect(out[1]).toMatchObject({ startMs: 1_250, endMs: 2_000 });
  });

  it("bounds a line without an end by the next line, then by a fallback", () => {
    expect(timedWords(line("one two", 0, null), 1_000).at(-1)?.endMs).toBe(1_000);
    expect(timedWords(line("one two", 0, null), null).at(-1)?.endMs).toBe(4_000);
  });

  it("gives very short lines at least 300 ms", () => {
    expect(timedWords(line("x", 500, 510), null)[0].endMs).toBe(800);
  });

  it("times lines without spaces per character", () => {
    expect(timedWords(line("こんにちは", 0, 1_000), null)).toHaveLength(5);
  });

  it("returns nothing for blank lines", () => {
    expect(timedWords(line("   ", 0, 1_000), null)).toEqual([]);
  });
});

describe("quickenWords", () => {
  const words: TimedWord[] = [
    { text: "a", startMs: 1_000, endMs: 1_500 },
    { text: "b", startMs: 1_500, endMs: 2_000 },
    { text: "c", startMs: 3_000, endMs: 3_500 },
  ];

  it("moves starts toward the line start by `pace`", () => {
    const out = quickenWords(words, 1_000, 0.5, 10_000);
    expect(out.map((w) => w.startMs)).toEqual([1_000, 1_250, 2_000]);
  });

  it("caps each word's wait at `maxStepMs` per word", () => {
    const out = quickenWords(words, 1_000, 1, 100);
    expect(out.map((w) => w.startMs)).toEqual([1_000, 1_100, 1_200]);
  });

  it("keeps end times", () => {
    expect(quickenWords(words, 1_000, 0.5, 100).map((w) => w.endMs)).toEqual([1_500, 2_000, 3_500]);
  });
});

describe("joinsWithoutSpaces", () => {
  it("is true for CJK text without spaces only", () => {
    expect(joinsWithoutSpaces("こんにちは")).toBe(true);
    expect(joinsWithoutSpaces("hello")).toBe(false);
    expect(joinsWithoutSpaces("こん にちは")).toBe(false);
  });
});
