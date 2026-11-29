import { rampGain, SleepFader } from "./fader";
import { mapParametricFilterType } from "./parametricEq";
import type { EqState } from "./types";

export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

export const EQ_PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  "Bass Boost": [6, 5, 4, 2, 0, 0, 0, 1, 2, 2],
  Vocal: [-2, -1, 0, 2, 4, 5, 4, 2, 0, -1],
  Electronic: [5, 4, 2, 0, -2, 0, 2, 4, 5, 5],
  Acoustic: [2, 2, 1, 0, 1, 2, 3, 3, 2, 1],
  "Late Night": [-4, -2, 0, 2, 2, 2, 1, 0, -2, -3],
  "V-Shape": [5, 4, 2, -2, -4, -3, 1, 3, 5, 6],
};

/** RMS (of the 8-bit time-domain signal) below which a frame counts as silence for "Skip silence". */
const SILENCE_RMS = 0.008;

/**
 * The Web Audio graph behind the player's two `<audio>` decks, built on the first play (an AudioContext needs a user
 * gesture):
 *
 *   deck A → gain A ┐
 *                   ├→ 10-band EQ → preamp → [AutoEq bands] → compressor (normalize) → analyser → sleep → volume
 *   deck B → gain B ┘
 *
 * One deck plays at a time; during a crossfade both do while their gains cross (`fadeDeck`). The analyser sits before
 * the sleep fade, so the spectrum keeps reading the music while it fades.
 */
export class AudioGraph {
  readonly ctx: AudioContext;
  readonly sleep: SleepFader;
  private readonly deckGains: GainNode[];
  private readonly filters: BiquadFilterNode[];
  private readonly preamp: GainNode;
  private parametric: BiquadFilterNode[] = [];
  private readonly compressor: DynamicsCompressorNode;
  private readonly analyser: AnalyserNode;
  private readonly volume: GainNode;
  private readonly freqBuf: Float32Array<ArrayBuffer>;
  private readonly timeBuf: Uint8Array<ArrayBuffer>;

  constructor(decks: HTMLAudioElement[], eq: EqState, gain: number) {
    const ctx = new AudioContext();
    this.ctx = ctx;
    const mix = ctx.createGain();
    this.deckGains = decks.map((deck, i) => {
      const g = ctx.createGain();
      g.gain.value = i === 0 ? 1 : 0;
      ctx.createMediaElementSource(deck).connect(g);
      g.connect(mix);
      return g;
    });

    this.filters = EQ_FREQUENCIES.map((freq, idx) => {
      const f = ctx.createBiquadFilter();
      f.type = idx === 0 ? "lowshelf" : idx === EQ_FREQUENCIES.length - 1 ? "highshelf" : "peaking";
      f.frequency.value = freq;
      f.Q.value = 1.25;
      f.gain.value = 0;
      return f;
    });

    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -24;
    this.compressor.knee.value = 24;
    this.compressor.ratio.value = 1; // bypassed unless normalize=true
    this.compressor.attack.value = 0.004;
    this.compressor.release.value = 0.25;

    this.analyser = ctx.createAnalyser();
    // 4096 points gives ~12 Hz bins, so the narrow bass bars read different bins (`spectrumDb` interpolates the
    // rest); less frame smoothing keeps the longer window just as punchy.
    this.analyser.fftSize = 4096;
    this.analyser.smoothingTimeConstant = 0.6;

    this.volume = ctx.createGain();
    this.volume.gain.value = gain;
    this.preamp = ctx.createGain();
    this.preamp.gain.value = 1;
    this.sleep = new SleepFader(ctx);

    let node: AudioNode = mix;
    for (const f of this.filters) {
      node.connect(f);
      node = f;
    }
    node.connect(this.preamp);
    this.preamp.connect(this.compressor);
    this.compressor.connect(this.analyser);
    this.analyser.connect(this.sleep.node);
    this.sleep.node.connect(this.volume);
    this.volume.connect(ctx.destination);

    this.freqBuf = new Float32Array(new ArrayBuffer(this.analyser.frequencyBinCount * 4));
    this.timeBuf = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
    this.applyEq(eq);
  }

  setVolume(gain: number): void {
    this.volume.gain.value = gain;
  }

  /** The volume moved over `seconds` (the call duck). */
  rampVolume(gain: number, seconds: number): void {
    rampGain(this.volume.gain, gain, seconds, this.ctx.currentTime);
  }

  /** Moves deck `index`'s level to `to` over `seconds` (equal-power; 0 = at once). */
  fadeDeck(index: number, to: number, seconds: number): void {
    const g = this.deckGains[index];
    if (g) rampGain(g.gain, to, seconds, this.ctx.currentTime);
  }

  /** EQ bands, the AutoEq profile (rebuilt as a chain of biquads) and normalize. Playback speed is the engine's. */
  applyEq(eq: EqState): void {
    this.filters.forEach((f, idx) => {
      f.gain.value = eq.enabled ? (eq.bands[idx] ?? 0) : 0;
    });
    this.preamp.disconnect();
    for (const pn of this.parametric) pn.disconnect();
    this.parametric = [];

    const profile = eq.enabled ? eq.parametric : null;
    if (profile && profile.bands.length > 0) {
      this.preamp.gain.value = Math.pow(10, (profile.preamp || 0) / 20);
      let tail: AudioNode = this.preamp;
      for (const band of profile.bands) {
        const bq = this.ctx.createBiquadFilter();
        bq.type = mapParametricFilterType(band.filterType);
        bq.frequency.value = band.frequency;
        bq.gain.value = band.gain;
        bq.Q.value = band.q;
        tail.connect(bq);
        tail = bq;
        this.parametric.push(bq);
      }
      tail.connect(this.compressor);
    } else {
      this.preamp.gain.value = 1;
      this.preamp.connect(this.compressor);
    }

    this.compressor.threshold.value = eq.normalize ? -20 : 0;
    this.compressor.ratio.value = eq.normalize ? 5 : 1;
  }

  /**
   * Fills `out` with one dB level for each of `count` log-spaced bands from ~55 Hz to ~15 kHz, so each bar covers an
   * equal musical range: the loudest bin when a band spans two or more bins, otherwise the level interpolated at the
   * band's centre. (Low bands are narrower than a bin; reading whole bins made neighbouring bass bars identical.)
   * Shaping into bar heights is `lib/spectrum.ts`.
   */
  spectrumDb(count: number, out: Float32Array): void {
    this.analyser.getFloatFrequencyData(this.freqBuf);
    const buf = this.freqBuf;
    const bins = buf.length;
    const binHz = this.ctx.sampleRate / 2 / bins;
    const lo = 55;
    const hi = Math.min(15_000, (bins - 1) * binHz);
    for (let i = 0; i < count; i++) {
      const b0 = (lo * (hi / lo) ** (i / count)) / binHz;
      const b1 = (lo * (hi / lo) ** ((i + 1) / count)) / binHz;
      if (b1 - b0 < 2) {
        const at = Math.min(bins - 1.001, Math.sqrt(b0 * b1));
        const j = Math.floor(at);
        out[i] = buf[j] + (buf[j + 1] - buf[j]) * (at - j);
        continue;
      }
      let peak = -Infinity;
      for (let j = Math.ceil(b0); j <= Math.min(bins - 1, Math.floor(b1)); j++) peak = Math.max(peak, buf[j]);
      out[i] = peak;
    }
  }

  /** Whether the current frame is silent (for "Skip silence"). */
  isSilent(): boolean {
    this.analyser.getByteTimeDomainData(this.timeBuf);
    let sumSq = 0;
    for (let i = 0; i < this.timeBuf.length; i++) {
      const v = (this.timeBuf[i] - 128) / 128;
      sumSq += v * v;
    }
    return Math.sqrt(sumSq / this.timeBuf.length) < SILENCE_RMS;
  }
}
