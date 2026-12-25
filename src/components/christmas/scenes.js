// The photographs, and where things are in them: everything is in parts of the picture (0 to 1, from the top left).
// Made by scripts/christmas-photos.mjs, which also writes each one's map (what's near, what's lit, what moves).
// size: in pixels · focus: the part that stays in view when the screen crops it · window: where the view goes in
// fire: the fireplace's opening, x y w h · gift: where the present stands (the middle of its foot), and its height
const at = (name) => ({ src: `/christmas/${name}.webp`, map: `/christmas/${name}-map.webp` });

export const SCENES = {
  night: {
    tall: { ...at('night-tall'), size: [1440, 1920], focus: [0.48, 0.8], window: [0.481, 0.6] },
    wide: { ...at('night-wide'), size: [2560, 1707], focus: [0.42, 0.3], window: [0.42, 0.637] },
  },
  room: {
    tall: { ...at('room-tall'), size: [1440, 1920], focus: [0.52, 0.95], window: [0.5, 0.5], fire: [0.603, 0.66, 0.257, 0.142], gift: { x: 0.47, y: 0.9, h: 0.125 } },
    wide: { ...at('room-wide'), size: [2560, 1707], focus: [0.5, 0.8], window: [0.5, 0.5], fire: [0.03, 0.47, 0.206, 0.35], gift: { x: 0.505, y: 0.965, h: 0.215 } },
  },
};
export const isTall = (w, h) => w < h * 0.92;
