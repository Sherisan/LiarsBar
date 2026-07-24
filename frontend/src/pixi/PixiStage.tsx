import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { Application, Container, Graphics } from 'pixi.js';

export interface PixiHandle {
  burst: (nx?: number, ny?: number) => void; // nx,ny in 0..1 normalised stage coords
}

interface Ambient { g: Graphics; vx: number; vy: number }
interface Spark { g: Graphics; vx: number; vy: number; life: number }

// A WebGL effects layer rendered behind the table: a drifting violet/magenta
// bokeh field plus a particle burst emitter fired on gunshots. Fully defensive —
// if WebGL/init fails, it simply renders nothing and the DOM game still works.
export const PixiStage = forwardRef<PixiHandle, { className?: string }>(function PixiStage({ className }, ref) {
  const hostRef = useRef<HTMLDivElement>(null);
  const burstFn = useRef<(nx?: number, ny?: number) => void>(() => {});

  useImperativeHandle(ref, () => ({ burst: (nx, ny) => burstFn.current(nx, ny) }), []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let destroyed = false;
    const app = new Application();
    const sparks: Spark[] = [];

    app.init({ resizeTo: host, backgroundAlpha: 0, antialias: true, autoDensity: true, resolution: Math.min(2, window.devicePixelRatio || 1) })
      .then(() => {
        if (destroyed) { safeDestroy(app); return; }
        host.appendChild(app.canvas);

        const ambientLayer = new Container();
        const sparkLayer = new Container();
        app.stage.addChild(ambientLayer, sparkLayer);

        const ambient: Ambient[] = [];
        const colors = [0xb14aff, 0xff4d9d, 0x7a3cff];
        for (let i = 0; i < 30; i++) {
          const r = 8 + Math.random() * 30;
          const g = new Graphics().circle(0, 0, r).fill({ color: colors[i % colors.length], alpha: 0.05 });
          g.x = Math.random() * app.screen.width;
          g.y = Math.random() * app.screen.height;
          ambientLayer.addChild(g);
          ambient.push({ g, vx: (Math.random() - 0.5) * 0.18, vy: (Math.random() - 0.5) * 0.18 });
        }

        burstFn.current = (nx = 0.5, ny = 0.5) => {
          const x = nx * app.screen.width;
          const y = ny * app.screen.height;
          for (let i = 0; i < 30; i++) {
            const g = new Graphics().circle(0, 0, 1.5 + Math.random() * 3).fill({ color: i % 4 === 0 ? 0xffffff : 0xffcf6b, alpha: 1 });
            g.x = x; g.y = y;
            sparkLayer.addChild(g);
            const a = Math.random() * Math.PI * 2;
            const sp = 2 + Math.random() * 6;
            sparks.push({ g, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1 });
          }
        };

        app.ticker.add(() => {
          const w = app.screen.width, h = app.screen.height;
          for (const p of ambient) {
            p.g.x += p.vx; p.g.y += p.vy;
            if (p.g.x < -50) p.g.x = w + 50; else if (p.g.x > w + 50) p.g.x = -50;
            if (p.g.y < -50) p.g.y = h + 50; else if (p.g.y > h + 50) p.g.y = -50;
          }
          for (let i = sparks.length - 1; i >= 0; i--) {
            const p = sparks[i];
            p.g.x += p.vx; p.g.y += p.vy; p.vy += 0.07; p.life -= 0.028;
            p.g.alpha = Math.max(0, p.life);
            if (p.life <= 0) { sparkLayer.removeChild(p.g); p.g.destroy(); sparks.splice(i, 1); }
          }
        });
      })
      .catch(() => { /* WebGL unavailable — silently no-op */ });

    return () => { destroyed = true; safeDestroy(app); };
  }, []);

  return <div ref={hostRef} className={className} aria-hidden="true" />;
});

function safeDestroy(app: Application) {
  try { app.destroy(true, { children: true }); } catch { /* not yet initialised */ }
}
