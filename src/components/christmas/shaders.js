// How a photograph is brought to life, for every pixel of every frame. See LivePhoto for what each uniform is.
export const VERT = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';

export const FRAG = `
precision highp float;
uniform sampler2D photo, map;
uniform vec2 res, mid, span;
uniform vec3 cam;
uniform vec4 fire;
uniform float t, zoom, into, on, room, aspect, fine;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
}
float fbm(vec2 p) { return noise(p) * .53 + noise(p * 2.03 + 7.1) * .29 + noise(p * 4.1 + 3.7) * .18; }

// flames: x across the opening, y up from its floor
vec3 flames(vec2 p, float tt) {
  float x = p.x - .5;
  x += (noise(vec2(p.y * 3. - tt * 1.6, 1.7)) - .5) * .22 * p.y;
  float tongue = noise(vec2(x * 7. + 3., tt * .9)) * .55 + noise(vec2(x * 15., tt * 1.7 + 9.)) * .25;
  float top = (.3 + tongue) * (1. - smoothstep(.12, .42, abs(x)));
  float n = fbm(vec2(x * 8., p.y * 3.4 - tt * 2.3));
  float body = 1. - p.y / max(top, .001);
  float v = smoothstep(.0, .75, body + (n - .5) * 1.15) * step(.001, top) * smoothstep(.45, .3, abs(x));
  vec3 c = mix(vec3(.75, .09, .01), vec3(1., .42, .06), smoothstep(.1, .55, v));
  c = mix(c, vec3(1., .85, .45), smoothstep(.6, 1., v * (1.15 - p.y * .5)));
  return c * v * mix(.45, 1.1, smoothstep(0., .3, p.y));
}

void main() {
  vec2 s = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y) / res;
  vec2 uv = mid + (s - .5) * span / zoom;
  // the camera moves: what's near moves further than what's far
  vec2 shift = cam.xy + (uv - mid) * cam.z;
  vec2 u = uv;
  for (int i = 0; i < 4; i++) u = uv + shift * (texture2D(map, u).r - .35);
  vec3 m = texture2D(map, u).rgb;

  float sky = (1. - room) * smoothstep(.82, 1., m.b);
  if (room < .5) {
    float sway = 1. - abs(2. * m.b - 1.);
    float gust = .55 + .45 * sin(t * .23);
    u.x += sway * gust * (.0011 * sin(t * .9 + u.y * 9. + u.x * 5.) + .0007 * sin(t * 2.1 + u.y * 31. + u.x * 23.));
    u.y += sway * gust * .0005 * sin(t * 1.4 + u.x * 27.);
    u += sky * .012 * (vec2(noise(u * 3. + t * .06), noise(u * 3. - t * .05 + 9.)) - .5);
  }
  vec3 col = texture2D(photo, u, -.5).rgb;

  if (room < .5) {
    // windows and lamps breathe a little
    col += col * m.g * (.05 + .22 * (noise(vec2(t * 1.7, floor(u.x * 9.))) - .5));
    // stars
    vec2 g = u * vec2(aspect, 1.) * 46.;
    vec2 cell = floor(g);
    float h = hash(cell);
    vec2 at = vec2(hash(cell + 3.1), hash(cell + 7.7)) * .7 + .15;
    float star = step(.66, h) * smoothstep(.055 + h * .03, 0., length(fract(g) - at));
    col += sky * star * vec3(.8, .88, 1.) * (.35 + .55 * sin(t * (.8 + h * 2.) + h * 60.) * .5 + .27);
    // mist lying between the trees
    if (fine > .5) {
      float mist = fbm(vec2(u.x * 3.2 - t * .025, u.y * 7. + t * .008));
      float band = smoothstep(.36, .62, u.y) * smoothstep(1., .72, u.y);
      col += vec3(.42, .52, .68) * band * (1. - m.r) * smoothstep(.42, .8, mist) * .17;
    }
  } else {
    float g = clamp(m.g, 0., 1.);
    float amb = smoothstep(0., 1., on);
    // each bulb in its turn: from the foot of the tree up, and off again from the top
    float turn = smoothstep(1. - u.y, 1.2 - u.y, on * 1.2);
    float tw = .74 + .36 * sin(t * 1.9 + noise(u * vec2(aspect, 1.) * 38.) * 26.);
    vec3 lit = col * mix(vec3(1.), mix(vec3(.86, .62, .3), vec3(1.08, 1.04, .96), clamp((tw - .38) / .72, 0., 1.)), g);
    vec3 plain = min(col, vec3(.5)) * mix(1., .3, g);
    float l = dot(plain, vec3(.3, .59, .11));
    vec3 dark = mix(vec3(l), plain, .7) * vec3(.2, .22, .32);
    vec3 full = col;
    col = mix(dark, lit, mix(amb, turn, g));
    // the fire, and its light over the room
    vec2 c = fire.xy + fire.zw * vec2(.5, .75);
    float far = length((u - c) * vec2(aspect, 1.));
    float flick = .74 + .34 * noise(vec2(t * 3.1, 4.)) + .16 * noise(vec2(t * 8.3, 1.));
    col += min(full, vec3(.6)) * vec3(1.1, .56, .24) * exp(-far * far * 5.) * flick * mix(1.25, .38, amb);
    if (m.b > .01) {
      vec2 p = vec2((u.x - fire.x) / fire.z, 1. - (u.y - fire.y) / fire.w);
      float px = fire.z * aspect / fire.w;
      vec3 f = flames(vec2(.5 + (p.x - .5) * clamp(px, .6, 1.25), p.y), t);
      f += vec3(1., .3, .06) * smoothstep(.2, 0., p.y) * smoothstep(.5, .25, abs(p.x - .5)) * (.12 + .3 * noise(vec2(p.x * 22., t * .7)));
      f += vec3(.32, .1, .02) * flick * smoothstep(1.1, 0., p.y) * .5;
      // sparks
      vec2 q = vec2(p.x * 9. + sin(t + p.y * 6.) * .25, p.y * 5. - t * 1.3);
      vec2 qc = floor(q);
      float qh = hash(qc);
      f += vec3(1., .6, .2) * step(.8, qh) * smoothstep(.09, .0, length(fract(q) - vec2(.3 + qh * .4, .5))) * smoothstep(1., .3, p.y);
      col += f * m.b * (1. - .5 * dot(col, vec3(.333)));
    }
  }

  // the lens: darker corners, a little film grain
  vec2 e = s - .5;
  col *= 1. - dot(e, e) * .62;
  col += (hash(s * res + fract(t) * 91.) - .5) * .022;
  // through the window, into its light
  col = mix(col, vec3(1., .776, .431), smoothstep(.6, 1., into));
  gl_FragColor = vec4(col, 1.);
}`;
