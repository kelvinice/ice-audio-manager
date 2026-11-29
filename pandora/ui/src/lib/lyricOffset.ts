/**
 * Per-song lyrics timing (Rust `LibraryState.lyrics_offsets`, `set_lyrics_offset`). The offset is added to the play
 * position whenever lyrics are looked up, so a positive offset shows lyrics sooner (for lyrics that lag the voice)
 * and a negative one later. Every style reads the same shifted time; seeking from a lyric line undoes the shift.
 */

/** Twin: `LYRICS_OFFSET_MAX_MS` / `LYRICS_OFFSET_STEP_MS` in models.rs. */
export const LYRICS_OFFSET_MAX_MS = 10_000;
const LYRICS_OFFSET_STEP_MS = 50;
/** One press of the earlier / later buttons. */
export const LYRICS_NUDGE_MS = 250;

/** Clamped to ±10 s and rounded to 50 ms, as Rust stores it. */
export function clampOffset(ms: number): number {
  if (!Number.isFinite(ms)) return 0;
  const clamped = Math.max(-LYRICS_OFFSET_MAX_MS, Math.min(LYRICS_OFFSET_MAX_MS, ms));
  return Math.round(clamped / LYRICS_OFFSET_STEP_MS) * LYRICS_OFFSET_STEP_MS || 0;
}

/** The offset after one nudge: `+1` shows lyrics sooner, `-1` later. */
export function nudgeOffset(ms: number, direction: 1 | -1): number {
  return clampOffset(ms + direction * LYRICS_NUDGE_MS);
}

/** The time to look lyrics up at. */
export function lyricTime(positionMs: number, offsetMs: number): number {
  return positionMs + offsetMs;
}

/** Where to seek so a lyric line starting at `lineMs` plays now. */
export function seekForLine(lineMs: number, offsetMs: number): number {
  return Math.max(0, lineMs - offsetMs);
}

/** "In sync", "+0.25 s" or "−1.5 s" (true minus sign). */
export function formatOffset(ms: number): string {
  if (ms === 0) return "In sync";
  const s = Math.abs(ms) / 1000;
  const text = Number.isInteger(s) ? s.toFixed(0) : s.toFixed(2).replace(/0$/, "");
  return `${ms > 0 ? "+" : "−"}${text} s`;
}
