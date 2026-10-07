// Boot: load data.json, build the scene, wire filters, search, the panel, hover, clicks and deep links (#owner/name).
import { createScene } from './scene.js';
import { createPanel } from './panel.js';
import { createSearch } from './search.js';
import { el, fmt, thousands } from './util.js';

const $ = (id) => document.getElementById(id);
const OTHER = '#5A5A66';
const CLICK_SLOP = 6;           // px a press may move and still count as a click

// keep the focused tile in the free part of the screen: desktop panel on the right → shift left by half its
// width; mobile bottom sheet → shift up by half its height
function panelShift() {
  const panel = document.getElementById('panel');
  return window.innerWidth > 760 ? [panel.offsetWidth / 2, 0] : [0, panel.offsetHeight / 2];
}

function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

async function load() {
  const res = await fetch('data.json');
  if (!res.ok) throw new Error(`data.json: HTTP ${res.status}`);
  return res.json();
}

function adjacency(n, edges) {
  const out = Array.from({ length: n }, () => new Set());
  for (let k = 0; k < edges.length; k += 2) { out[edges[k]].add(edges[k + 1]); out[edges[k + 1]].add(edges[k]); }
  return out;
}

function header(meta) {
  document.title = meta.title;
  $('title').textContent = meta.title;
  $('subtitle').textContent = meta.subtitle;
  $('credit').textContent = meta.credit.text;
  $('credit').href = meta.credit.url;
  if (meta.repo_url) { $('source').hidden = false; $('source').href = meta.repo_url; }
}

function boot(data) {
  const R = data.repos, n = data.meta.count;
  header(data.meta);
  const colors = { [-1]: OTHER, ...Object.fromEntries(data.clusters.map((c) => [c.k, c.color])) };
  const theme = { bg: cssVar('--bg') || '#0B0B0F', accent: cssVar('--accent') || '#C6F24E' };
  const neighbors = adjacency(n, data.edges);
  const years = R.year.filter(Boolean);
  const freshYear = years.length ? Math.max(...years) - 1 : new Date().getFullYear() - 1;
  const state = { selected: null, hover: -1, cluster: null, lang: '', fresh: false };
  const values = new Float32Array(n);

  const matches = (i) => (state.cluster == null || R.c[i] === state.cluster)
    && (!state.lang || R.lang[i] === state.lang) && (!state.fresh || (R.year[i] ?? 0) >= freshYear);

  function apply() {
    const filtering = state.cluster != null || state.lang || state.fresh;
    let shown = 0;
    for (let i = 0; i < n; i++) {
      const ok = matches(i);
      shown += ok;
      values[i] = state.selected != null ? 1 : filtering && !ok ? 1 : 0;
    }
    if (state.selected != null) {
      for (const j of neighbors[state.selected]) values[j] = 3;
      values[state.selected] = 2;
    }
    if (state.hover >= 0 && values[state.hover] !== 2) values[state.hover] = 2;
    scene.setStates(values);
    $('count').textContent = filtering ? `${thousands(shown)} of ${thousands(n)} repos` : `${thousands(n)} repos`;
  }

  const actions = {
    select(i) {
      state.selected = i;
      panel.show(i);
      scene.setShift(...panelShift());
      scene.highlightEdges(i);
      scene.flyTo(scene.at(i), 120 + R.size[i] * 6);
      history.replaceState(null, '', `#${R.name[i]}`);
      apply();
    },
    close() {
      state.selected = null;
      panel.hide();
      scene.setShift(0, 0);
      scene.highlightEdges(null);
      history.replaceState(null, '', location.pathname + location.search);
      apply();
    },
    step(d) { actions.select(((state.selected ?? -1) + d + n) % n); },
    search(text) { search.set(text); },
  };

  const scene = createScene($('stage'), data, colors, theme, {
    onCluster: (k) => toggleCluster(k),
    onInteract: () => $('hint').classList.add('gone'),
    onLost: () => { $('loading').textContent = 'The 3D view lost its graphics context. Reload the page.'; $('loading').classList.remove('done'); },
  });
  const panel = createPanel(data, neighbors, colors, actions);
  const search = createSearch(data, (i) => actions.select(i));

  // filters
  const chips = data.clusters.map((cl) => {
    const chip = el('button', { className: 'chip', onclick: () => toggleCluster(cl.k) }, [el('i'), cl.label, el('b', { textContent: cl.n })]);
    chip.querySelector('i').style.background = cl.color;
    chip.setAttribute('aria-pressed', 'false');
    return chip;
  });
  $('clusters').replaceChildren(...chips);
  function toggleCluster(k) {
    state.cluster = state.cluster === k ? null : k;
    chips.forEach((chip, idx) => chip.setAttribute('aria-pressed', String(data.clusters[idx].k === state.cluster)));
    if (state.selected != null) actions.close();
    const cl = data.clusters.find((c) => c.k === state.cluster);
    if (cl) scene.flyTo(scene.at(0).set(...cl.center), 1100); else scene.flyHome();
    apply();
  }
  $('lang').append(...data.languages.map((l) => el('option', { value: l, textContent: l })));
  $('lang').onchange = (e) => { state.lang = e.target.value; apply(); };
  $('fresh-year').textContent = freshYear;
  $('fresh').onclick = () => { state.fresh = !state.fresh; $('fresh').setAttribute('aria-pressed', String(state.fresh)); apply(); };
  $('lucky').onclick = () => {
    const pool = Array.from({ length: n }, (_, i) => i).filter((i) => R.video[i] && matches(i));
    if (pool.length) actions.select(pool[Math.floor(Math.random() * pool.length)]);
  };

  // hover + click on tiles
  const canvas = $('stage'), tip = $('tip');
  // a tap = one finger/button that went down and up in place; any multi-touch gesture (pinch) is never a tap
  const pointers = new Map();
  let multi = false, queued = null;
  canvas.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size > 1) multi = true;
  });
  const lift = (e) => {
    const start = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    const tap = start && !multi && e.type === 'pointerup' && Math.hypot(e.clientX - start.x, e.clientY - start.y) <= CLICK_SLOP;
    if (pointers.size === 0) multi = false;
    if (!tap) return;
    const i = scene.pick(e.clientX, e.clientY);
    if (i >= 0) actions.select(i); else if (state.selected != null) actions.close();
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    if (!queued) requestAnimationFrame(() => {
      const { x, y } = queued; queued = null;
      const i = scene.pick(x, y);
      canvas.classList.toggle('hover', i >= 0);
      tip.hidden = i < 0;
      if (i >= 0) {
        tip.replaceChildren(R.name[i], el('b', { textContent: `★ ${fmt(R.stars[i])}` }));
        tip.style.transform = `translate(${x + 14}px, ${y + 14}px)`;
      }
      if (i !== state.hover) { state.hover = i; apply(); }
    });
    queued = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointerleave', () => { tip.hidden = true; if (state.hover >= 0) { state.hover = -1; apply(); } });

  window.addEventListener('keydown', (e) => {
    if (['INPUT', 'SELECT', 'VIDEO', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (e.key === 'Escape' && state.selected != null) actions.close();
    else if (e.key === 'ArrowRight' && state.selected != null) actions.step(1);
    else if (e.key === 'ArrowLeft' && state.selected != null) actions.step(-1);
    else if (e.key === '/') { e.preventDefault(); $('q').focus(); }
  });

  const fromHash = () => {
    let name = '';
    try { name = decodeURIComponent(location.hash.slice(1)).toLowerCase(); } catch { return; }
    const i = name ? R.name.findIndex((x) => x.toLowerCase() === name) : -1;
    if (i >= 0) actions.select(i);
  };
  window.addEventListener('hashchange', fromHash);
  window.addEventListener('resize', () => { if (state.selected != null) scene.setShift(...panelShift()); });

  apply();
  scene.ready.then(() => { $('loading').classList.add('done'); fromHash(); });
}

load().then(boot).catch((error) => {
  $('loading').textContent = `Could not load the map (${error.message}).`;
});
