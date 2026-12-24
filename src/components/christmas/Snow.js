'use client';
import { useEffect, useRef } from 'react';

// Snow falling over whatever it's laid on. It stops while the app is hidden, and is still with reduced motion on.
export default function Snow({ count = 120, speed = 1, className = 'xm-snow' }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c.getContext('2d');
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;
    const flakes = Array.from({ length: count }, () => {
      const z = Math.random() ** 1.6; // most are far away: small and slow
      return { x: Math.random(), y: Math.random(), r: 0.7 + z * 2.6, v: 18 + z * 46, a: 0.35 + z * 0.55, sway: Math.random() * 6.3, k: 0.4 + Math.random() * 0.8 };
    });
    const draw = (dt) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#fff';
      for (const f of flakes) {
        f.sway += dt * f.k;
        f.y += (f.v * speed * dt) / h;
        if (f.y > 1.03) { f.y = -0.03; f.x = Math.random(); }
        ctx.globalAlpha = f.a;
        ctx.beginPath();
        ctx.arc(f.x * w + Math.sin(f.sway) * 10 * f.k, f.y * h, f.r, 0, 6.3);
        ctx.fill();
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
  }, [count, speed]);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
