import { loadSession, saveSession } from "./session";
import { writable, get } from "svelte/store";
import { fetchLyrics, recordHistoryTrack, recordListen, saveEqState, ytmRelated } from "./ipc";
import { AudioGraph } from "./audioGraph";
import { CALL_DUCK_FADE_S, CALL_DUCK_GAIN, CallReaction } from "./callMode";
import { Decks } from "./decks";
import { ListenTracker } from "./listens";
import { MagicShuffle } from "./magicShuffle";
import { MediaSessionBridge } from "./mediaSession";
import { playbackErrorMessage, playbackUrl } from "./sources";
import {
  appendNew,
  insertAfterCurrent,
  keepOnlyCurrent,
  listKey,
  nextPriority,
  queuePlayNext,
  PlayedStack,
  nextRepeatMode,
  nextShuffleMode,
  queueWith,
  removeAt,
  ShuffleOrder,
  upNext,
  type RepeatMode,
  type ShuffleMode,
  type UpNextItem,
} from "./queue";
import { applyMaterialThemeFromArt, setArtworkAccents } from "./theme";
import { DEFAULT_PANDORA_SETTINGS, type EqState, type PandoraLyrics, type PandoraSettings, type Track } from "./types";

export { EQ_FREQUENCIES, EQ_PRESETS } from "./audioGraph";
export { SHUFFLE_TITLES, type ShuffleMode } from "./queue";

export interface PlayerState {
  queue: Track[];
  currentIndex: number;
  currentTrack: Track | null;
  /** What plays after the current song, in the order it will really play (shuffle order included). */
  upNext: UpNextItem[];
  playing: boolean;
  loading: boolean;
  currentTimeMs: number;
  durationMs: number;
  volume: number;
  muted: boolean;
  /** `magic` shuffles and plays a recommended song every few songs (`lib/magicShuffle.ts`). */
  shuffle: ShuffleMode;
  /** Songs Magic shuffle put into the queue (marked in the queue panel). */
  magicIds: string[];
  repeat: RepeatMode;
  eq: EqState;
  lyrics: PandoraLyrics | null;
  sleepRemainingSec: number | null;
  sleepEndOfTrack: boolean;
  error: string | null;
}

const initialState: PlayerState = {
  queue: [],
  currentIndex: -1,
  currentTrack: null,
  upNext: [],
  playing: false,
  loading: false,
  currentTimeMs: 0,
  durationMs: 0,
  volume: 0.85,
  muted: false,
  shuffle: "off",
  magicIds: [],
  repeat: "off",
  eq: {
    enabled: true,
    preset: "Flat",
    bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    normalize: false,
    skipSilence: false,
    playbackRate: 1,
    parametric: null,
  },
  lyrics: null,
  sleepRemainingSec: null,
  sleepEndOfTrack: false,
  error: null,
};

export const playerStore = writable<PlayerState>(initialState);

/** How often the listening session is saved while playing (also on pause and when the window closes). */
const SESSION_SAVE_MS = 5_000;
/** Gentle sleep (experimental): over the timer's last stretch, the music lowers in step with the countdown. */
const SLEEP_FADE_S = 30;
/** With crossfade on, a skip crosses over this quickly (at most), so it doesn't click. */
const SKIP_FADE_S = 0.8;

function loadingLyrics(track: Track): PandoraLyrics {
  return { trackKey: track.id, status: "loading", source: null, lines: [], plainText: null, error: null };
}

class PandoraAudioEngine {
  /** The two `<audio>` decks (`lib/decks.ts`); created by `init`. */
  private decks: Decks | null = null;
  /** Counts `playTrack` calls, so each song starts its end-of-song crossfade only once. */
  private playSeq = 0;
  private crossfadedSeq = -1;
  /** Listening stats for "Your top" (`lib/listens.ts` → `stats.rs`). */
  private listens = new ListenTracker((track, ms, counted) => void recordListen(track, ms, counted).catch(() => {}));
  /** The restored song and where to pick it up; applied by the next `playTrack` of that song. */
  private resume: { trackId: string; ms: number } | null = null;
  private lastSessionSaveMs = 0;
  /** EQ, analyser, fades and volume (`lib/audioGraph.ts`); built on the first play. */
  private graph: AudioGraph | null = null;
  private proxyPort = 0;
  private silenceSinceMs: number | null = null;
  private lastSilenceJumpAt = 0;
  private sleepTimerId: number | null = null;
  private onHistoryRecorded: (() => void) | null = null;
  private settings: PandoraSettings = { ...DEFAULT_PANDORA_SETTINGS };
  /** The list being played (its songs without Magic shuffle's additions), to notice when a new list starts. */
  private sourceKey = "";
  private shuffleOrder = new ShuffleOrder();
  /** Ice's call mode (`lib/callMode.ts`) and Pandora's level factor while ducked for a call. */
  private call = new CallReaction();
  private callGain = 1;
  /** "Play next" picks, in order (plan F10); they play before the shuffle or list order goes on. */
  private priority: string[] = [];
  /** What actually played, for Previous with shuffle on. */
  private played = new PlayedStack();
  private magic = new MagicShuffle();
  /** Windows media controls (`lib/mediaSession.ts`). */
  private media = new MediaSessionBridge();

  constructor() {
    this.magic.onChange = () => this.refreshUpNext();
  }

  /** The deck playing the current song. */
  private get audio(): HTMLAudioElement | null {
    return this.decks?.active ?? null;
  }

  init(proxyPort: number, initialEq: EqState, initialSettings: PandoraSettings, onHistory: () => void) {
    this.proxyPort = proxyPort;
    this.onHistoryRecorded = onHistory;
    this.settings = { ...DEFAULT_PANDORA_SETTINGS, ...initialSettings };
    this.media.enabled = this.settings.mediaSessionEnabled;
    const initialVol = Math.max(0, Math.min(1, this.settings.defaultVolume ?? 0.85));
    const shuffle = this.settings.shuffleMode ?? "off";
    const repeat = this.settings.repeatMode ?? "off";
    playerStore.update((s) => ({ ...s, eq: initialEq, volume: initialVol, shuffle, repeat }));
    this.graph?.setVolume(this.outputGain());
    if (this.decks) return;
    this.decks = new Decks((el) => this.bindDeck(el));
    this.media.bind({
      togglePlayPause: () => void this.togglePlayPause(),
      next: () => void this.next(),
      previous: () => void this.previous(),
      seekMs: (ms) => this.seekMs(ms),
    });
    window.addEventListener("pagehide", () => {
      this.persistSession();
      this.listens.flush();
    });
  }

  /** Player events, from the active deck only (the outgoing one of a crossfade is ignored). */
  private bindDeck(el: HTMLAudioElement) {
    const on = (type: string, handler: () => void) =>
      el.addEventListener(type, () => {
        if (this.decks?.isActive(el)) handler();
      });

    on("timeupdate", () => {
      const s = get(playerStore);
      const curMs = Math.floor(el.currentTime * 1000);
      const durMs = Number.isFinite(el.duration) && el.duration > 0 ? Math.floor(el.duration * 1000) : s.durationMs;
      playerStore.update((st) => ({ ...st, currentTimeMs: curMs, durationMs: durMs }));
      this.media.setPosition(curMs, durMs, get(playerStore).eq.playbackRate);
      if (!el.paused) this.listens.tick(curMs, durMs);
      this.checkSkipSilence();
      this.checkCrossfade(curMs, durMs);
      if (performance.now() - this.lastSessionSaveMs > SESSION_SAVE_MS) this.persistSession();
    });

    on("seeking", () => this.listens.seek());

    on("loadedmetadata", () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        playerStore.update((st) => ({ ...st, durationMs: Math.floor(el.duration * 1000), loading: false }));
      }
    });

    on("canplay", () => {
      playerStore.update((st) => ({ ...st, loading: false }));
    });

    on("play", () => {
      playerStore.update((st) => ({ ...st, playing: true, error: null }));
      this.media.setState("playing");
    });

    on("pause", () => {
      playerStore.update((st) => ({ ...st, playing: false }));
      this.listens.pause();
      this.persistSession();
      this.media.setState("paused");
    });

    on("ended", () => void this.handleEnded());

    on("error", () => {
      const title = get(playerStore).currentTrack?.title ?? "this song";
      playerStore.update((st) => ({
        ...st,
        playing: false,
        loading: false,
        error: `Couldn't play "${title}": its audio couldn't be loaded. Try again, or download it to play offline.`,
      }));
    });
  }

  /**
   * At launch: shows the last session's song paused at its saved spot, with its queue, lyrics and colours, so the
   * player never opens empty. Nothing streams until Play. Skipped if something is already loaded.
   */
  restoreSession(lastPlayed: Track | null) {
    if (get(playerStore).currentTrack || this.audio?.src) return;
    const session = loadSession(lastPlayed);
    if (!session) return;
    const track = session.queue[session.index];
    this.resume = { trackId: track.id, ms: session.positionMs };
    playerStore.update((s) => ({
      ...s,
      queue: session.queue,
      currentIndex: session.index,
      currentTrack: track,
      currentTimeMs: session.positionMs,
      durationMs: track.durationMs ?? 0,
      playing: false,
      loading: false,
      error: null,
      lyrics: loadingLyrics(track),
    }));
    this.refreshUpNext();
    void applyMaterialThemeFromArt(track.artworkUrl, this.proxyPort);
    void this.loadLyricsForTrack(track);
  }

  private persistSession() {
    this.lastSessionSaveMs = performance.now();
    const st = get(playerStore);
    if (st.currentTrack) saveSession(st.queue, st.currentIndex, st.currentTimeMs);
  }

  /** Builds the audio graph on the first play and wakes its context. */
  private async ensureGraph() {
    if (!this.decks) return;
    if (!this.graph) {
      const st = get(playerStore);
      this.graph = new AudioGraph(this.decks.elements, st.eq, st.muted ? 0 : st.volume * this.callGain);
      this.decks.attach(this.graph);
    }
    if (this.graph.ctx.state === "suspended") await this.graph.ctx.resume().catch(() => {});
  }

  applySettings(next: PandoraSettings) {
    const prev = this.settings;
    this.settings = { ...DEFAULT_PANDORA_SETTINGS, ...next };
    setArtworkAccents(this.settings.artworkAccents);
    if (prev.experimental.gentleSleep && !this.settings.experimental.gentleSleep) this.graph?.sleep.setLevel(1, 0.3);
    const st = get(playerStore);
    this.media.setEnabled(this.settings.mediaSessionEnabled, st.currentTrack, st.playing, this.proxyPort);
  }

  /**
   * Plays `track` (in `newQueue`, or the current queue). With crossfade on, a playing song crosses into it: over
   * `fadeS` seconds when given (the end-of-song crossfade), otherwise quickly (a skip).
   */
  async playTrack(track: Track, newQueue?: Track[], opts: { fadeS?: number; back?: boolean } = {}) {
    if (!this.decks) return;
    await this.ensureGraph();

    const { queue, index } = queueWith(track, newQueue ?? get(playerStore).queue);
    this.noteSource(queue);
    this.shuffleOrder.markPlayed(track.id);
    this.priority = this.priority.filter((id) => id !== track.id);
    if (!opts.back) this.played.push(track.id);

    const src = playbackUrl(track, this.proxyPort);
    if (!src) {
      playerStore.update((s) => ({ ...s, error: "Track has no playable source" }));
      return;
    }

    this.silenceSinceMs = null;
    const resumeMs = this.resume?.trackId === track.id ? this.resume.ms : 0;
    this.resume = null;
    playerStore.update((s) => ({
      ...s,
      queue,
      currentIndex: index,
      currentTrack: track,
      loading: true,
      currentTimeMs: resumeMs,
      durationMs: track.durationMs ?? 0,
      error: null,
      lyrics: loadingLyrics(track),
    }));
    this.refreshUpNext();
    this.playSeq += 1;
    this.listens.start(track);

    const crossfade = this.settings.crossfadeSeconds;
    const fadeS = crossfade > 0 ? Math.min(crossfade, opts.fadeS ?? SKIP_FADE_S) : 0;
    const el = this.decks.load(src, fadeS);
    // Before metadata loads this becomes the start position, so a restored song continues where it stopped.
    if (resumeMs > 0) el.currentTime = resumeMs / 1000;
    this.persistSession();
    this.decks.setRate(get(playerStore).eq.playbackRate);
    void applyMaterialThemeFromArt(track.artworkUrl, this.proxyPort);
    this.media.setTrack(track, this.proxyPort);

    try {
      await el.play();
    } catch (e) {
      const error = playbackErrorMessage(track.title, e);
      // Cut short by a newer song (a quick skip): that song is playing now, nothing went wrong.
      if (error === null) return;
      playerStore.update((s) => ({ ...s, playing: false, loading: false, error }));
    }

    // Background enrichment: history, lyrics, and the autoplay radio once the list is nearly done.
    void recordHistoryTrack(track)
      .then(() => this.onHistoryRecorded?.())
      .catch(() => {});
    void this.loadLyricsForTrack(track);
    if (this.settings.autoQueueRelated && track.source === "ytmusic" && queue.length - index <= 2) {
      void ytmRelated(track.id)
        .then((related) => this.updateQueue((q) => appendNew(q, related)))
        .catch(() => {});
    }
  }

  private async loadLyricsForTrack(track: Track) {
    let lyrics: PandoraLyrics;
    try {
      lyrics = await fetchLyrics(track.title, track.artist, track.album, track.durationMs, track.demoLrc ?? null);
    } catch {
      lyrics = { ...loadingLyrics(track), status: "not_found" };
    }
    if (get(playerStore).currentTrack?.id === track.id) playerStore.update((s) => ({ ...s, lyrics }));
  }

  async togglePlayPause() {
    if (!this.audio) return;
    this.call.userToggled();
    await this.ensureGraph();
    if (this.audio.paused) {
      if (!this.audio.src) {
        const st = get(playerStore);
        if (st.currentTrack) await this.playTrack(st.currentTrack);
        return;
      }
      await this.audio.play().catch(() => {});
    } else {
      this.pause();
    }
  }

  /** Pauses the current song and stops a crossfade's outgoing one. */
  private pause() {
    this.decks?.stopRetiring();
    this.audio?.pause();
  }

  /** The exact play position (the store's `currentTimeMs` only moves with `timeupdate`, ~4× a second). */
  positionMs(): number {
    const el = this.audio;
    return el && el.src ? el.currentTime * 1000 : get(playerStore).currentTimeMs;
  }

  seekMs(ms: number) {
    if (!this.audio) return;
    // A restored song that has not started yet: move where Play will pick it up.
    if (!this.audio.src && this.resume) this.resume.ms = Math.max(0, ms);
    this.audio.currentTime = Math.max(0, ms / 1000);
    playerStore.update((s) => ({ ...s, currentTimeMs: Math.max(0, ms) }));
  }

  /** A new list (not just this list with Magic shuffle's additions) restarts the shuffle pass and Magic shuffle. */
  private noteSource(queue: Track[]) {
    const key = listKey(queue, this.magic.added);
    if (key === this.sourceKey) return;
    this.sourceKey = key;
    this.shuffleOrder.reset();
    this.played.reset();
    this.priority = [];
    this.magic.reset(queue.filter((t) => !this.magic.added.has(t.id)));
    playerStore.update((s) => ({ ...s, magicIds: [] }));
    if (get(playerStore).shuffle === "magic") this.magic.prime();
  }

  /** Recomputes "Next up" (and the shuffle order behind it) after the queue, current song or modes change. */
  private refreshUpNext() {
    const st = get(playerStore);
    if (st.shuffle !== "off") {
      this.shuffleOrder.sync(st.queue, st.currentTrack?.id ?? null, this.magic.added, st.repeat);
    }
    const items = upNext({
      queue: st.queue,
      currentIndex: st.currentIndex,
      shuffle: st.shuffle,
      repeat: st.repeat,
      shuffled: this.shuffleOrder.upcoming,
      magicNext: this.magic.peek(),
      priority: this.priority,
    });
    playerStore.update((s) => ({ ...s, upNext: items }));
  }

  private updateQueue(edit: (queue: Track[]) => Track[]) {
    playerStore.update((s) => ({ ...s, queue: edit(s.queue) }));
    this.refreshUpNext();
  }

  /** The next song (shuffle, Magic shuffle and repeat all included); `opts.fadeS` as in `playTrack`. */
  async next(opts: { fadeS?: number } = {}) {
    const st = get(playerStore);
    if (st.queue.length === 0) return;
    const picked = nextPriority(st.queue, st.currentTrack?.id ?? null, this.priority);
    if (picked) {
      await this.playTrack(picked, st.queue, opts);
      return;
    }
    if (st.shuffle !== "off" && st.queue.length > 1) {
      const rec = st.shuffle === "magic" ? this.magic.takeTurn() : null;
      if (rec) {
        // Right after the current song, so it reads as the queue's next song.
        const queue = insertAfterCurrent(st.queue, st.currentIndex, rec);
        playerStore.update((s) => ({ ...s, magicIds: [...this.magic.added] }));
        await this.playTrack(rec, queue, opts);
        return;
      }
      this.refreshUpNext();
      const nextId = this.shuffleOrder.upcoming[0];
      const pick = nextId ? st.queue.find((t) => t.id === nextId) : undefined;
      if (pick) await this.playTrack(pick, st.queue, opts);
      return;
    }
    let nextIdx = st.currentIndex + 1;
    if (nextIdx >= st.queue.length) {
      if (st.repeat !== "all") return;
      nextIdx = 0;
    }
    await this.playTrack(st.queue[nextIdx], st.queue, opts);
  }

  async previous() {
    const st = get(playerStore);
    if (this.audio && this.audio.currentTime > 3) {
      this.seekMs(0);
      return;
    }
    if (st.queue.length === 0) return;
    // Shuffle: back to the song that played before this one (not its neighbour in the list).
    const backId = st.shuffle === "off" ? null : this.played.back();
    const back = backId ? st.queue.find((t) => t.id === backId) : undefined;
    if (back) return this.playTrack(back, st.queue, { back: true });
    const prevIdx = st.currentIndex > 0 ? st.currentIndex - 1 : st.queue.length - 1;
    await this.playTrack(st.queue[prevIdx], st.queue);
  }

  private async handleEnded() {
    const st = get(playerStore);
    if (st.sleepEndOfTrack) {
      playerStore.update((s) => ({ ...s, sleepEndOfTrack: false, playing: false }));
      this.pause();
      return;
    }
    if (st.repeat === "one" && this.audio) {
      if (st.currentTrack) this.listens.start(st.currentTrack);
      this.seekMs(0);
      await this.audio.play().catch(() => {});
      return;
    }
    await this.next();
  }

  enqueue(track: Track) {
    this.updateQueue((q) => appendNew(q, [track]));
  }

  /** Plays `track` after the current song (after earlier "play next" picks), whatever the shuffle (plan F10). */
  playNext(track: Track) {
    const st = get(playerStore);
    if (!st.currentTrack) {
      void this.playTrack(track, [track]);
      return;
    }
    if (track.id === st.currentTrack.id) return;
    this.priority = [...this.priority.filter((id) => id !== track.id), track.id];
    playerStore.update((s) => {
      const queue = queuePlayNext(s.queue, s.currentIndex, track, this.priority);
      return { ...s, queue, currentIndex: queue.findIndex((t) => t.id === s.currentTrack?.id) };
    });
    this.refreshUpNext();
  }

  /** The current song and what plays after it, in play order (for "Save queue as playlist"). */
  playOrder(): Track[] {
    const st = get(playerStore);
    const rest = st.upNext.filter((i) => i.index !== null).map((i) => i.track);
    return st.currentTrack ? [st.currentTrack, ...rest] : rest;
  }

  /** Removes the queue song at `idx` (never the current one). */
  removeFromQueue(idx: number) {
    playerStore.update((s) => {
      const edit = removeAt(s.queue, s.currentIndex, idx);
      return edit ? { ...s, ...edit } : s;
    });
    this.refreshUpNext();
  }

  /** Drops everything queued around the current song so playback stops after it. */
  clearUpcoming() {
    this.priority = [];
    this.shuffleOrder.reset();
    playerStore.update((s) => ({ ...s, ...keepOnlyCurrent(s.queue, s.currentIndex), magicIds: [] }));
    const kept = get(playerStore).queue;
    this.sourceKey = listKey(kept, this.magic.added);
    this.magic.reset(kept);
    this.refreshUpNext();
    this.persistSession();
  }

  setVolume(vol: number) {
    const clamped = Math.max(0, Math.min(1, vol));
    playerStore.update((s) => ({ ...s, volume: clamped, muted: clamped === 0 ? s.muted : false }));
    this.graph?.setVolume(clamped * this.callGain);
  }

  toggleMute() {
    playerStore.update((s) => {
      const muted = !s.muted;
      this.graph?.setVolume(muted ? 0 : s.volume * this.callGain);
      return { ...s, muted };
    });
  }

  /** The level the graph should be at: volume, mute and the call duck. */
  private outputGain(): number {
    const st = get(playerStore);
    return st.muted ? 0 : st.volume * this.callGain;
  }

  /** Ice's call mode saw a call start or end: pause, duck or nothing, per `settings.callAction` (plan I2). */
  onCall(active: boolean) {
    const r = this.call.change(active, this.settings.callAction, get(playerStore).playing);
    if (r.pause) this.pause();
    if (r.resume && this.audio?.src) void this.audio.play().catch(() => {});
    if (r.duck !== undefined) {
      this.callGain = r.duck ? CALL_DUCK_GAIN : 1;
      this.graph?.rampVolume(this.outputGain(), CALL_DUCK_FADE_S);
    }
  }

  /** Off → Shuffle → Magic shuffle → off. Switching shuffle on picks a fresh order for the songs not played yet. */
  cycleShuffle() {
    const shuffle = nextShuffleMode(get(playerStore).shuffle);
    if (shuffle === "on") this.shuffleOrder.reshuffle();
    playerStore.update((s) => ({ ...s, shuffle }));
    if (shuffle === "magic") this.magic.prime();
    this.refreshUpNext();
    this.saveModes();
  }

  cycleRepeat() {
    playerStore.update((s) => ({ ...s, repeat: nextRepeatMode(s.repeat) }));
    this.refreshUpNext();
    this.saveModes();
  }

  /** Told the shuffle and repeat modes whenever the listener changes one (the app saves them in settings). */
  onModesChange: ((shuffle: ShuffleMode, repeat: RepeatMode) => void) | null = null;

  private saveModes() {
    const st = get(playerStore);
    this.settings = { ...this.settings, shuffleMode: st.shuffle, repeatMode: st.repeat };
    this.onModesChange?.(st.shuffle, st.repeat);
  }

  updateEq(nextEq: EqState) {
    playerStore.update((s) => ({ ...s, eq: nextEq }));
    this.decks?.setRate(nextEq.playbackRate);
    this.graph?.applyEq(nextEq);
    void saveEqState(nextEq).catch(() => {});
  }

  /**
   * Crossfade: once a song is within `crossfadeSeconds` of its end, the next song starts under it and they cross over
   * the time left. Not on repeat-one, not when the sleep timer stops at the song's end, not for songs too short to
   * fade twice, and once per song. Called from `timeupdate`; if no next song plays, the song simply ends.
   */
  private checkCrossfade(curMs: number, durMs: number) {
    const crossfade = this.settings.crossfadeSeconds;
    if (crossfade <= 0 || this.crossfadedSeq === this.playSeq) return;
    const st = get(playerStore);
    if (!st.playing || st.repeat === "one" || st.sleepEndOfTrack || durMs < (crossfade * 2 + 5) * 1000) return;
    const left = (durMs - curMs) / 1000 / (this.audio?.playbackRate || 1);
    if (left <= 0 || left > crossfade) return;
    this.crossfadedSeq = this.playSeq;
    void this.next({ fadeS: left });
  }

  private clearSleepTimer() {
    if (this.sleepTimerId !== null) window.clearInterval(this.sleepTimerId);
    this.sleepTimerId = null;
    this.graph?.sleep.setLevel(1, 0.3);
  }

  setSleepTimer(minutes: number | null) {
    this.clearSleepTimer();
    if (!minutes || minutes <= 0) {
      playerStore.update((s) => ({ ...s, sleepRemainingSec: null, sleepEndOfTrack: false }));
      return;
    }
    let remaining = Math.round(minutes * 60);
    playerStore.update((s) => ({ ...s, sleepRemainingSec: remaining, sleepEndOfTrack: false }));
    this.sleepTimerId = window.setInterval(() => {
      remaining -= 1;
      if (this.settings.experimental.gentleSleep && remaining < SLEEP_FADE_S && remaining >= 0) {
        this.graph?.sleep.setLevel(remaining / SLEEP_FADE_S, 1);
      }
      if (remaining > 0) {
        playerStore.update((s) => ({ ...s, sleepRemainingSec: remaining }));
        return;
      }
      if (this.sleepTimerId !== null) window.clearInterval(this.sleepTimerId);
      this.sleepTimerId = null;
      this.pause();
      // Back to full for whenever playback resumes; the pause has already silenced it.
      window.setTimeout(() => this.graph?.sleep.setLevel(1, 0), 300);
      playerStore.update((s) => ({ ...s, sleepRemainingSec: null }));
    }, 1000);
  }

  setSleepEndOfTrack(enabled: boolean) {
    this.clearSleepTimer();
    playerStore.update((s) => ({ ...s, sleepRemainingSec: null, sleepEndOfTrack: enabled }));
  }

  /** One dB level per band for the spectrum (`AudioGraph.spectrumDb`); false (nothing written) while paused. */
  getSpectrumDb(count: number, out: Float32Array): boolean {
    if (!this.graph || !get(playerStore).playing) return false;
    this.graph.spectrumDb(count, out);
    return true;
  }

  /** Skip silence: after ~0.45 s of silence, jump ahead in small steps (never into the song's last second). */
  private checkSkipSilence() {
    const st = get(playerStore);
    if (!st.eq.skipSilence || !st.playing || !this.graph || !this.audio || !this.graph.isSilent()) {
      this.silenceSinceMs = null;
      return;
    }
    const now = performance.now();
    if (this.silenceSinceMs === null) {
      this.silenceSinceMs = now;
      return;
    }
    const room = this.audio.duration && this.audio.currentTime + 0.35 < this.audio.duration - 1;
    if (room && now - this.silenceSinceMs > 450 && now - this.lastSilenceJumpAt > 350) {
      this.audio.currentTime += 0.28;
      this.lastSilenceJumpAt = now;
    }
  }
}

export const audioEngine = new PandoraAudioEngine();
