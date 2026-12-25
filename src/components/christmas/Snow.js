'use client';
import { useEffect, useRef } from 'react';

// one soft flake, drawn once and used for all of them. blur: how far out of focus it is
function flake(blur, color) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, `rgb(${color} / ${blur ? 0.5 : 1})`);
  g.addColorStop(blur ? 0.6 : 0.35, `rgb(${color} / ${blur ? 0.36 : 0.8})`);
  g.addColorStop(1, `rgb(${color} / 0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return c;
}

// Snow falling over whatever it's laid on: small far away, larger nearer, blown a little by the wind.
// close: only a few big ones right before the lens, out of focus · dust: specks floating in a lit room instead
// It stops while the app is hidden, and is still with reduced motion on.
export default function Snow({ count = 120, speed = 1, close = false, dust = false, className = 'xm-snow' }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c.getContext('2d');
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const sprite = flake(close, dust ? '255 214 150' : '255 255 255');
    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;
    let time = Math.random() * 60;
    const few = window.innerWidth < 700 ? 0.65 : 1;
    const flakes = Array.from({ length: Math.round(count * few) }, () => {
      const z = Math.random() ** 1.9; // most are far away: small and slow
      const one = { x: Math.random(), y: Math.random(), z, sway: Math.random() * 6.3, k: 0.4 + Math.random() * 0.8 };
      if (close) return { ...one, r: 9 + z * 17, v: 95 + z * 80, a: 0.2 + Math.random() * 0.2 };
      if (dust) return { ...one, r: 0.9 + z * 1.6, v: -3 - z * 7, a: 0.12 + z * 0.3 };
      return { ...one, r: 1 + z * 4, v: 20 + z * 62, a: 0.4 + z * 0.5 };
    });
    const draw = (dt) => {
      ctx.clearRect(0, 0, w, h);
      time += dt;
      const wind = dust ? 2 : 9 + 13 * Math.sin(time * 0.19) + 6 * Math.sin(time * 0.53);
      for (const f of flakes) {
        f.sway += dt * f.k;
        f.y += (f.v * speed * dt) / h;
        f.x += (wind * (0.3 + f.z) * dt) / w;
        if (f.y > 1.06 || f.y < -0.06) { f.y = f.v > 0 ? -0.05 : 1.05; f.x = Math.random(); }
        if (f.x > 1.05) f.x = -0.04; else if (f.x < -0.05) f.x = 1.04;
        ctx.globalAlpha = dust ? f.a * (0.55 + 0.45 * Math.sin(f.sway * 2)) : f.a;
        ctx.drawImage(sprite, f.x * w + Math.sin(f.sway) * 10 * f.k - f.r, f.y * h - f.r, f.r * 2, f.r * 2);
      }
    };
    const loop = (t) => {
      draw(Math.min(0.05, (t - (last || t)) / 1000));
      last = t;
      raf = requestAnimationFrame(loop);
    };
    const size = () => {
      const d = Math.min(2, window.devicePixelRatio || 1);
      w = c.clientWidth || 1;
      h = c.clientHeight || 1;
      c.width = w * d;
      c.height = h * d;
      ctx.setTransform(d, 0, 0, d, 0, 0);
      draw(0);
    };
    const run = () => {
      cancelAnimationFrame(raf);
      last = 0;
      if (!still && !document.hidden) raf = requestAnimationFrame(loop);
    };
    const ro = new ResizeObserver(size);
    ro.observe(c);
    size();
    run();
    document.addEventListener('visibilitychange', run);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', run); };
  }, [count, speed, close, dust]);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
