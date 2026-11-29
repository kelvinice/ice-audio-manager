/**
 * Gain ramps for the audio graph (`lib/audioGraph.ts`), scheduled on the audio clock (no timers here):
 * - Crossfade: each `<audio>` deck has its own gain; `rampGain` moves it along an equal-power curve, so a crossfade
 *   keeps the loudness steady instead of dipping in the middle.
 * - Sleep (experimental "Gentle sleep timer"): `SleepFader` lowers everything over the timer's last stretch.
 */

/** Points in a ramp curve; plenty for a smooth fade of up to `MAX_CROSSFADE_S`. */
const CURVE_POINTS = 64;
/** Ramps shorter than this are applied at once. */
const INSTANT_S = 0.02;

/**
 * Values from `from` to `to` on a quarter sine (rising) or cosine (falling): two decks crossing 0 → 1 and 1 → 0 at
 * once sum to constant power (sin² + cos² = 1). Starts exactly at `from` and ends exactly at `to`.
 */
export function fadeCurve(from: number, to: number, points = CURVE_POINTS): Float32Array {
  const out = new Float32Array(Math.max(2, points));
  const last = out.length - 1;
  for (let i = 0; i <= last; i++) {
    const t = (i / last) * (Math.PI / 2);
    out[i] = to >= from ? from + (to - from) * Math.sin(t) : to + (from - to) * Math.cos(t);
  }
  return out;
}

type HoldableParam = AudioParam & { cancelAndHoldAtTime?: (time: number) => AudioParam };

/** Moves `param` from where it is now to `to` over `seconds` (equal-power), replacing any ramp in progress. */
export function rampGain(param: AudioParam, to: number, seconds: number, now: number): void {
  const p = param as HoldableParam;
  if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(now);
  else p.cancelScheduledValues(now);
  const from = p.value;
  if (seconds < INSTANT_S || Math.abs(to - from) < 1e-4) {
    p.setValueAtTime(to, now);
    return;
  }
  try {
    // A hair after `now`, so the curve never overlaps the held value (which would throw).
    p.setValueCurveAtTime(fadeCurve(from, to), now + 0.005, seconds);
  } catch {
    p.setValueAtTime(from, now);
    p.linearRampToValueAtTime(to, now + seconds);
  }
}

/** The sleep stage: 1 (no effect) unless the gentle sleep timer is lowering the music. */
export class SleepFader {
  readonly node: GainNode;

  constructor(private readonly ctx: AudioContext) {
    this.node = ctx.createGain();
  }

  /** `level` 0–1 reached over `seconds`. */
  setLevel(level: number, seconds: number): void {
    const now = this.ctx.currentTime;
    const to = Math.max(0, Math.min(1, level));
    this.node.gain.cancelScheduledValues(now);
    this.node.gain.setValueAtTime(this.node.gain.value, now);
    if (seconds <= 0) this.node.gain.setValueAtTime(to, now);
    else this.node.gain.linearRampToValueAtTime(to, now + seconds);
  }
}
