// The gallery: the paintings hang along one wall, which moves sideways one
// painting at a time, by the arrows, the arrow keys, a swipe, or clicking a
// neighbour. It doesn't scroll by hand, so it always rests with a painting in
// the middle (or at the introduction).
//
// The paintings are spaced so that only one is ever fully in view: its
// neighbours show in part at each edge, under an arrow, to invite the next
// step. Clicking a neighbour or its arrow brings it to the middle, as do the
// arrow keys; clicking the painting in the middle, or pressing Enter, brings
// it close (site/focus.js).
//
// Every painting hangs finished. The first time the wall brings one to the
// middle, it fades to its bare ground on the way; once it lands its light comes
// on, and it plays.
// After that it stays finished; its replay button fades and plays it again.

import { render } from '../engine/render.js';
import { createAnimation, twinIds, clipIds } from '../engine/motion.js';
import { random } from '../engine/grain.js';
import * as focus from './focus.js';
import { layFloor } from './floor.js';
import { DETAILS } from './paintings.js';
import './rulebook.js';

// The paintings on the wall, left to right. Each one's focused view is at
// `#<name>`, so the back button closes it.
const PAINTINGS = ['a-ii', 'nagy2', 'nagy3', 'nagy4', 'malevich', 'bayer', 'albers', 'kandinsky1'];
const href = scene => `#${scene}`;

// Seeds the wall labels' ruled lines: one that gives the wall a good mix of
// two, three and four lines.
const PLACARD_SALT = 25;

// Paintings that come into view together start this many ms apart.
const STAGGER = 450;

// The fade to a bare canvas before a painting plays. On the way to the middle
// it runs between these fractions of the wall's move, so it's done on arrival;
// in place, as for a replay, it takes this many ms.
const FADE = { from: 0.45, to: 0.85, inPlace: 250 };

// How long the bare canvas then rests in the middle, in ms. Its light comes on
// in the first half of that (gallery.css), leading the eye down to it; the rest
// is stillness, so the eye has settled before anything moves.
const LINGER = 800;

// Moving from one painting to the next takes this long, in seconds; further
// moves take a little longer, up to MOVE_MAX.
const MOVE = 1.1;
const MOVE_MAX = 2.2;

// How much of a neighbouring painting shows at the edge of the screen, as a
// fraction of its width.
const PEEK = 0.45;

// How far a finger must travel sideways, in px, for it to be a swipe.
const SWIPE = 32;

// Arriving: the room and the introduction are there at once. After a pause the
// first painting slides in and the Rulebook comes up, then the controls fade
// in once those have landed. Times in ms, the pause counted from the page's
// start; the rest from the end of the pause.
const ARRIVE = { pause: 700, slide: 1000, rulebook: 180, controls: 950, fade: 500 };
const LANDING = 'cubic-bezier(0.16, 0.8, 0.3, 1)'; // arrivals only slow down (rule 3.11)

const gallery = document.querySelector('.gallery');
const track = document.querySelector('.track');
const intro = document.querySelector('.intro');
const restart = document.querySelector('.restart');
const stepBackward = document.querySelector('.step-back');
const stepForward = document.querySelector('.step-on');
const keys = document.querySelector('.keys');
const map = document.querySelector('.sheet'); // the Rulebook, lying on the floor

const REPLAY_ICON = `<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor"
  stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
  <path d="M13.5 8a5.5 5.5 0 1 1-1.8-4.07"/><path d="M12.2 1.6v2.8H9.4"/></svg>`;
const INSPECT_ICON = `<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor"
  stroke-width="1.6" stroke-linecap="round"><circle cx="6.8" cy="6.8" r="4.6"/><path d="m10.3 10.3 4 4"/></svg>`;

// A painting whose file doesn't arrive is tried once more, under a new address
// since a browser may remember the failure. If that fails too, it's left off
// the wall and the rest hang without it.
async function fetchScene(name) {
  const file = `../scenes/${name}.js`;
  try {
    return (await import(file).catch(() => import(`${file}?again`))).default;
  } catch (error) {
    console.warn(`${name} couldn't be loaded, so it isn't on the wall.`, error);
    return null;
  }
}
const scenes = await Promise.all(PAINTINGS.map(fetchScene));

const pieces = PAINTINGS.flatMap((name, i) => (scenes[i] ? [hang(name, scenes[i])] : []));

// ---------------------------------------------------------------------------
// Hanging the paintings

// A wall label's "text": two to four ruled lines of uneven length, the first
// darker, like a title. Seeded by the painting's name, so each label is its
// own but never changes between visits (PLACARD_SALT, above).
function placardLines(name) {
  const rand = random([...(name + PLACARD_SALT)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261));
  const count = 2 + Math.floor(rand() * 3);
  return Array.from({ length: count }, (_, i) => {
    const width = i === 0 ? 62 + rand() * 30 : 34 + rand() * 50;
    return `<i style="width: ${width.toFixed(0)}%"></i>`;
  }).join('');
}

function hang(name, scene) {
  const { width, height } = scene.viewBox;

  const bay = document.createElement('figure');
  bay.className = 'bay';
  bay.style.setProperty('--ar', `${width} / ${height}`);
  bay.innerHTML = `
    <div class="hang">
      <div class="lamp" aria-hidden="true"><span class="cone"></span><span class="cone-grain"></span></div>
      <a class="frame" href="${href(name)}"><span class="placard" aria-hidden="true">${placardLines(name)}</span></a>
    </div>
    <div class="actions">
      <button type="button" class="replay">${REPLAY_ICON}<span>Replay</span></button>
      <button type="button" class="inspect">${INSPECT_ICON}<span>Inspect</span></button>
    </div>`;

  const frame = bay.querySelector('.frame');
  // What a screen reader calls the painting: its real title where known.
  const details = DETAILS[name];
  const named = details?.title ? `${details.title} by ${details.artist}` : scene.title;
  frame.setAttribute('aria-label', `Open ${named}`);

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', details?.title ? `Reconstruction of ${named}` : scene.label);
  frame.prepend(svg);
  // Its bare ground, over the painting: clear, except as the painting fades.
  const cover = document.createElement('span');
  cover.className = 'cover';
  cover.style.background = scene.ground;
  svg.after(cover);
  track.append(bay);

  const { shapes } = render(svg, scene, {
    twins: twinIds(scene),
    clips: clipIds(scene),
    prefix: `${name}-`,
  });
  const animation = createAnimation(scene, shapes);
  animation.seek(animation.duration); // finished, until it plays

  const replay = bay.querySelector('.replay');
  replay.setAttribute('aria-label', `Replay ${named}`);

  const piece = { name, scene, bay, frame, svg, cover, fade: null, shapes, animation, played: false };
  replay.addEventListener('click', () => play(piece));

  // Inspect brings the painting close, first bringing it to the middle if
  // it's off to the side.
  const inspect = bay.querySelector('.inspect');
  inspect.setAttribute('aria-label', `Inspect ${named}`);
  inspect.addEventListener('click', () => {
    const index = pieces.indexOf(piece) + 1;
    if (Math.abs(gallery.scrollLeft - stops()[index]) > 2) {
      openOnArrival = piece;
      goTo(index);
    } else bringClose(piece);
  });

  // A painting off to the side comes to the middle; only the one in the
  // middle comes close.
  frame.addEventListener('click', event => {
    event.preventDefault();
    const index = pieces.indexOf(piece) + 1;
    if (Math.abs(gallery.scrollLeft - stops()[index]) > 2) goTo(index);
    else bringClose(piece);
  });
  return piece;
}

// Fades a painting to its bare ground, from however faded it is now.
function fadeOut(piece, { duration = FADE.inPlace, delay = 0 } = {}) {
  const from = getComputedStyle(piece.cover).opacity;
  piece.fade?.cancel();
  piece.fade = piece.cover.animate([{ opacity: from }, { opacity: 1 }], { duration, delay, easing: 'ease-in-out', fill: 'both' });
}

// Turned away from before it played: the painting comes back.
function fadeBack(piece) {
  const from = getComputedStyle(piece.cover).opacity;
  uncover(piece);
  if (!piece.played) light(piece, false);
  piece.cover.animate([{ opacity: from }, { opacity: 0 }], { duration: FADE.inPlace, easing: 'ease-in-out' });
}

function uncover(piece) {
  piece.fade?.cancel();
  piece.fade = null;
}

// The painting's light: on from its first run, or its first time close up.
const light = (piece, on = true) => piece.bay.classList.toggle('is-lit', on);

// Plays a painting once it has faded, starting that fade if need be, its light
// is on and the bare canvas has lingered.
function play(piece, { delay = 0, linger = 0 } = {}) {
  if (!piece.fade) fadeOut(piece, { delay });
  const { fade } = piece;
  fade.finished.then(() => {
    if (piece.fade === fade) light(piece);
    return new Promise(done => setTimeout(done, linger));
  }).then(() => {
    if (piece.fade !== fade) return; // turned away from, opened or replayed since
    piece.played = true;
    piece.animation.play({ from: 0, onFrame: time => { if (time >= piece.animation.duration) offerActions(piece); } });
    uncover(piece);
  }, () => {}); // cancelled
}

// Replay and Inspect appear once a painting has been seen: when it finishes
// its first run, or when it's opened close up.
const offerActions = (piece, offered = true) => piece.bay.classList.toggle('is-seen', offered);

// Plays, left to right, every painting fully in view that hasn't played yet.
// For a visitor who has asked for less motion, they simply stay finished.
const lessMotion = matchMedia('(prefers-reduced-motion: reduce)');
function playArrivals() {
  if (lessMotion.matches) return;
  const view = gallery.getBoundingClientRect();
  let delay = 0;
  for (const piece of pieces) {
    if (piece.played) continue;
    const art = piece.bay.querySelector('.frame').getBoundingClientRect();
    if (art.left >= view.left - 1 && art.right <= view.right + 1) {
      play(piece, { delay, linger: LINGER });
      delay += STAGGER;
    }
  }
}

// ---------------------------------------------------------------------------
// Moving along the wall

// Spaces the paintings so that, with any one in the middle, part of each
// neighbour shows at the edges, however wide the screen. Paintings differ in
// width, so a gap can't show the same amount on both sides of a pair: each gap
// is the larger painting's, so what shows is never less than `peek`, PEEK of
// the narrower one, and a wide painting beside a narrow one shows a little
// more. A small screen shows as much as fits.
function space() {
  if (!pieces.length) return;
  const view = gallery.clientWidth;
  // Never so close that a painting covers its neighbour's wall label.
  const placard = pieces[0].bay.querySelector('.placard');
  const least = placard.offsetWidth ? placard.offsetLeft + placard.offsetWidth - pieces[0].frame.offsetWidth + 24 : 24;
  const items = [intro, ...pieces.map(({ bay }) => bay)];
  const widths = items.map(item => item.offsetWidth);
  for (let i = 1; i < items.length; i++) {
    const peek = PEEK * (i === 1 ? widths[1] : Math.min(widths[i - 1], widths[i]));
    let gap = view / 2 - Math.max(widths[i - 1], widths[i]) / 2 - peek;
    if (i === 1) {
      // The introduction is wider than any painting, so hiding it behind the
      // first painting would push that painting out of sight: the first
      // painting peeks from the introduction, which fades once it's away.
      // A phone has no room for a faded sliver of text, so there it's hidden.
      gap = view < 720 ? view / 2 - widths[1] / 2 : view - peek - (intro.offsetLeft + widths[0]);
    }
    items[i].style.marginLeft = `${Math.max(gap, i === 1 ? 24 : least)}px`;
  }
  track.style.paddingRight = `${Math.max((view - widths.at(-1)) / 2, 0)}px`;

  // The arrows sit level with the paintings' middles or, on a phone, with the
  // buttons under them. Every painting hangs at the same height.
  const { bay, frame } = pieces[0];
  const actions = bay.querySelector('.actions');
  const root = document.documentElement.style;
  root.setProperty('--art-mid', `${frame.offsetParent.offsetTop + frame.offsetTop + frame.offsetHeight / 2}px`);
  root.setProperty('--actions-mid', `${actions.offsetTop + actions.offsetHeight / 2}px`);
}

// Shows an arrow only where there's a painting to step to, and the Enter hint
// only where there's one to inspect.
function markSteps(index) {
  stepBackward.classList.toggle('is-shown', index > 0);
  stepForward.classList.toggle('is-shown', index < pieces.length);
  keys.classList.toggle('at-painting', index > 0);
}

// Where the wall can come to rest: the introduction, then each painting,
// centred.
function stops() {
  const max = gallery.scrollWidth - gallery.clientWidth;
  const clamp = x => Math.min(Math.max(x, 0), max);
  return [intro, ...pieces.map(({ bay }) => bay)]
    .map(item => clamp(item.offsetLeft + item.offsetWidth / 2 - gallery.clientWidth / 2));
}

// Marks the painting in the middle, so only it lifts under the pointer.
function markCentred() {
  const at = stops();
  intro.classList.toggle('is-centred', Math.abs(gallery.scrollLeft - at[0]) <= 2);
  pieces.forEach((piece, i) => piece.frame.classList.toggle('is-centred', Math.abs(gallery.scrollLeft - at[i + 1]) <= 2));
}

function nearestStop(x = gallery.scrollLeft) {
  const all = stops();
  return all.reduce((best, s, i) => (Math.abs(s - x) < Math.abs(all[best] - x) ? i : best), 0);
}

// Where the wall is heading, while it moves, so repeated steps add up.
let heading = null;

// Moves the wall to a stop at an unhurried pace, easing out of rest and
// braking into it (rules 3.28 and 3.11), rather than the browser's quick
// smooth scroll.
let moving = null;
function goTo(index) {
  const all = stops();
  index = Math.min(Math.max(index, 0), all.length - 1);
  heading = index;
  markSteps(index);
  cancelAnimationFrame(moving);
  const from = gallery.scrollLeft;
  const to = all[index];
  const steps = Math.abs(to - from) / Math.max(gallery.clientWidth * 0.6, 1);
  const duration = Math.min(MOVE * (1 + 0.35 * Math.max(steps - 1, 0)), MOVE_MAX) * 1000;
  fadeOnTheWay(pieces[index - 1], duration);
  const start = performance.now();
  const tick = now => {
    const t = duration ? Math.min((now - start) / duration, 1) : 1;
    const eased = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
    gallery.scrollLeft = from + (to - from) * eased;
    if (t < 1) {
      moving = requestAnimationFrame(tick);
    } else {
      moving = null;
      settled();
    }
  };
  moving = requestAnimationFrame(tick);
}

// As the wall sets off for a painting that hasn't played, it starts to fade;
// any other that was fading comes back.
function fadeOnTheWay(next, duration) {
  for (const piece of pieces) if (piece !== next && piece.fade) fadeBack(piece);
  if (!next || next.played || next.fade || next === openOnArrival || lessMotion.matches) return;
  fadeOut(next, { delay: duration * FADE.from, duration: duration * (FADE.to - FADE.from) });
}

// Tab can reach a painting off to the side: the wall goes to it.
gallery.addEventListener('focusin', event => {
  if (!event.target.matches(':focus-visible')) return;
  const item = event.target.closest('.intro, .bay');
  if (!item) return;
  const index = pieces.findIndex(({ bay }) => bay === item) + 1; // 0: the introduction
  if (index !== (heading ?? nearestStop())) goTo(index);
});

// Nothing scrolls the wall by hand, but the browser still may, to show what
// Tab or a search of the page has found. It never stays between paintings.
let strayTimer = null;
gallery.addEventListener('scroll', () => {
  clearTimeout(strayTimer);
  if (moving) return;
  strayTimer = setTimeout(() => {
    if (moving || focus.isOpen()) return;
    const index = nearestStop();
    if (Math.abs(gallery.scrollLeft - stops()[index]) > 2) goTo(index);
  }, 120);
}, { passive: true });

// Keys step one painting at a time, taking the keyboard's focus along, so
// Enter inspects the painting they arrive at and Tab reaches its buttons.
let byKey = false;
const unmarkArrived = () => document.querySelector('.is-arrived')?.classList.remove('is-arrived');

// Presses the key drawn in the hint, so it's seen to answer.
function press(name) {
  const cap = keys.querySelector(`[data-key="${name}"]`);
  cap.classList.add('is-pressed');
  setTimeout(() => cap.classList.remove('is-pressed'), 180);
}

document.addEventListener('keydown', event => {
  if (event.key === 'Tab') unmarkArrived();
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (document.body.classList.contains('is-reading')) return; // the Rulebook is open
  if (focus.isOpen()) {
    if (event.key === 'Escape') stepBack();
    return;
  }
  if (event.target.closest?.('input, textarea, select')) return;
  const forward = ['ArrowRight', 'ArrowDown', 'PageDown'].includes(event.key) || (event.key === ' ' && !event.shiftKey);
  const back = ['ArrowLeft', 'ArrowUp', 'PageUp'].includes(event.key) || (event.key === ' ' && event.shiftKey);
  if (event.key === ' ' && event.target.closest?.('button')) return;
  // Enter while the wall is moving opens the painting it's heading for, not the
  // one just left, which still has the focus.
  if (event.key === 'Enter' && heading && (event.target.matches?.('.is-arrived') || !event.target.closest?.('button, a'))) {
    event.preventDefault();
    openOnArrival = pieces[heading - 1];
    if (openOnArrival.fade) fadeBack(openOnArrival);
    return;
  }
  if (event.key === 'Enter' && !event.target.closest?.('button, a')) {
    const piece = pieces.find(({ frame }) => frame.classList.contains('is-centred'));
    if (piece) bringClose(piece);
    return;
  }
  let index = null;
  const from = heading ?? nearestStop();
  if (forward) index = from + 1;
  else if (back) index = from - 1;
  else if (event.key === 'Home') index = 0;
  else if (event.key === 'End') index = Infinity;
  if (index === null) return;
  event.preventDefault();
  if (forward) press('on');
  else if (back) press('back');
  byKey = true;
  goTo(index);
});

stepBackward.addEventListener('click', () => goTo((heading ?? nearestStop()) - 1));
stepForward.addEventListener('click', () => goTo((heading ?? nearestStop()) + 1));
document.querySelector('.next').addEventListener('click', () => goTo((heading ?? nearestStop()) + 1));

// A swipe steps one painting, however long or fast it is: the wall sets off
// as soon as the swipe is plain, then ignores that finger until it lifts. It
// works across the floor too, though not once something is open over the wall.
let swipe = null;
document.addEventListener('touchstart', event => {
  const zoomed = (window.visualViewport?.scale ?? 1) > 1.01; // then a drag looks around
  const busy = focus.isOpen() || document.body.classList.contains('is-reading');
  const [touch] = event.touches;
  swipe = event.touches.length === 1 && !zoomed && !busy ? { x: touch.clientX, y: touch.clientY } : null;
}, { passive: true });
document.addEventListener('touchmove', event => {
  if (!swipe) return;
  const dx = event.touches[0].clientX - swipe.x;
  const dy = event.touches[0].clientY - swipe.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
  swipe = null;
  if (Math.abs(dx) < Math.abs(dy) * 1.2) return; // up or down
  const from = heading ?? nearestStop();
  const index = from + (dx < 0 ? 1 : -1);
  if (index >= 0 && index <= pieces.length) goTo(index);
}, { passive: true });
for (const end of ['touchend', 'touchcancel']) document.addEventListener(end, () => { swipe = null; }, { passive: true });

// A painting to bring close once the wall has brought it to the middle.
let openOnArrival = null;

function settled() {
  heading = null;
  markCentred();
  const here = nearestStop();
  markSteps(here);
  if (byKey) {
    byKey = false;
    const arrived = here ? pieces[here - 1].frame : intro.querySelector('.next');
    unmarkArrived();
    arrived.classList.add('is-arrived'); // no focus ring, until Tab is used
    arrived.focus({ preventScroll: true });
  }
  const arriving = openOnArrival;
  openOnArrival = null;
  if (arriving && arriving.frame.classList.contains('is-centred')) {
    bringClose(arriving);
    return;
  }
  playArrivals();
  // The way back to the start appears once you're past the first painting.
  const past = here >= 2 && !focus.isOpen();
  restart.classList.toggle('is-shown', past);
  restart.inert = !past;
}

// ---------------------------------------------------------------------------
// Bringing a painting close

function bringClose(piece, options) {
  uncover(piece);
  piece.played = true;
  light(piece);
  offerActions(piece);
  piece.animation.seek(piece.animation.duration); // close up, it starts out finished
  if (location.hash !== `#${piece.name}`) history.pushState({ focus: piece.name }, '', `#${piece.name}`);
  restart.classList.remove('is-shown');
  focus.open(piece, options);
}

// Back to the wall: through the browser's history when we came by it, so the
// back button and this one agree.
function stepBack() {
  if (history.state?.focus) history.back();
  else {
    history.replaceState(null, '', location.pathname + location.search);
    focus.close();
    settled();
  }
}
focus.onBack(stepBack);

addEventListener('popstate', () => {
  const name = location.hash.slice(1);
  const piece = pieces.find(p => p.name === name);
  if (piece && piece !== focus.openPiece()) {
    focus.close(); // another may be open, if the address was edited
    gallery.scrollLeft = stops()[pieces.indexOf(piece) + 1];
    settled();
    bringClose(piece);
  } else if (!piece && focus.isOpen()) {
    focus.close();
    settled();
  }
});

// Restart: back to the introduction, every painting ready to play again.
restart.addEventListener('click', () => {
  for (const piece of pieces) {
    uncover(piece);
    piece.played = false;
    light(piece, false);
    offerActions(piece, false);
    piece.animation.seek(piece.animation.duration);
  }
  restart.classList.remove('is-shown');
  goTo(0);
  intro.querySelector('.next').focus({ preventScroll: true });
});

// ---------------------------------------------------------------------------
// Layout

function layout() {
  // Mid-move, wait: settling now would cut the move short.
  if (moving) {
    resizeTimer = setTimeout(layout, 200);
    return;
  }
  const centred = nearestStop();
  space();
  layFloor(track.scrollWidth);
  gallery.scrollLeft = stops()[centred];
  settled();
}

// A new window size respaces the paintings, keeping the same one in the middle.
let resizeTimer = null;
let lastWidth = innerWidth;
let lastHeight = innerHeight;
addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (innerWidth === lastWidth && innerHeight === lastHeight) return;
    [lastWidth, lastHeight] = [innerWidth, innerHeight];
    layout();
  }, 200);
});

// Once the fonts are in, the layout is final.
await document.fonts.ready;
space();
layFloor(track.scrollWidth);
gallery.scrollLeft = 0; // a reload may bring back where the wall was
settled();

// Respace if any painting changes size for a reason other than the window,
// so the spacing never goes stale.
const sizes = new ResizeObserver(() => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(layout, 200);
});
for (const { frame } of pieces) sizes.observe(frame);

// Arriving at `#<name>` opens that painting, already in place.
{
  const piece = pieces.find(p => p.name === location.hash.slice(1));
  if (piece) {
    gallery.scrollLeft = stops()[pieces.indexOf(piece) + 1];
    piece.played = true;
    piece.animation.seek(piece.animation.duration);
    settled();
    history.replaceState(null, '', location.pathname + location.search);
    history.pushState({ focus: piece.name }, '', `#${piece.name}`);
    document.body.classList.remove('is-arriving');
    bringClose(piece, { instant: true });
  } else {
    setTimeout(arrive, Math.max(ARRIVE.pause - performance.now(), 0));
  }
}

// Brings in what `is-arriving` has held back.
function arrive() {
  document.body.classList.remove('is-arriving');
  // Someone quicker than the pause has already moved on: it's all just there.
  if (moving || nearestStop() !== 0 || document.body.classList.contains('is-reading')) return;

  const slide = (el, from, delay = 0) => el.animate(
    [{ transform: `translate(${from})` }, { transform: 'translate(0, 0)' }],
    { duration: ARRIVE.slide, delay, easing: LANDING, fill: 'backwards' },
  );
  // From just past the edge of the screen, its cone of light included.
  if (pieces.length) {
    const { bay } = pieces[0];
    const light = Math.max((bay.querySelector('.lamp').offsetWidth - bay.offsetWidth) / 2, 0);
    slide(bay, `${Math.max(gallery.clientWidth - bay.offsetLeft + light, 0)}px, 0`);
  }
  slide(map, `0, ${innerHeight - map.getBoundingClientRect().top + 24}px`, ARRIVE.rulebook);
  for (const el of [stepForward, keys]) {
    el.animate([{ opacity: 0, offset: 0 }], { duration: ARRIVE.fade, delay: ARRIVE.controls, easing: 'ease', fill: 'backwards' });
  }
}
