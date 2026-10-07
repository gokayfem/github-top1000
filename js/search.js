// Search box: ranked matches on name, topics and description, keyboard navigable.
import { el, fmt, thumb } from './util.js';

const LIMIT = 8;

export function rank(data, query) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const R = data.repos, scored = [];
  for (let i = 0; i < R.name.length; i++) {
    const full = R.name[i].toLowerCase(), name = full.split('/')[1];
    let s = 0;
    if (name === q || full === q) s = 5;
    else if (name.startsWith(q)) s = 4;
    else if (full.includes(q)) s = 3;
    else if (R.topics[i].some((t) => t === q)) s = 2.5;
    else if (R.topics[i].some((t) => t.includes(q))) s = 2;
    else if (R.desc[i].toLowerCase().includes(q)) s = 1;
    if (s) scored.push([s, R.stars[i], i]);
  }
  return scored.sort((a, b) => b[0] - a[0] || b[1] - a[1]).map((x) => x[2]);
}

export function createSearch(data, onPick) {
  const input = document.getElementById('q'), list = document.getElementById('results');
  let hits = [], cursor = 0;

  function render() {
    list.hidden = hits.length === 0;
    list.replaceChildren(...hits.slice(0, LIMIT).map((i, k) => {
      const li = el('li', { role: 'option', onmousedown: (e) => { e.preventDefault(); choose(i); } }, [
        thumb(data, i, 64),
        el('div', { className: 't' }, [el('div', { className: 'n', textContent: data.repos.name[i] }),
          el('div', { className: 's', textContent: `★ ${fmt(data.repos.stars[i])} · ${data.repos.desc[i] || data.repos.lang[i] || ''}`.slice(0, 70) })]),
      ]);
      li.setAttribute('aria-selected', String(k === cursor));
      return li;
    }));
  }

  function choose(i) {
    hits = [];
    render();
    input.blur();
    onPick(i);
  }

  input.addEventListener('input', () => { hits = rank(data, input.value); cursor = 0; render(); });
  input.addEventListener('keydown', (e) => {
    const shown = Math.min(LIMIT, hits.length);
    if (e.key === 'ArrowDown' && shown) { cursor = (cursor + 1) % shown; render(); e.preventDefault(); }
    else if (e.key === 'ArrowUp' && shown) { cursor = (cursor - 1 + shown) % shown; render(); e.preventDefault(); }
    else if (e.key === 'Enter' && shown) choose(hits[cursor]);
    else if (e.key === 'Escape') { input.value = ''; hits = []; render(); input.blur(); }
  });
  input.addEventListener('blur', () => setTimeout(() => { list.hidden = true; }, 120));
  input.addEventListener('focus', () => { if (hits.length) render(); });

  return { set(text) { input.value = text; hits = rank(data, text); cursor = 0; render(); input.focus(); } };
}
