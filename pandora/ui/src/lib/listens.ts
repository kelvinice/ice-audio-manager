import type { Track } from "./types";

/**
 * Listening stats from the player (`stats.rs` keeps them): for each playthrough, how long was actually heard, and
 * whether it counts as a play. Only forward progress between position updates counts (a seek or a jump isn't
 * listening). Reports go out when the song changes, on pause, once it becomes a play, and every minute of listening,
 * so little is lost if the app closes.
 */

/** A playthrough counts as a play after this much listening, or half of a shorter song. */
export const PLAY_AFTER_MS = 30_000;
/** Position steps above this are seeks or jumps, not listening. */
const MAX_STEP_MS = 2_000;
/** Report at least this often while listening. */
const REPORT_EVERY_MS = 60_000;

export function countsAsPlay(listenedMs: number, durationMs: number): boolean {
  const need = durationMs > 0 ? Math.min(PLAY_AFTER_MS, durationMs / 2) : PLAY_AFTER_MS;
  return listenedMs >= need;
}

export type ListenReport = (track: Track, ms: number, counted: boolean) => void;

export class ListenTracker {
  private track: Track | null = null;
  private listened = 0;
  private reported = 0;
  private counted = false;
  private countReported = false;
  private lastPosMs: number | null = null;

  constructor(private readonly report: ListenReport) {}

  /** A new playthrough of `track` (a new song, or repeat-one starting over); reports the previous one. */
  start(track: Track): void {
    this.flush();
    this.track = track;
    this.listened = 0;
    this.reported = 0;
    this.counted = false;
    this.countReported = false;
    this.lastPosMs = null;
  }

  /** A position update while playing. */
  tick(posMs: number, durationMs: number): void {
    if (!this.track) return;
    if (this.lastPosMs !== null) {
      const step = posMs - this.lastPosMs;
      if (step > 0 && step <= MAX_STEP_MS) this.listened += step;
    }
    this.lastPosMs = posMs;
    if (!this.counted && countsAsPlay(this.listened, durationMs)) {
      this.counted = true;
      this.flush();
    } else if (this.listened - this.reported >= REPORT_EVERY_MS) {
      this.flush();
    }
  }

  /** The position jumped (seek): the next update starts a new stretch. */
  seek(): void {
    this.lastPosMs = null;
  }

  /** Paused or ended: report what was heard. */
  pause(): void {
    this.lastPosMs = null;
    this.flush();
  }

  flush(): void {
    if (!this.track) return;
    const ms = this.listened - this.reported;
    const newlyCounted = this.counted && !this.countReported;
    if (ms <= 0 && !newlyCounted) return;
    this.reported = this.listened;
    this.countReported = this.counted;
    this.report(this.track, ms, newlyCounted);
  }
}
