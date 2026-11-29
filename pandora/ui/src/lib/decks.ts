import type { AudioGraph } from "./audioGraph";

/**
 * The player's two `<audio>` elements ("decks") for crossfading. One is active (the song the UI shows; its events
 * drive the player); during a crossfade the other is the outgoing song, fading out until it is stopped. Without a
 * crossfade the active deck is simply reused.
 */
export class Decks {
  readonly elements: HTMLAudioElement[];
  private activeIdx = 0;
  private graph: AudioGraph | null = null;
  /** The outgoing deck while it fades out, and the timer that stops it. */
  private retiring: { idx: number; timer: number } | null = null;

  /** `bind` attaches the engine's listeners to each new element (they check `isActive` themselves). */
  constructor(bind: (el: HTMLAudioElement) => void) {
    this.elements = [0, 1].map(() => {
      const el = new Audio();
      el.crossOrigin = "anonymous";
      el.preload = "auto";
      el.volume = 1;
      bind(el);
      return el;
    });
  }

  get active(): HTMLAudioElement {
    return this.elements[this.activeIdx];
  }

  isActive(el: HTMLAudioElement): boolean {
    return el === this.active;
  }

  /** The graph exists from the first play; crossfades need it (each deck has its own gain there). */
  attach(graph: AudioGraph): void {
    this.graph = graph;
  }

  /**
   * Loads `src` for the next song and returns the element to play it on. With `fadeS` > 0 and a song playing, the
   * new song goes on the other deck and the two cross over `fadeS` seconds; otherwise the active deck switches at once.
   */
  load(src: string, fadeS: number): HTMLAudioElement {
    const outgoing = this.active;
    const crossfade = fadeS > 0 && this.graph !== null && !outgoing.paused && outgoing.currentSrc !== "";
    if (crossfade) {
      const out = this.activeIdx;
      // A skip during a crossfade takes over the deck that was fading out; it just stops being stopped.
      if (this.retiring) window.clearTimeout(this.retiring.timer);
      this.activeIdx = 1 - out;
      this.graph?.fadeDeck(out, 0, fadeS);
      this.retiring = { idx: out, timer: window.setTimeout(() => this.stop(out), fadeS * 1000 + 100) };
    } else {
      this.stopRetiring();
    }
    const el = this.active;
    el.src = src;
    this.graph?.fadeDeck(this.activeIdx, 1, crossfade ? fadeS : 0);
    return el;
  }

  /** Stops the outgoing song at once (on pause, so its tail doesn't play on). */
  stopRetiring(): void {
    if (!this.retiring) return;
    window.clearTimeout(this.retiring.timer);
    this.stop(this.retiring.idx);
  }

  setRate(rate: number): void {
    for (const el of this.elements) el.playbackRate = rate;
  }

  private stop(idx: number): void {
    if (this.retiring?.idx === idx) this.retiring = null;
    if (idx === this.activeIdx) return;
    const el = this.elements[idx];
    el.pause();
    el.removeAttribute("src");
    el.load();
    this.graph?.fadeDeck(idx, 0, 0);
  }
}
