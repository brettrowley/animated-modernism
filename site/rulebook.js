// The Rulebook, as a museum map. It lies on the floor, its header in view from
// the wall. Opening it is the visitor looking down: the floor rises to fill
// the view, and the sheet, lying on it, comes along. It's one sheet
// throughout. Close to a painting the floor is out of view, but looking down
// finds it, and the sheet, all the same. Closing it looks back up to wherever
// they were.
//
// The text is site/guide.md: a visitor's edition of RULEBOOK.md, with only
// its settled rules, in plain language. It's fetched and rendered when first
// opened, or just before, when the pointer reaches a way in. Each numbered
// rule is a fold-out entry; a reference to a rule elsewhere in the text opens
// that rule.

import { grain } from '../engine/grain.js';

const MARKED = 'https://cdn.jsdelivr.net/npm/marked@12.0.2/lib/marked.esm.js';

const LOOK_MS = 900;
const EASE = 'cubic-bezier(0.65, 0, 0.35, 1)';

const guide = document.querySelector('.guide');
const floor = guide.querySelector('.guide-floor'); // the floor and the sheet on it
const ground = guide.querySelector('.guide-ground');
const sheet = guide.querySelector('.sheet');
const nav = guide.querySelector('.sheet-nav');
const page = guide.querySelector('.sheet-page');
const closeButton = guide.querySelector('.sheet-close');

// What moves up out of view as the visitor looks down.
const scenery = () => [document.querySelector('.gallery'), document.querySelector('.focus')];

let sections = null; // [{ id, label, html }] once loaded
let isOpen = false;
let returnFocus = null;

// From the wall, only the sheet's header can be reached.
const setReachable = reachable => { for (const el of [nav, page]) el.inert = !reachable; };
setReachable(false);

export const isReading = () => isOpen;

// ---------------------------------------------------------------------------
// Turning RULEBOOK.md into the guide

let loading = null;
const load = () => (loading ??= fetchGuide().catch(error => {
  loading = null; // so the next try starts afresh
  throw error;
}));

async function fetchGuide() {
  const [{ marked }, text] = await Promise.all([
    import(MARKED),
    fetch('site/guide.md').then(r => r.text()),
  ]);
  // Links in the Rulebook point at source files; in the guide they're just text.
  marked.use({ gfm: true, renderer: { link: (href, title, label) => label } });

  // The page title and its subtitle line are the guide's own heading.
  const body = text.replace(/^# .*\n+/, '').replace(/^\*Version[^\n]*\n+/, '');
  const parts = body.split(/^## /m);
  const about = parts.shift().replace(/^---\s*$/gm, '');
  sections = [
    { id: 'about', label: 'About', html: marked.parse(about) },
    ...parts.map(part => {
      const [heading, ...rest] = part.split('\n');
      const label = heading.replace(/^(\d+)\.\s*/, '$1. ').replace(/^Appendix ([A-C]): /, '$1 ');
      return { id: slug(heading), label, html: renderSection(rest.join('\n').replace(/^---\s*$/gm, ''), marked) };
    }),
  ];

  nav.innerHTML = sections.map(s => `
    <button type="button" data-section="${s.id}">${s.label}</button>`).join('');
  for (const button of nav.querySelectorAll('button')) {
    button.addEventListener('click', () => show(button.dataset.section));
  }
}

const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// A section's numbered entries (1.1, 3.11, 6.2, A.1 …) become fold-outs;
// unnumbered headings stay as headings that group them.
function renderSection(markdown, marked) {
  const pieces = markdown.split(/^(#{3,4} .*)$/m);
  let html = marked.parse(pieces.shift());
  for (let i = 0; i < pieces.length; i += 2) {
    const heading = pieces[i].replace(/^#{3,4} /, '');
    const content = pieces[i + 1] ?? '';
    const numbered = heading.match(/^([0-9]+\.[0-9]+|[A-C]\.[0-9]+) (.*)$/);
    if (numbered) {
      const [, n, title] = numbered;
      html += `
        <details class="entry" id="rule-${n.replace('.', '-')}">
          <summary><span class="n">${n}</span><span class="t">${marked.parseInline(title)}</span></summary>
          <div class="entry-body">${marked.parse(content)}</div>
        </details>`;
    } else {
      html += `<h3>${marked.parseInline(heading)}</h3>${marked.parse(content)}`;
    }
  }
  return html;
}

// Shows a section, and links every mention of a rule in it to that rule.
function show(id, rule = null) {
  const section = sections.find(s => s.id === id) ?? sections[0];
  page.innerHTML = section.html;
  page.scrollTop = 0;
  for (const button of nav.querySelectorAll('button')) {
    const current = button.dataset.section === section.id;
    button.setAttribute('aria-current', String(current));
    // On a phone the sections are a strip that scrolls sideways: keep the
    // current one in view.
    if (current && nav.scrollWidth > nav.clientWidth) {
      nav.scrollTo({ left: button.offsetLeft - nav.offsetLeft - 20, behavior: 'smooth' });
    }
  }
  linkRules();
  if (rule) openRule(rule);
}

const RULE_REF = /(^|[^\d.])([134]\.\d{1,2})(?![\d.]|s\b|[–-])/g;

function linkRules() {
  const known = new Set(sections.flatMap(s => [...s.html.matchAll(/id="rule-(\d+)-(\d+)"/g)].map(m => `${m[1]}.${m[2]}`)));
  const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT, {
    acceptNode: node => (node.parentElement.closest('summary, code, a') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const nodes = [];
  while (walker.nextNode()) if (RULE_REF.test(walker.currentNode.data)) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const html = node.data.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))
      .replace(RULE_REF, (all, before, n) => (known.has(n) ? `${before}<a href="#" class="ref" data-rule="${n}">${n}</a>` : all));
    const span = document.createElement('span');
    span.innerHTML = html;
    node.replaceWith(...span.childNodes);
  }
}

// Opens a rule wherever it is, in its own section.
function openRule(n) {
  const id = `rule-${n.replace('.', '-')}`;
  let entry = page.querySelector(`#${id}`);
  if (!entry) {
    const section = sections.find(s => s.html.includes(`id="${id}"`));
    if (!section) return;
    show(section.id);
    entry = page.querySelector(`#${id}`);
  }
  entry.open = true;
  // Scroll the page alone: scrollIntoView would also nudge the guide itself.
  page.scrollTo({ top: entry.offsetTop - 12, behavior: 'smooth' });
  entry.querySelector('summary').focus({ preventScroll: true });
}

page.addEventListener('click', event => {
  const ref = event.target.closest('a.ref');
  if (!ref) return;
  event.preventDefault();
  openRule(ref.dataset.rule);
});

// ---------------------------------------------------------------------------
// The floor seen from above: grain only, all at one scale, since looking down
// takes the foreshortening out of it.

function layGround() {
  const width = Math.ceil(innerWidth);
  const height = Math.ceil(innerHeight * 1.2);
  if (ground.dataset.size === `${width}x${height}`) return;
  ground.dataset.size = `${width}x${height}`;
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', width);
  svg.setAttribute('height', height);
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.classList.add('guide-grain');
  const s = 2.2;
  const g = document.createElementNS(svgNS, 'g');
  g.setAttribute('fill', 'none');
  g.setAttribute('stroke', '#4A4242');
  g.setAttribute('stroke-linecap', 'round');
  for (const { d, width: w, opacity } of grain({ width, height }, {
    seed: 1931,
    pitch: [2.4 * s, 0.8 * s],
    tilt: 0,
    wave: [[1.6 * s, 900 * s, 260 * s], [0.7 * s, 260 * s, 700 * s]],
    dash: [30 * s, 1.0],
    gap: [12 * s, 1.0],
    density: [[1, 1], [1, 1]],
    tiers: [[0.35 * s, 0.14], [0.6 * s, 0.22], [0.95 * s, 0.32]],
  })) {
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('stroke-width', w.toFixed(2));
    path.setAttribute('stroke-opacity', opacity);
    g.append(path);
  }
  svg.append(g);
  ground.querySelector('.guide-grain')?.remove();
  ground.append(svg);
}

// ---------------------------------------------------------------------------
// Looking down, and back up

// How far below its raised place the floor lies when it's at rest: at the foot
// of the wall, or below the screen when a painting is close up. This matches
// .guide-floor's resting places in gallery.css.
function restingDrop() {
  const wallFloor = document.querySelector('.floor');
  const shown = document.body.classList.contains('is-focused') || !wallFloor ? 0 : wallFloor.offsetHeight;
  return innerHeight - shown - floor.offsetTop;
}

// Tilts the view down to the sheet, or back up: the floor and the scenery move
// together, as one picture, from wherever they are now.
function look(down) {
  const drop = restingDrop();
  const from = floor.getBoundingClientRect().top - floor.offsetTop;
  const to = down ? 0 : drop;
  document.body.classList.toggle('is-reading', down);

  // Everything back to where it's laid out, to measure and start afresh.
  const parts = [floor, ground, ...scenery()];
  for (const el of parts) el.getAnimations().forEach(a => a.cancel());

  const timing = { duration: LOOK_MS, easing: EASE };
  for (const el of scenery()) {
    el.animate([{ transform: `translateY(${from - drop}px)` }, { transform: `translateY(${to - drop}px)` }],
      { ...timing, fill: down ? 'forwards' : 'none' });
  }

  // The floor seen from above fades in over the wall's floor, which rises
  // beneath it. Coming from a painting there's no floor to fade from.
  const hidden = document.body.classList.contains('is-focused') ? 1 : 0;
  ground.animate(down
    ? [{ opacity: hidden }, { opacity: 1, offset: 0.5 }, { opacity: 1 }]
    : [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: hidden }], { duration: LOOK_MS });
  return floor.animate([{ translate: `0 ${from}px` }, { translate: `0 ${to}px` }], timing).finished;
}

export async function open(section = 'about', trigger = document.activeElement) {
  if (isOpen) return;
  isOpen = true;
  returnFocus = trigger;
  history.pushState({ ...(history.state ?? {}), rulebook: true }, '');

  layGround();
  for (const el of scenery()) el.inert = true;
  setReachable(true);
  look(true).catch(() => {}); // cut short by closing it

  try {
    await load();
    show(section);
  } catch {
    page.innerHTML = '<p>The Rulebook couldn’t be loaded. Try again in a moment.</p>';
  }
  if (isOpen) closeButton.focus({ preventScroll: true });
}

export function close() {
  if (!isOpen) return;
  isOpen = false;
  look(false).then(() => {
    if (isOpen) return;
    setReachable(false);
    const focused = document.body.classList.contains('is-focused');
    for (const el of scenery()) el.inert = el.classList.contains('gallery') && focused;
    returnFocus?.focus?.({ preventScroll: true });
  }, () => {}); // cut short by opening it again
}

// Closing goes back through the browser's history when opening went forward
// through it, so the back button and the close button agree.
function stepBack() {
  if (history.state?.rulebook) history.back();
  else close();
}

closeButton.addEventListener('click', stepBack);
addEventListener('popstate', () => {
  if (isOpen && !history.state?.rulebook) close();
});
document.addEventListener('keydown', event => {
  if (isOpen && event.key === 'Escape') {
    event.stopImmediatePropagation();
    stepBack();
  }
}, true);
addEventListener('resize', () => {
  if (isOpen) layGround();
});

// Anything marked data-rulebook opens the guide, at its section if it names one.
document.addEventListener('click', event => {
  const trigger = event.target.closest('[data-rulebook]');
  if (!trigger) return;
  event.preventDefault();
  open(trigger.dataset.rulebook || 'about', trigger);
});
// Its text is fetched as the pointer nears, so it's there as the sheet comes up.
document.addEventListener('pointerover', event => {
  if (event.target.closest('[data-rulebook]')) load().catch(() => {});
});
