// The repo panel: name, meta, its explainer video, description, topics, links and related repos.
import { el, fmt, thumb, repoName } from './util.js';

const $ = (id) => document.getElementById(id);

export function createPanel(data, neighbors, colors, actions) {
  const R = data.repos;
  const panel = $('panel'), video = $('p-video');
  const labelOf = Object.fromEntries(data.clusters.map((c) => [c.k, c.label]));

  function related(i) {
    return [...neighbors[i]].sort((a, b) => R.stars[b] - R.stars[a]).slice(0, 8);
  }

  function row(j) {
    return el('li', { onclick: () => actions.select(j), title: R.desc[j] }, [
      thumb(data, j, 72),
      el('div', {}, [el('div', { textContent: R.name[j] }), el('div', { className: 's', textContent: `★ ${fmt(R.stars[j])}${R.lang[j] ? ` · ${R.lang[j]}` : ''}` })]),
    ]);
  }

  function show(i) {
    $('p-rank').textContent = `#${i + 1} of ${data.meta.count.toLocaleString('en-US')}`;
    $('p-name').replaceChildren(...repoName(R.name[i]));
    const meta = [`★ ${fmt(R.stars[i])}`, R.lang[i], R.year[i] && `since ${R.year[i]}`].filter(Boolean).join(' · ');
    const dot = el('i');
    dot.style.background = colors[R.c[i]] ?? colors[-1];
    $('p-meta').replaceChildren(...(R.c[i] >= 0 ? [dot, `${labelOf[R.c[i]]} · `] : []), meta);
    $('p-desc').textContent = R.desc[i] || '';
    $('p-topics').replaceChildren(...R.topics[i].map((t) => el('button', { className: 'chip', textContent: t, onclick: () => actions.search(t) })));
    $('p-gh').href = `https://github.com/${R.name[i]}`;
    $('p-home').hidden = !R.home[i];
    if (R.home[i]) $('p-home').href = R.home[i];
    const rel = related(i);
    $('p-rel-h').hidden = rel.length === 0;
    $('p-related').replaceChildren(...rel.map(row));
    $('p-novideo').hidden = R.video[i];
    video.hidden = !R.video[i];
    video.pause();
    if (R.video[i]) {
      video.src = `videos/${R.slug[i]}.mp4`;
      video.play().catch(() => {});            // autoplay can be refused before the first click; controls remain
    } else {
      video.removeAttribute('src');
      video.load();
    }
    panel.hidden = false;
    panel.scrollTop = 0;
    document.body.classList.add('open');
  }

  function hide() {
    video.pause();
    panel.hidden = true;
    document.body.classList.remove('open');
  }

  $('close').onclick = () => actions.close();
  $('prev').onclick = () => actions.step(-1);
  $('next').onclick = () => actions.step(1);
  return { show, hide };
}
