// Small shared helpers: number formatting, thumbnails from the sheets, element creation.

export const fmt = (n) => n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e5 ? 0 : 1)}k` : `${n}`;
export const thousands = (n) => n.toLocaleString('en-US');

export function el(tag, props = {}, children = []) {
  const node = Object.assign(document.createElement(tag), props);
  for (const child of [].concat(children)) node.append(child);
  return node;
}

// A CSS thumbnail for repo i, cut from its sheet: width w px, 16:9.
export function thumb(data, i, w = 64) {
  const { grid, cell, sheets } = data.meta;
  const per = grid * grid, local = i % per, sheet = Math.floor(i / per);
  const rows = Math.ceil(Math.min(per, data.meta.count - sheet * per) / grid);
  const h = w * cell[1] / cell[0];
  const div = el('div', { className: 'thumb' });
  Object.assign(div.style, {
    width: `${w}px`, height: `${h}px`,
    backgroundImage: `url(${sheets[sheet]})`,
    backgroundSize: `${grid * w}px ${rows * h}px`,
    backgroundPosition: `${-(local % grid) * w}px ${-Math.floor(local / grid) * h}px`,
  });
  return div;
}

// owner/name → "owner/" + bold name
export function repoName(full) {
  const [owner, name] = full.split('/');
  return [el('span', { textContent: `${owner}/` }), name];
}
