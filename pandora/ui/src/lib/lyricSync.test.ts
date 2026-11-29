import { describe, expect, it } from "vitest";
import { lyricsKey, plainLines, retime, syncSource, TapSession, withSync } from "./lyricSync";
import type { PandoraLyrics } from "./types";

function synced(times: number[]): PandoraLyrics {
  return {
    trackKey: "t",
    status: "synced",
    source: null,
    plainText: null,
    error: null,
    lines: times.map((timeMs, i) => ({
      timeMs,
      endMs: timeMs + 900,
      text: `line ${i}`,
      subtitle: null,
      romaji: null,
      words: [{ text: `line`, startMs: timeMs + 100, endMs: timeMs + 400 }],
    })),
  };
}

const plain = (text: string): PandoraLyrics => ({
  trackKey: "t",
  status: "plain",
  source: null,
  plainText: text,
  error: null,
  lines: [],
});

describe("lyricsKey", () => {
  it("changes with any line's text or the count", () => {
    expect(lyricsKey(["a", "b"])).toBe(lyricsKey(["a", "b"]));
    expect(lyricsKey(["a", "b"])).not.toBe(lyricsKey(["a", "c"]));
    expect(lyricsKey(["ab"])).not.toBe(lyricsKey(["a", "b"]));
  });
});

describe("syncSource", () => {
  it("takes synced lines with times, plain lines without, and nothing else", () => {
    expect(syncSource(synced([0, 1000]))?.times).toEqual([0, 1000]);
    expect(syncSource(plain("one\n\n two \r\nthree"))).toEqual({ texts: ["one", "two", "three"], times: null });
    expect(syncSource({ ...plain(""), status: "instrumental" })).toBeNull();
    expect(plainLines("  \n ")).toEqual([]);
  });
});

describe("retime", () => {
  it("moves untapped synced lines with the nearest earlier tap", () => {
    expect(retime([1000, 2000, 3000, 4000], [null, 2500, null, 3900], 4)).toEqual([1000, 2500, 3500, 3900]);
  });

  it("spreads untapped plain lines between taps and beyond them", () => {
    expect(retime(null, [null, 4000, null, 8000, null], 5)).toEqual([1000, 4000, 6000, 8000, 11000]);
    expect(retime(null, [], 2)).toEqual([0, 3000]);
  });

  it("never goes backwards or below zero", () => {
    expect(retime([5000, 6000, 7000], [null, 1000, null], 3)).toEqual([5000, 5000, 5000]);
    expect(retime(null, [null, 1000], 2)).toEqual([0, 1000]);
  });
});

describe("withSync", () => {
  it("retimes matching synced lyrics, words with their line", () => {
    const lyr = synced([1000, 2000]);
    const key = lyricsKey(["line 0", "line 1"]);
    const out = withSync(lyr, { key, timesMs: [1500, null] });
    expect(out?.lines.map((l) => l.timeMs)).toEqual([1500, 2500]);
    expect(out?.lines[0].words[0]).toMatchObject({ startMs: 1600, endMs: 1900 });
    expect(out?.lines[0].endMs).toBeNull();
  });

  it("turns plain lyrics into synced lines", () => {
    const lyr = plain("one\ntwo");
    const out = withSync(lyr, { key: lyricsKey(["one", "two"]), timesMs: [500, 2500] });
    expect(out?.status).toBe("synced");
    expect(out?.lines.map((l) => [l.text, l.timeMs])).toEqual([
      ["one", 500],
      ["two", 2500],
    ]);
  });

  it("leaves lyrics alone for another version, no taps, or no sync", () => {
    const lyr = synced([1000, 2000]);
    expect(withSync(lyr, { key: "other", timesMs: [1, 2] })).toBe(lyr);
    expect(withSync(lyr, { key: lyricsKey(["line 0", "line 1"]), timesMs: [null, null] })).toBe(lyr);
    expect(withSync(lyr, null)).toBe(lyr);
    expect(withSync(null, null)).toBeNull();
  });
});

describe("TapSession", () => {
  it("taps line by line, undoes, rewinds and never goes back in time", () => {
    const s = new TapSession(3);
    s.tap(1000);
    s.tap(900);
    expect(s.taps).toEqual([1000, 1000, null]);
    s.undo();
    expect(s.cursor).toBe(1);
    s.tap(2000);
    s.tap(3000);
    expect(s.done).toBe(true);
    s.tap(4000);
    expect(s.taps).toEqual([1000, 2000, 3000]);
    s.rewindTo(1);
    expect(s.taps).toEqual([1000, null, null]);
    expect(s.cursor).toBe(1);
  });
});
