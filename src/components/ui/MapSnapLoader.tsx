"use client";

import { useEffect, useRef } from "react";

const WAVE_MS = 1750;
const DARK: readonly [number, number, number] = [62, 36, 108];
const VIOLET: readonly [number, number, number] = [124, 58, 237];
const LIGHT: readonly [number, number, number] = [196, 181, 253];
const CHIP: readonly [number, number, number] = [42, 44, 50];
const COLOR_STEPS = 48;

type Rgb = readonly [number, number, number];

function mix(a: Rgb, b: Rgb, t: number): [number, number, number] {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function liftColor(lift: number): [number, number, number] {
  if (lift < 0.34) return mix(CHIP, DARK, lift / 0.34);
  if (lift < 0.68) return mix(DARK, VIOLET, (lift - 0.34) / 0.34);
  return mix(VIOLET, LIGHT, (lift - 0.68) / 0.32);
}

const COLOR_LUT = Array.from({ length: COLOR_STEPS }, (_, index) => {
  const [r, g, b] = liftColor(index / (COLOR_STEPS - 1));
  return `rgb(${r} ${g} ${b})`;
});

function hash(col: number, row: number): number {
  const n = Math.sin(col * 127.1 + row * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/** One traveling hump. Zero outside the band so the loop has no pop. */
function waveBump(phase: number): number {
  const x = phase - Math.floor(phase);
  const centered = x > 0.5 ? x - 1 : x;
  const width = 0.16;
  const u = centered / width;
  if (u <= -1 || u >= 1) return 0;
  const cos = Math.cos(u * Math.PI * 0.5);
  return cos * cos;
}

/**
 * Transparent wave. The Apple map shows through until the wave breaks it
 * into raised purple squares. One canvas — no text, spinner, or image.
 */
export function MapSnapLoader({ active }: { active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !active) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let running = true;

    const draw = (now: number) => {
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      if (cssW < 2 || cssH < 2) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pxW = Math.round(cssW * dpr);
      const pxH = Math.round(cssH * dpr);
      if (canvas.width !== pxW || canvas.height !== pxH) {
        canvas.width = pxW;
        canvas.height = pxH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      if (reduced) return;

      const stride = Math.max(12, Math.round(Math.min(cssW, cssH) / 34));
      const gap = Math.max(2, Math.round(stride * 0.18));
      const cell = stride - gap;
      const cols = Math.ceil(cssW / stride) + 1;
      const rows = Math.ceil(cssH / stride) + 1;
      const travel = (now % WAVE_MS) / WAVE_MS;
      const span = cols + rows;
      const rise = Math.min(46, stride * 2.4);

      const crestX = travel * cssW;
      const crestY = travel * cssH;
      const glow = ctx.createRadialGradient(
        crestX,
        crestY,
        0,
        crestX,
        crestY,
        Math.max(cssW, cssH) * 0.28
      );
      glow.addColorStop(0, "rgba(109, 40, 217, 0.16)");
      glow.addColorStop(0.55, "rgba(76, 29, 149, 0.05)");
      glow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, cssW, cssH);

      const paintBroken = (minVaried: number, maxVaried: number) => {
        for (let row = 0; row < rows; row += 1) {
          for (let col = 0; col < cols; col += 1) {
            const bump = waveBump(travel - (col + row) / span);
            if (bump <= 0) continue;
            const varied = bump * (0.38 + 0.62 * hash(col, row));
            if (varied < minVaried || varied >= maxVaried) continue;
            const size = cell * (1 + varied * 0.28);
            const x = col * stride + (cell - size) * 0.5;
            const y = row * stride + (cell - size) * 0.5 - varied * rise;
            const radius = Math.max(1.5, size * 0.22);
            ctx.beginPath();
            ctx.fillStyle = "rgba(10, 4, 24, 0.72)";
            ctx.roundRect(x + 2, y + varied * rise * 0.55 + 3, size, size, radius);
            ctx.fill();
            const step = Math.min(COLOR_STEPS - 1, Math.round(varied * (COLOR_STEPS - 1)));
            ctx.beginPath();
            ctx.fillStyle = COLOR_LUT[step];
            ctx.roundRect(x, y, size, size, radius);
            ctx.fill();
          }
        }
      };

      paintBroken(0.08, 0.42);
      paintBroken(0.42, 1.01);
    };

    draw(performance.now());
    if (!reduced) {
      const loop = (now: number) => {
        if (!running) return;
        draw(now);
        raf = window.requestAnimationFrame(loop);
      };
      raf = window.requestAnimationFrame(loop);
    }

    const onVisibility = () => {
      if (document.hidden) {
        running = false;
        window.cancelAnimationFrame(raf);
        return;
      }
      if (running || reduced) return;
      running = true;
      raf = window.requestAnimationFrame(function loop(now: number) {
        if (!running) return;
        draw(now);
        raf = window.requestAnimationFrame(loop);
      });
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      running = false;
      window.cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [active]);

  return <canvas ref={canvasRef} className="map-snap-loader__canvas" aria-hidden />;
}
