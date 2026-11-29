<script lang="ts">
  import { audioEngine } from "../lib/audio";
  import { SpectrumShaper } from "../lib/spectrum";

  /**
   * Now Playing spectrum, shaped like Ice's notch pill (`lib/spectrum.ts`): thin round bars grown from the middle, each
   * band on its own automatic range and spring, a low textured resting line when quiet, all in the accent colour (the
   * seek bar below shows progress). At most 30 Hz, only while playing and shown; after a pause it runs just until the
   * bars have settled onto the resting line.
   */
  interface Props {
    playing: boolean;
    reduceMotion: boolean;
  }

  let { playing, reduceMotion }: Props = $props();

  const SPECTRUM_FRAME_MS = 1000 / 30;
  const shaper = new SpectrumShaper();
  let bandDb = new Float32Array(48);
  let canvasEl = $state<HTMLCanvasElement | null>(null);

  $effect(() => {
    const canvas = canvasEl;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const live = playing && !reduceMotion;
    let frame = 0;
    let lastPaint = 0;
    let accent = "";

    function paint(dt: number): boolean {
      if (!canvas || !ctx) return false;
      const dpr = window.devicePixelRatio || 1;
      const width = Math.round(canvas.clientWidth * dpr);
      const height = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== width || canvas.height !== height || !accent) {
        canvas.width = width;
        canvas.height = height;
        accent = getComputedStyle(canvas).color;
      }
      const barW = Math.max(2, Math.round(3 * dpr));
      const gap = Math.max(3, Math.round(4 * dpr));
      const count = Math.max(14, Math.min(48, Math.floor((width + gap) / (barW + gap))));
      if (bandDb.length < count) bandDb = new Float32Array(count);
      const hasAudio = live && audioEngine.getSpectrumDb(count, bandDb);
      const { levels, moving } = shaper.step(hasAudio ? bandDb : null, count, dt);
      const x0 = Math.round((width - (count * barW + (count - 1) * gap)) / 2);
      const mid = height / 2;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = accent;
      for (let i = 0; i < count; i++) {
        const level = levels[i];
        const h = Math.max(barW, height * (0.08 + 0.92 * level));
        ctx.globalAlpha = 0.55 + 0.45 * level;
        ctx.beginPath();
        ctx.roundRect(x0 + i * (barW + gap), mid - h / 2, barW, h, barW / 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      return moving;
    }

    function tick(now: number) {
      frame = 0;
      if (now - lastPaint >= SPECTRUM_FRAME_MS) {
        const dt = lastPaint === 0 ? SPECTRUM_FRAME_MS / 1000 : Math.min(0.1, (now - lastPaint) / 1000);
        lastPaint = now;
        if (!paint(dt) && !live) return;
      }
      frame = requestAnimationFrame(tick);
    }

    frame = requestAnimationFrame(tick);
    const resize = new ResizeObserver(() => {
      accent = "";
      if (!frame) paint(0.1);
    });
    resize.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
    };
  });
</script>

<canvas bind:this={canvasEl} class="spectrum" aria-hidden="true"></canvas>

<style>
  .spectrum {
    display: block;
    width: min(100%, var(--col));
    height: clamp(28px, 7vh, 64px);
    color: var(--p-accent);
  }
</style>
