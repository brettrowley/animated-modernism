// The floor along the gallery wall. It's drawn on its own, before the
// paintings have loaded, so the room is there from the start.
//
// Grain only, no boards: the woodcut's fibres running along the wall, finer
// and closer together into the distance. The floor is cut into many thin
// bands, each with its own grain at its own scale, growing steadily towards
// the viewer, so the change in scale is gradual and no band shows.
//
// One long stretch is drawn, then repeated for as far as the wall runs, so the
// floor looks the same before and after its full length is known.

import { grain } from '../engine/grain.js';

const FLOOR = {
  stretch: 2000, // px
  bands: 14,
  growth: 1.12,  // each band this much deeper than the one behind it
  seed: 1930,
  fibre: '#4A4242',
};

const SVG_NS = 'http://www.w3.org/2000/svg';
const el = (name, attrs) => {
  const node = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};

const floor = document.querySelector('.floor');
let svg = null;
let drawnHeight = 0;
let stretches = 0;

// Lays the floor `width` along the wall. Only a new height redraws it.
export function layFloor(width) {
  const height = floor.clientHeight;
  if (!height) return;
  if (height !== drawnHeight) {
    drawnHeight = height;
    stretches = 1;
    svg = el('svg', {});
    svg.append(stretch(height));
    floor.replaceChildren(svg);
  }
  svg.setAttribute('width', width);
  svg.setAttribute('height', height);
  for (; stretches * FLOOR.stretch < width; stretches++) {
    svg.append(el('use', { href: '#floor-stretch', x: stretches * FLOOR.stretch }));
  }
}

function stretch(height) {
  const width = FLOOR.stretch;
  const whole = el('g', { id: 'floor-stretch', fill: 'none', stroke: FLOOR.fibre, 'stroke-linecap': 'round' });
  const total = Array.from({ length: FLOOR.bands }, (_, i) => FLOOR.growth ** i).reduce((a, b) => a + b);
  const unit = height / total;
  let y = 0;
  for (let b = 0; b < FLOOR.bands; b++) {
    const depth = unit * FLOOR.growth ** b;
    // The grain's scale: how near this band is. Distant fibres still need to
    // be a pixel or so apart, or they'd merge into a flat tone.
    const s = Math.max((y + depth / 2) / height, 0.12) * height / 60;
    // Fibres run on past the stretch's ends, into the next, so no join shows.
    const clip = el('clipPath', { id: `floor-band-${b}` });
    clip.append(el('rect', { x: -width, y: y.toFixed(2), width: width * 3, height: (depth + 0.5).toFixed(2) }));
    const band = el('g', { 'clip-path': `url(#floor-band-${b})` });
    const inner = el('g', { transform: `translate(0 ${(y - 6).toFixed(2)})` });
    for (const { d, width: w, opacity } of grain({ width, height: depth + 12 }, {
      seed: FLOOR.seed + b,
      pitch: [2.4 * s, 0.8 * s],
      tilt: 0,
      wave: [[1.6 * s, 900 * s, 260 * s], [0.7 * s, 260 * s, 700 * s]],
      dash: [30 * s, 1.0],
      gap: [12 * s, 1.0],
      density: [[1, 1], [1, 1]],
      tiers: [[0.35 * s, 0.14], [0.6 * s, 0.22], [0.95 * s, 0.32]],
    })) {
      inner.append(el('path', { d, 'stroke-width': w.toFixed(2), 'stroke-opacity': opacity }));
    }
    band.append(inner);
    whole.append(clip, band);
    y += depth;
  }
  return whole;
}

layFloor(innerWidth);
