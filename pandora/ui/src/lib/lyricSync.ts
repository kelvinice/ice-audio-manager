import type { LyricsSync, PandoraLyricLine, PandoraLyrics } from "./types";

export type { LyricsSync };

/**
 * Tap-to-sync (plan F5): the listener taps as each lyric line starts, and the taps become that song's line times
 * (Rust `LibraryState.lyrics_syncs`, `save_lyrics_sync`). Works on synced lyrics that are off by different amounts
 * per line, and on plain lyrics, which become synced. A sync only applies to the exact lyrics it was made for
 * (`lyricsKey` of the line texts), so a different version of the lyrics is shown as it is.
 */

/** Untapped plain lines before the first tap / after the last are spaced this far apart. */
const PLAIN_GAP_MS = 3_000;

/** Identifies a set of lyric lines: their count and an FNV-1a hash of their text. */
export function lyricsKey(texts: string[]): string {
  let h = 0x811c9dc5;
  for (const text of texts) {
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    h ^= 0x0a;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${texts.length}-${h.toString(16)}`;
}

/** Plain lyrics as lines (blank lines dropped). */
export function plainLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
}

/** The lines a sync is made against, and their current start times (null for plain lyrics). */
export function syncSource(lyrics: PandoraLyrics | null): { texts: string[]; times: number[] | null } | null {
  if (!lyrics) return null;
  if (lyrics.status === "synced" && lyrics.lines.length > 0) {
    return { texts: lyrics.lines.map((l) => l.text), times: lyrics.lines.map((l) => l.timeMs) };
  }
  if (lyrics.status === "plain" && lyrics.plainText) {
    const texts = plainLines(lyrics.plainText);
    return texts.length > 0 ? { texts, times: null } : null;
  }
  return null;
}

/**
 * Start times from taps. Tapped lines take their tap. Untapped synced lines keep their own time moved by the nearest
 * earlier tap's correction (so they stay in step); untapped plain lines are spread between their tapped neighbours.
 * Never goes backwards.
 */
export function retime(base: number[] | null, taps: (number | null)[], count: number): number[] {
  const out: number[] = new Array(count).fill(0);
  if (base) {
    let delta = 0;
    for (let i = 0; i < count; i++) {
      const tap = taps[i] ?? null;
      if (tap !== null) delta = tap - base[i];
      out[i] = tap ?? base[i] + delta;
    }
  } else {
    const tapped = taps.slice(0, count).flatMap((t, i) => (t === null || t === undefined ? [] : [i]));
    for (let i = 0; i < count; i++) {
      const tap = taps[i] ?? null;
      if (tap !== null) {
        out[i] = tap;
        continue;
      }
      const prev = tapped.filter((j) => j < i).at(-1);
      const next = tapped.find((j) => j > i);
      if (prev !== undefined && next !== undefined) {
        const a = taps[prev] as number;
        const b = taps[next] as number;
        out[i] = a + ((b - a) * (i - prev)) / (next - prev);
      } else if (prev !== undefined) {
        out[i] = (taps[prev] as number) + (i - prev) * PLAIN_GAP_MS;
      } else if (next !== undefined) {
        out[i] = (taps[next] as number) - (next - i) * PLAIN_GAP_MS;
      } else {
        out[i] = i * PLAIN_GAP_MS;
      }
    }
  }
  for (let i = 0; i < count; i++) {
    out[i] = Math.max(0, Math.round(out[i]), i > 0 ? out[i - 1] : 0);
  }
  return out;
}

/** `lyrics` with `sync` applied (synced from then on), or as they are when there is no matching sync. */
export function withSync(lyrics: PandoraLyrics | null, sync: LyricsSync | null): PandoraLyrics | null {
  const source = syncSource(lyrics);
  if (!lyrics || !source || !sync || sync.key !== lyricsKey(source.texts)) return lyrics;
  if (!sync.timesMs.some((t) => t !== null)) return lyrics;
  const times = retime(source.times, sync.timesMs, source.texts.length);
  const lines: PandoraLyricLine[] =
    lyrics.status === "synced"
      ? lyrics.lines.map((line, i) => {
          const delta = times[i] - line.timeMs;
          return {
            ...line,
            timeMs: times[i],
            endMs: null,
            words: line.words.map((w) => ({ ...w, startMs: w.startMs + delta, endMs: w.endMs + delta })),
          };
        })
      : source.texts.map((text, i) => ({ timeMs: times[i], endMs: null, text, subtitle: null, romaji: null, words: [] }));
  return { ...lyrics, status: "synced", lines };
}

/** One tap-to-sync pass over `count` lines: which line is next, and the taps so far. */
export class TapSession {
  readonly taps: (number | null)[];
  cursor = 0;

  constructor(readonly count: number) {
    this.taps = new Array(count).fill(null);
  }

  get done(): boolean {
    return this.cursor >= this.count;
  }

  /** The next line starts at `ms`. A tap earlier than the one before it is lifted to it. */
  tap(ms: number): void {
    if (this.done) return;
    const before = this.cursor > 0 ? (this.taps[this.cursor - 1] ?? 0) : 0;
    this.taps[this.cursor] = Math.max(before, Math.round(ms));
    this.cursor += 1;
  }

  undo(): void {
    if (this.cursor === 0) return;
    this.cursor -= 1;
    this.taps[this.cursor] = null;
  }

  /** Untaps everything from `index` on, so tapping resumes there (after seeking back). */
  rewindTo(index: number): void {
    const at = Math.max(0, Math.min(this.count, index));
    for (let i = at; i < this.count; i++) this.taps[i] = null;
    this.cursor = at;
  }
}
