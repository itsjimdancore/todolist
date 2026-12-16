'use client';
import { useLayoutEffect, useRef, useState } from 'react';

// Scales a fixed-size illustration (w × h) down to fit the box it sits in, and never up.
export function useFit(w, h) {
  const ref = useRef(null);
  const [s, setS] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => setS(Math.min(1, el.clientWidth / w, el.clientHeight / h));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [w, h]);
  return [ref, s];
}
