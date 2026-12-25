'use client';
import { useEffect, useRef, useState } from 'react';
import { SCENES, isTall } from './scenes';
import { FRAG, VERT } from './shaders';
import './christmas.css';

const OVER = 1.05; // drawn a little larger than the screen, so there's picture to spare when the camera moves
const ZOOM = 5.5; // how far it goes in through the window
const FOCUS = 0.35; // how near the part is that stays put while the camera moves (the same as in the shader)
export const MOVE = { in: 2700, out: 3200 };

// the part of the picture on the screen: its middle and its size, in parts of the picture
function framing(shot, w, h) {
  const scale = Math.max(w / shot.size[0], h / shot.size[1]) * OVER;
  const span = [w / (shot.size[0] * scale), h / (shot.size[1] * scale)];
  return { span, mid: span.map((s, i) => shot.focus[i] * (1 - s) + s / 2) };
}

const load = (src) => { const img = new Image(); img.src = src; return img.decode().then(() => img); };
// the next scene's pictures, fetched before they're needed
export function preload(name) {
  const s = SCENES[name][isTall(window.innerWidth, window.innerHeight) ? 'tall' : 'wide'];
  load(s.src).catch(() => {});
  load(s.map).catch(() => {});
}

function start(gl, photo, map) {
  const program = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, text);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
    gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'program');
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(p);
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  const two = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  [photo, map].forEach((img, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (two && i === 0) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, two && i === 0 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  });
  const where = {};
  const u = (name) => (where[name] ??= gl.getUniformLocation(program, name));
  gl.uniform1i(u('photo'), 0);
  gl.uniform1i(u('map'), 1);
  return u;
}

// A photograph that moves like film: the camera drifts through its depth, branches sway, lights twinkle, the fire burns.
// Without WebGL (or with reduced motion on) it's the photograph itself, still.
// scene: night | room · on: the lights (a room) · move: 'in' through the window, or 'out' of it · paused: something covers it
// children: stands in the picture at the scene's `gift` place, and moves with it
export default function LivePhoto({ scene, on = true, move = null, paused = false, children = null }) {
  const root = useRef(null);
  const pin = useRef(null);
  const [tall, setTall] = useState(() => isTall(window.innerWidth, window.innerHeight));
  const [live, setLive] = useState(false);
  const [lost, setLost] = useState(0);
  const now = useRef({});
  now.current = { on, paused };
  const wake = useRef(() => {});
  const moved = useRef({ move: null, at: 0 });
  if (moved.current.move !== move) moved.current = { move, at: 0 };
  const shot = SCENES[scene][tall ? 'tall' : 'wide'];

  useEffect(() => { wake.current(); }, [on, paused, move]);
  useEffect(() => {
    const el = root.current;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let gl = null;
    let u = null;
    let canvas = null;
    let gone = false;
    let raf = 0;
    let last = 0;
    let time = 20;
    let lights = now.current.on && scene === 'room' ? 1 : 0;
    let w = 1;
    let h = 1;
    let frame = framing(shot, 1, 1);
    let sharp = 1; // of the screen's own sharpness: less on a phone that can't keep up
    let fine = 1;
    let slow = [];

    const size = () => {
      w = el.clientWidth || 1;
      h = el.clientHeight || 1;
      setTall(isTall(w, h));
      frame = framing(shot, w, h);
      el.style.setProperty('--fx', `${shot.focus[0] * 100}%`);
      el.style.setProperty('--fy', `${shot.focus[1] * 100}%`);
      el.style.setProperty('--wx', `${((shot.window[0] - frame.mid[0]) / frame.span[0] + 0.5) * 100}%`);
      el.style.setProperty('--wy', `${((shot.window[1] - frame.mid[1]) / frame.span[1] + 0.5) * 100}%`);
      if (canvas) {
        const d = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(3.4e6 / (w * h))) * sharp;
        canvas.width = Math.max(1, Math.round(w * d));
        canvas.height = Math.max(1, Math.round(h * d));
        gl.viewport(0, 0, canvas.width, canvas.height);
      }
      place([0, 0, 0]);
    };
    // the present stands in the picture, clear of the buttons under it
    const place = (cam) => {
      if (!pin.current || !shot.gift) return;
      const g = shot.gift;
      const near = 0.85 - FOCUS;
      const x = ((g.x - cam[0] * near - frame.mid[0]) / frame.span[0] + 0.5) * w;
      const foot = Math.min(((g.y - frame.mid[1]) / frame.span[1] + 0.5) * h, h - (w <= 640 ? 134 : 84));
      pin.current.style.height = `${(g.h / frame.span[1]) * h}px`;
      pin.current.style.transform = `translate(${x}px, ${foot - ((cam[1] * near) / frame.span[1]) * h}px) translate(-50%, -100%)`;
    };
    const draw = (t) => {
      const dt = Math.min(0.05, (t - (last || t)) / 1000);
      time += dt;
      const target = now.current.on ? 1 : 0;
      lights += Math.sign(target - lights) * Math.min(Math.abs(target - lights), dt / 1.7);
      const m = moved.current;
      if (m.move && !m.at) m.at = t;
      const k = m.move ? Math.min(1, (t - m.at) / MOVE[m.move]) : 0;
      const into = m.move === 'in' ? k * k * (1.6 - 0.6 * k) : m.move === 'out' ? (1 - k) ** 3 : 0;
      const zoom = ZOOM ** into;
      const p = (1 - 1 / zoom) / (1 - 1 / ZOOM);
      const far = scene === 'room' ? 0.7 : 1;
      const cam = [0.021 * far * Math.sin(time * 0.24), 0.009 * far * Math.sin(time * 0.17 + 1), 0.05 * far * Math.sin(time * 0.13 + 2)];
      gl.uniform2f(u('res'), canvas.width, canvas.height);
      gl.uniform2f(u('mid'), frame.mid[0] + (shot.window[0] - frame.mid[0]) * p, frame.mid[1] + (shot.window[1] - frame.mid[1]) * p);
      gl.uniform2f(u('span'), ...frame.span);
      gl.uniform3f(u('cam'), cam[0] / zoom, cam[1] / zoom, cam[2]);
      gl.uniform4f(u('fire'), ...(shot.fire || [0, 0, 1, 1]));
      gl.uniform1f(u('t'), time);
      gl.uniform1f(u('zoom'), zoom);
      gl.uniform1f(u('into'), into);
      gl.uniform1f(u('on'), lights);
      gl.uniform1f(u('room'), scene === 'room' ? 1 : 0);
      gl.uniform1f(u('aspect'), shot.size[0] / shot.size[1]);
      gl.uniform1f(u('fine'), fine);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      place(cam);
      // not keeping up: a softer picture first, then no mist
      if (last) slow.push(t - last);
      if (slow.length >= 45) {
        const usual = slow.sort((a, b) => a - b)[22];
        slow = [];
        if (usual > 24 && sharp > 0.45) { sharp *= 0.78; size(); } else if (usual > 24) fine = 0;
      }
      last = t;
    };
    const loop = (t) => { draw(t); raf = requestAnimationFrame(loop); };
    const run = () => {
      cancelAnimationFrame(raf);
      last = 0;
      slow = [];
      if (gl && !document.hidden && !now.current.paused) raf = requestAnimationFrame(loop);
    };
    wake.current = run;

    const ro = new ResizeObserver(size);
    ro.observe(el);
    size();
    document.addEventListener('visibilitychange', run);
    if (!still) {
      Promise.all([load(shot.src), load(shot.map)]).then(([photo, map]) => {
        if (gone) return;
        canvas = document.createElement('canvas'); // a new one each time: a canvas can't be used again once it's let go
        canvas.setAttribute('aria-hidden', 'true');
        const how = { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' };
        gl = canvas.getContext('webgl2', how) || canvas.getContext('webgl', how);
        if (!gl) return;
        try { u = start(gl, photo, map); } catch (err) { console.warn('Christmas: still pictures only.', err); gl = null; return; }
        // the phone took the graphics back: start again when it's in view
        canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (gone) return; cancelAnimationFrame(raf); gl = null; setLive(false); setTimeout(() => !gone && setLost((n) => (n < 3 ? n + 1 : n)), 1200); });
        el.insertBefore(canvas, el.querySelector('.xm-pin'));
        size();
        run();
        setLive(true);
      }).catch(() => {});
    }
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener('visibilitychange', run);
      wake.current = () => {};
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      canvas?.remove();
      setLive(false);
    };
  }, [shot, scene, lost]);

  return (
    <div ref={root} className={`xm-photo ${scene} ${live ? 'live' : ''} ${on ? 'on' : 'off'} ${move ? `go-${move}` : ''}`}>
      <img src={shot.src} alt="" draggable={false} onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
      {children && <div className="xm-pin" ref={pin}>{children}</div>}
    </div>
  );
}
