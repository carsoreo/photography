// The gallery: grids, the photo histogram and the viewer, all drawn from window.PHOTOS (photos.js).
const COLLECTIONS = {
  wildlife: { title: 'Wildlife', cover: 'wildlife-09', blurb: 'Mostly birds, photographed in the Carolinas and on trips to the Olympic Peninsula, Boston, Chattanooga and Minneapolis.' },
  landscapes: { title: 'Landscapes', cover: 'landscapes-06', blurb: 'Most of these are from a rainy week on Washington’s Olympic Peninsula.' },
  street: { title: 'Street', cover: 'street-09', blurb: 'Mostly downtown Durham, by day and after dark.' },
  details: { title: 'Details', cover: 'details-11', blurb: 'Plants and other small things, from close up.' },
};
const FOLD = 30, FIRST = 21; // a collection longer than FOLD shows its FIRST photos until asked for the rest
const AIR = 24; // space between the nav and a heading the nav leads to
const CELL = 96, COLS = 12; // sheet.webp's layout, set in tools/make_sheet.py

const $ = id => document.getElementById(id);
const make = (tag, props, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const root = document.documentElement;
const moving = () => root.dataset.motion === 'on';
const photos = window.PHOTOS;
// A photo marked `hide` is left out of everything on the page. Only its own link still opens it.
const visible = photos.map((_, i) => i).filter(i => !photos[i].hide);
$('year').textContent = new Date().getFullYear();

const slug = p => p.src.match(/([^/]+)\.\w+$/)[1];
const caption = p => [p.place, p.date].filter(Boolean).join(', ');
// Lens strings like "400mm" carry no lens name, so only show real lens names.
const lensName = p => /[A-Za-z]{2}/.test(p.lens.replace(/mm/g, '')) ? p.lens : '';
const label = p => [p.title || COLLECTIONS[p.collection].title + ' photo', caption(p)].filter(Boolean).join(', ');
const small = p => p.thumb.replace('-sm.jpg', '-xs.webp'); // the 480px copy
// A photo with a border in the file is shown without it in the grid. `crop` is the picture inside: left, top, right, bottom.
const inner = p => { const [l, t, r, b] = p.crop ?? [0, 0, 1, 1]; return { l, t, w: r - l, h: b - t }; };
const shape = p => p.w * inner(p).w / (p.h * inner(p).h);
const wait = ms => new Promise(done => { setTimeout(done, ms); });

/* ---- Grids ---- */

// The order of photos.js, led by the cover. The cover is the collection's opener, so the grid does not repeat it.
function ordered(key) {
  const list = visible.filter(i => photos[i].collection === key), cover = list.find(i => slug(photos[i]) === COLLECTIONS[key].cover);
  return [cover, ...list.filter(i => i !== cover)];
}
const lists = Object.fromEntries(Object.keys(COLLECTIONS).map(key => [key, ordered(key)]));
const all = Object.values(lists).flat();

// Pictures load when they are within a screen or so. The browser's own lazy loading starts 2500px ahead, which here
// meant fetching most of the wildlife grid before anyone had scrolled.
const near = new IntersectionObserver(entries => entries.forEach(({ isIntersecting, target }) => {
  if (!isIntersecting) return;
  near.unobserve(target);
  Object.assign(target.querySelector('img'), target.pictures);
}), { rootMargin: '700px 0px' });
// A photo is shown once it has both loaded and come on screen, so its focus pull is never missed or replayed.
const seen = new IntersectionObserver(entries => entries.forEach(({ isIntersecting, target }) => {
  if (!isIntersecting) return;
  seen.unobserve(target);
  const ready = () => target.classList.add('ready');
  target.firstChild.decode().then(ready, ready);
}), { rootMargin: '0px 0px -6% 0px' });

const cap = p => [p.title && make('b', { textContent: p.title }), caption(p) && make('span', { textContent: caption(p) })].filter(Boolean);
function tile(i) {
  const p = photos[i];
  const b = make('button', { className: 'tile', type: 'button', onclick: () => open(i, all, b) },
    make('img', { alt: '', decoding: 'async' }), make('span', { className: 'cap' }, ...cap(p)));
  const img = b.firstChild, long = Math.max(p.w, p.h);
  img.sizes = '400px'; // justify() gives the real width before the photo comes near the screen
  b.pictures = { srcset: `${small(p)} ${Math.round(p.w * 480 / long)}w, ${p.thumb} ${p.w}w`, src: p.thumb };
  if (p.crop) {
    const { l, t, w, h } = inner(p);
    Object.assign(img.style, { inset: 'auto', left: `${-l / w * 100}%`, top: `${-t / h * 100}%`, width: `${100 / w}%`, height: `${100 / h}%` });
  }
  b.dataset.i = i;
  b.style.setProperty('--tone', p.tone);
  b.setAttribute('aria-label', `Open ${label(p)}`);
  near.observe(b);
  seen.observe(b);
  return b;
}

// Breaks a grid into full rows: the split whose row heights stray least from the target, so no row ends ragged.
function justify(grid) {
  const css = getComputedStyle(root), target = parseFloat(css.getPropertyValue('--row')), gap = parseFloat(css.getPropertyValue('--gap'));
  const items = [...grid.children].filter(t => !t.hidden), width = grid.clientWidth - 2 * gap - .5;
  const ratio = t => t.dataset.i ? shape(photos[t.dataset.i]) : 1.5;
  const place = (row, height) => row.forEach(t => {
    const wide = ratio(t) * height, img = t.querySelector('img');
    Object.assign(t.style, { width: `${wide}px`, height: `${height}px` });
    if (img) img.sizes = `${Math.ceil(wide / inner(photos[t.dataset.i]).w)}px`;
  });
  // On a phone: one wide photo across the screen, then two rows of two, and again, so no bird ends up a speck.
  if (width < 560) {
    for (let n = 0, rows = 0; n < items.length; rows++) {
      const alone = n === items.length - 1 || (rows % 3 === 0 && ratio(items[n]) > 1.2), row = items.slice(n, n + (alone ? 1 : 2));
      place(row, (width - gap * (row.length - 1)) / row.reduce((sum, t) => sum + ratio(t), 0));
      n += row.length;
    }
    return;
  }
  const best = [{ cost: 0 }]; // best[n]: the cheapest way to lay out the first n tiles
  for (let end = 1; end <= items.length; end++) {
    best[end] = { cost: Infinity };
    for (let start = end - 1, sum = 0; start >= 0; start--) {
      sum += ratio(items[start]);
      const height = (width - gap * (end - start - 1)) / sum, cost = best[start].cost + (height / target - 1) ** 2;
      if (cost < best[end].cost) best[end] = { cost, start, height };
      if (height < target / 2) break;
    }
  }
  for (let end = items.length; end; end = best[end].start)
    place(items.slice(best[end].start, end), best[end].height);
}
const grids = [];
$('collections').replaceChildren();

for (const [key, { title, cover, blurb }] of Object.entries(COLLECTIONS)) {
  const list = lists[key], fold = list.length > FOLD ? FIRST : list.length;
  const sec = make('section', { id: key, className: `collection ${key}` });
  sec.innerHTML = `<div class="opener">
      <div class="frame"><img sizes="(max-aspect-ratio: 3/2) ${key === 'landscapes' ? 150 : 105}svh, 100vw" width="2000" height="1333" alt="" decoding="async">${key === 'landscapes' ? `<h2>${title}</h2>` : ''}<button class="cover" type="button" data-i="${list[0]}" aria-label="Open ${label(photos[list[0]])}"></button></div>
      <div class="text">${key === 'landscapes' ? '' : `<h2>${title}</h2>`}<p>${blurb} <span class="num">${list.length} photographs.</span></p></div>
    </div><div class="grid"></div>`;
  sec.pictures = { srcset: `covers/${cover}-1200.webp 1200w, covers/${cover}-2000.webp 2000w`, src: `covers/${cover}-1200.webp` };
  near.observe(sec);
  const opener = sec.querySelector('.cover');
  opener.onclick = () => open(list[0], all, opener);
  const grid = sec.lastChild, tiles = list.slice(1).map(tile);
  grid.append(...tiles);
  if (fold < tiles.length) {
    const more = make('button', { className: 'more', type: 'button', textContent: `Show all ${list.length}` });
    tiles.slice(fold).forEach(t => { t.hidden = true; });
    sec.unfold = () => { tiles.forEach(t => { t.hidden = false; }); more.remove(); justify(grid); };
    more.onclick = () => { sec.unfold(); tiles[fold].focus({ preventScroll: true }); };
    grid.append(more);
  }
  $('collections').append(sec);
  grids.push(grid);
  const item = make('li', {});
  item.innerHTML = `<a href="#${key}">${title} <span>${list.length}<i class="sr"> photographs</i></span></a>`;
  $('index').append(item);
}

let gridWidth = 0;
new ResizeObserver(() => requestAnimationFrame(() => { // a frame later: laying out inside the observer would call it again
  if (grids[0].clientWidth === gridWidth) return;
  gridWidth = grids[0].clientWidth;
  grids.forEach(justify);
})).observe($('collections'));

/* ---- How they were shot ---- */

const setting = (p, re) => +p.settings.match(re)[1];
const bin = (value, edges) => { const k = edges.findIndex(e => value <= e); return k < 0 ? edges.length : k; };
// The tone's hue, sorted into the four groups the photos fall into. Below a sixth of full saturation it reads as gray.
function hue(p) {
  const [r, g, b] = [1, 3, 5].map(n => parseInt(p.tone.slice(n, n + 2), 16)), hi = Math.max(r, g, b), d = hi - Math.min(r, g, b);
  if (!hi || d / hi < .16) return 0;
  const h = 60 * (hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4);
  return h < 65 || h >= 330 ? 1 : h < 165 ? 2 : 3;
}
const years = [...new Set(visible.map(i => photos[i].date.slice(-4)))].sort();
// Name, a photo's column, the columns as [name, end of the sentence "44 of 115 ..."]. The last numeric column
// has no upper edge, so a new photo is never dropped.
const DIMS = [
  ['Focal length', p => bin(setting(p, /(\d+)mm/), [35, 70, 135, 200, 300]), [
    ['35mm or less', 'were shot at 35mm or less'], ['36-70mm', 'were shot between 36 and 70mm'], ['71-135mm', 'were shot between 71 and 135mm'],
    ['136-200mm', 'were shot between 136 and 200mm'], ['201-300mm', 'were shot between 201 and 300mm'], ['Over 300mm', 'were shot beyond 300mm']]],
  ['Aperture', p => bin(setting(p, /f\/([\d.]+)/), [2.8, 5, 5.6, 7.1]), [
    ['f/2.8 or wider', 'were shot at f/2.8 or wider'], ['f/3.5-5', 'were shot between f/3.5 and f/5'], ['f/5.6', 'were shot at f/5.6'],
    ['f/6.3-7.1', 'were shot between f/6.3 and f/7.1'], ['f/8 or narrower', 'were shot at f/8 or narrower']]],
  ['Shutter speed', p => bin(setting(p, /1\/(\d+)s/), [125, 250, 500, 800]), [
    ['1/125s or slower', 'were shot at 1/125s or slower'], ['1/160-250s', 'were shot between 1/160s and 1/250s'], ['1/320-500s', 'were shot between 1/320s and 1/500s'],
    ['1/640-800s', 'were shot at 1/640s or 1/800s'], ['Above 1/800s', 'were shot faster than 1/800s']]],
  ['ISO', p => bin(setting(p, /ISO (\d+)/), [200, 500, 1250, 4000]), [
    ['200 or less', 'were shot at ISO 200 or less'], ['250-500', 'were shot between ISO 250 and 500'], ['640-1250', 'were shot between ISO 640 and 1250'],
    ['1600-4000', 'were shot between ISO 1600 and 4000'], ['Over 4000', 'were shot above ISO 4000']]],
  ['Year', p => years.indexOf(p.date.slice(-4)), years.map(y => [y, `were taken in ${y}`])],
  ['Color', hue, [['Gray', 'are mostly gray'], ['Red and brown', 'are mostly red and brown'], ['Green', 'are mostly green'], ['Blue', 'are mostly blue']]],
];
const stack = $('stack'), readout = $('readout');
let dim = 0, columns = [], landed = false, roving = all[0];

const ROWS = Math.ceil(visible.length / COLS);
const cell = (el, i) => {
  const n = visible.indexOf(i);
  el.style.setProperty('--cols', COLS);
  el.style.setProperty('--rows', ROWS);
  el.style.backgroundPosition = `${n % COLS / (COLS - 1) * 100}% ${Math.floor(n / COLS) / (ROWS - 1) * 100}%`;
  return el;
};
const shots = {}; // by photo index
for (const i of visible) {
  const p = photos[i];
  const b = make('button', { className: 'shot', type: 'button', tabIndex: -1 }, cell(make('span', {}), i));
  b.dataset.i = i;
  b.setAttribute('aria-label', `${label(p)}, ${p.settings.replaceAll(' · ', ', ')}`);
  b.onclick = () => open(i, columns.find(c => c.includes(i)), b);
  b.onmouseenter = () => { readout.textContent = [label(p), p.camera, p.settings.replaceAll(' · ', '  ')].join('   '); };
  b.onfocus = () => { rove(i); b.onmouseenter(); };
  b.onmouseleave = b.onblur = summary;
  shots[i] = b;
}
const names = Array.from({ length: 6 }, () => make('div', { className: 'name' }));
stack.append(...names, ...Object.values(shots));

// The one photo that Tab reaches. It follows focus however focus got there.
function rove(i) {
  shots[roving].tabIndex = -1;
  roving = i;
  shots[i].tabIndex = 0;
}
function summary() {
  const most = columns.reduce((a, b) => b.length > a.length ? b : a, []);
  readout.textContent = `${most.length} of ${visible.length} ${DIMS[dim][2][columns.indexOf(most)][1]}.`;
}
// Works out where every photo stands. Wide screens stack columns up from a baseline; narrow ones lay the groups
// out as rows. Only transforms change, so all of them can move at once.
function arrange() {
  const [, value, titles] = DIMS[dim], width = stack.clientWidth, tall = width < 700;
  columns = titles.map((_, k) => all.filter(i => value(photos[i]) === k));
  const put = (i, x, y, size, order) => {
    const s = shots[i].style;
    s.setProperty('--wait', `${landed ? Math.min(order * 5, 260) : Math.min(order * 9, 500)}ms`);
    s.setProperty('--lift', Math.max(1.25, 92 / size));
    s.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${((size - 2) / CELL).toFixed(4)})`;
    s.transformOrigin = '0 0';
  };
  const title = (k, x, y) => {
    names[k].style.transform = `translate(${x}px, ${y}px)`;
    names[k].innerHTML = `${titles[k][0]}<b>${columns[k].length}</b>`;
  };
  names.forEach((n, k) => { n.hidden = k >= titles.length; });
  if (tall) {
    const across = Math.floor((width + 2) / 36), size = (width + 2) / across;
    let y = 0;
    columns.forEach((list, k) => {
      title(k, 0, y);
      list.forEach((i, n) => put(i, n % across * size, y + 28 + Math.floor(n / across) * size, size, n));
      y += 28 + Math.ceil(list.length / across) * size + 26;
    });
    stack.style.height = `${y}px`;
    stack.across = () => across;
  } else {
    const gap = 28, wide = (width - gap * (titles.length - 1)) / titles.length;
    const most = Math.max(...columns.map(c => c.length));
    // Reached from the nav, the heading, the columns and their labels share one screen.
    const above = stack.getBoundingClientRect().top - $('exif').firstElementChild.getBoundingClientRect().top;
    const space = Math.min(640, Math.max(300, innerHeight - $('nav').offsetHeight - AIR - above - 72));
    // The fewest photos across that still fit the height, down to 26px each: any smaller is hard to hit.
    let across = 1;
    while (Math.ceil(most / across) * Math.min(72, wide / across) > space && wide / (across + 1) >= 26) across++;
    const size = Math.min(72, wide / across), room = Math.max(space, Math.ceil(most / across) * size), floor = room;
    columns.forEach((list, k) => {
      const x = k * (wide + gap);
      title(k, x, floor + 14);
      list.forEach((i, n) => put(i, x + n % across * size, floor - (Math.floor(n / across) + 1) * size, size, k * 4 + n));
    });
    stack.style.height = `${room + 58}px`;
    stack.across = () => across;
  }
  stack.up = tall ? -1 : 1; // which way the next row lies
  if (!stack.contains(document.activeElement)) rove(columns.find(c => c.length)[0]);
  summary();
}
DIMS.forEach(([name], d) => {
  const input = make('input', { type: 'radio', name: 'dim', checked: !d, onchange: () => { dim = d; arrange(); } });
  $('dims').append(make('label', {}, input, name));
});
// One tab stop for all the photos: arrows move within a column, or across to the next one.
stack.addEventListener('keydown', e => {
  const i = +e.target.dataset.i, k = columns.findIndex(c => c.includes(i)), n = columns[k]?.indexOf(i), across = stack.across();
  if (!(n >= 0) || e.altKey || e.ctrlKey || e.metaKey) return; // Alt+Left is the browser's Back
  const side = (to, by) => { while (columns[to] && !columns[to].length) to += by; return columns[to]?.[Math.min(n, columns[to].length - 1)]; };
  const next = {
    ArrowRight: () => stack.up > 0 && (n % across === across - 1 || n === columns[k].length - 1) ? side(k + 1, 1) : columns[k][n + 1] ?? columns[k + 1]?.[0],
    ArrowLeft: () => stack.up > 0 && n % across === 0 ? side(k - 1, -1) : columns[k][n - 1] ?? columns[k - 1]?.at(-1),
    ArrowUp: () => columns[k][n + across * stack.up],
    ArrowDown: () => columns[k][n - across * stack.up],
    Home: () => columns[k][0],
    End: () => columns[k].at(-1),
  }[e.key];
  if (!next) return;
  e.preventDefault();
  const to = next();
  if (to === undefined) return;
  shots[to].focus();
});
// Before the section is reached the photos lie in one row along the floor; they fly to their columns on arrival.
arrange();
if (moving()) {
  const w = stack.clientWidth, h = stack.clientHeight;
  all.forEach((i, n) => { shots[i].style.transform = `translate(${n / all.length * w * .98}px, ${h * .5}px) scale(.12)`; });
}
new IntersectionObserver(([e], io) => {
  if (!e.isIntersecting) return;
  io.disconnect();
  arrange();
  landed = true;
}, { rootMargin: '0px 0px -25% 0px' }).observe(stack);
new IntersectionObserver(([e], io) => { if (e.isIntersecting) { io.disconnect(); stack.classList.add('near'); } }, { rootMargin: '1500px 0px' }).observe(stack);
let lastWidth = stack.clientWidth;
new ResizeObserver(() => { if (landed && stack.clientWidth !== lastWidth) { lastWidth = stack.clientWidth; arrange(); } }).observe(stack);

/* ---- Viewer ---- */

// The photo grows out of the tile that opened it and shrinks back into the tile of the photo it ends on (see fly). These
// are plain animations, not view transitions: closing the viewer in one crashes Safari's engine (WebKit, Dec 2026).
const lb = $('lb'), strip = $('lb-strip');
// Two layers, so the last photo stays up until the next one can be painted. `img` is the one in use.
const layers = [0, 1].map(() => make('img', { draggable: false, alt: '' }));
let img = layers[0];
layers[1].className = 'off';
$('lb-fig').append(...layers);
let set = [], cur = 0, from = null;
// Moves the photo between its tile and the viewer: `out` true opens, false closes. The tile shows the photo cropped to
// fill, so the flying photo is scaled to cover the tile and clipped to it. Resolves when it has landed.
function fly(tile, out) {
  const around = [...lb.children].filter(el => el !== $('lb-fig')), way = out ? 'normal' : 'reverse';
  const run = (el, frames, ms) => el.animate(frames, { duration: ms, easing: out ? 'cubic-bezier(.22, 1, .36, 1)' : 'cubic-bezier(.64, 0, .78, 0)', direction: way, fill: 'both' });
  const to = img.getBoundingClientRect(), at = picture(tile)?.getBoundingClientRect();
  const seen = at?.width && at.bottom > 0 && at.top < innerHeight && to.width;
  let going;
  if (!moving() || !seen) going = [run(lb, { opacity: [0, 1] }, 180)];
  else {
    const s = Math.max(at.width / to.width, at.height / to.height), x = (to.width - at.width / s) / 2, y = (to.height - at.height / s) / 2;
    const shift = `translate(${at.x + at.width / 2 - to.x - to.width / 2}px, ${at.y + at.height / 2 - to.y - to.height / 2}px) scale(${s})`;
    const ms = out ? 480 : 300;
    going = [run(img, { transform: [shift, 'none'], clipPath: [`inset(${y}px ${x}px)`, 'inset(0px 0px)'] }, ms),
      ...around.map(el => run(el, { opacity: [0, 1] }, ms))];
  }
  return Promise.all(going.map(g => g.finished)).catch(() => {}).then(() => () => going.forEach(g => g.cancel()));
}
// `was` is the name of a photo that has moved to another collection, so its old link still works.
const photoAt = hash => photos.findIndex(p => '#' + slug(p) === hash || (p.was && '#' + p.was === hash));
const tileOf = i => $('collections').querySelector(`[data-i="${i}"]`);
const picture = tile => tile?.matches('.cover') ? tile.parentElement.querySelector('img') : tile; // what the photo grows out of
const listOf = i => photos[i].hide ? [i] : all; // a hidden photo opens on its own
let shown = 0, later = 0, full = null;
// Resolves once the photo can be painted, so a transition does not capture an empty frame. The page is frozen while
// it waits, so on a slow link it gives up after 200ms and the photo arrives over its own colour.
function show(n) {
  zoom(false);
  cur = (n + set.length) % set.length;
  const i = set[cur], p = photos[i];
  try { history.replaceState(history.state, '', '#' + slug(p)); } catch { /* Safari allows 100 of these in 10 seconds */ }
  from = from?.closest('.stack') ? shots[i] : tileOf(i);
  lb.style.setProperty('--tone', p.tone);
  img.style.setProperty('--r', p.w / p.h);
  img.alt = label(p);
  // Whichever small copy the grid already has shows at once; the full-size file replaces it when it arrives.
  img.removeAttribute('src'); // or the last photo stays up, stretched to this one's shape
  img.src = tileOf(i)?.querySelector('img')?.currentSrc || small(p);
  for (const by of [1, -1]) new Image().src = small(photos[set[(cur + by + set.length) % set.length]]);
  // Paging quickly must not start a full-size download for every photo passed.
  clearTimeout(later);
  if (full) full.src = '';
  const pace = performance.now() - shown < 600 ? 150 : 0;
  shown = performance.now();
  later = setTimeout(() => {
    const load = full = new Image();
    const mine = img;
    // Decoded first, so swapping it in never leaves a blank frame.
    load.onload = () => load.decode().catch(() => {}).then(() => { if (full === load) { mine.src = p.src; full = null; new Image().src = photos[set[(cur + 1) % set.length]].src; } });
    load.src = p.src;
  }, pace);
  $('lb-n').textContent = set.length > 1 ? `${cur + 1} of ${set.length}` : '';
  $('lb-track').style.transform = `scaleX(${(cur + 1) / set.length})`;
  $('lb-title').textContent = p.title || caption(p);
  $('lb-where').textContent = p.title ? caption(p) : '';
  $('lb-gear').textContent = [p.camera, lensName(p)].filter(Boolean).join(', ');
  $('lb-set').textContent = p.settings.replaceAll(' · ', '\u2002');
  // The link stays in place, so it keeps focus while paging. A photo that is not in the shop hands focus on.
  const shop = $('lb-shop'), had = document.activeElement === shop;
  shop.hidden = !p.shop;
  if (p.shop) shop.href = `https://www.redbubble.com/shop/ap/${p.shop}?asc=u`;
  else if (had) $('lb-next').focus();
  [...strip.children].forEach((b, k) => b.classList.toggle('on', k === cur));
  strip.scrollLeft = (strip.children[cur]?.offsetLeft ?? 0) - strip.clientWidth / 2 + 23;
  return Promise.race([img.decode().catch(() => {}), wait(200)]);
}
function fill(list) {
  set = list;
  lb.classList.toggle('single', list.length === 1);
  strip.replaceChildren(...(list.length > 1 ? list : []).map((i, k) => cell(make('button', { type: 'button', tabIndex: -1, onclick: () => page(() => k) }), i)));
}
// Opening adds one entry to the history, marked `viewer`, so Back closes the viewer instead of leaving the site.
// A photo link opened from elsewhere has no such entry: Back leaves, as it should, and closing just tidies the address.
function open(i, list, tile, push = true) {
  from = tile;
  fill(list);
  if (push) {
    history.pushState({ viewer: true }, '', '#' + slug(photos[i]));
  }
  lb.classList.add('arriving'); // see-through until the photo can be painted
  lb.showModal();
  // Padding stands in for the scrollbar, so the page behind keeps its width.
  root.style.paddingRight = `${innerWidth - root.clientWidth}px`;
  root.style.overflow = 'hidden';
  show(list.indexOf(i)).then(() => {
    lb.classList.remove('arriving');
    fly(tile, true).then(done => done());
  });
}
let leaving = false;
function close() {
  if (leaving) return;
  leaving = true;
  if (history.state?.viewer) return history.back(); // route() does the closing
  leaving = false;
  history.replaceState(null, '', location.pathname + location.search);
  shut();
}
function shut() {
  const tile = from;
  play(false);
  zoom(false);
  clearTimeout(later);
  // The photo may still be folded away; focusing its tile scrolls it into view, so it has somewhere to land.
  if (tile?.hidden) tile.closest('section').unfold();
  tile?.scrollIntoView({ block: 'nearest' });
  lb.classList.add('leaving');
  fly(tile, false).then(done => {
    lb.close();
    done();
    lb.classList.remove('leaving');
    tile?.focus({ preventScroll: true });
  });
}
// Follows the address: Back and Forward, and a photo link pasted into an open page.
function route() {
  const i = photoAt(location.hash);
  if (i < 0 || leaving) {
    if (i >= 0) history.replaceState(null, '', location.pathname + location.search); // went back onto another photo's link
    leaving = false;
    if (lb.open && !lb.classList.contains('leaving')) shut();
    return;
  }
  if (!history.state?.viewer) history.replaceState({ viewer: true }, '');
  if (!lb.open) return open(i, listOf(i), tileOf(i), false);
  if (set[cur] === i) return;
  if (!set.includes(i)) fill(listOf(i));
  page(() => set.indexOf(i));
}
addEventListener('popstate', route);
// Closing lands on the photo's tile, so the browser must not put the page back where it was. A reload still may.
history.scrollRestoration = 'manual';
addEventListener('pagehide', () => { history.scrollRestoration = 'auto'; });
addEventListener('pageshow', () => { history.scrollRestoration = 'manual'; });
// Paging crossfades inside the viewer. It is not a view transition, because on phones the page behind the viewer could
// show for a moment during one.
let turns = 0;
function page(to) {
  const mine = ++turns, old = img, ms = moving() ? 450 : 200;
  layers.forEach(l => l.getAnimations().forEach(a => a.cancel()));
  zoom(false);
  img = layers.find(l => l !== old);
  show(to()).then(() => {
    if (mine !== turns) return; // paged again meanwhile: that turn takes over
    img.className = '';
    old.className = 'off';
    img.animate({ opacity: [0, 1] }, { duration: ms, easing: 'ease' });
    old.animate({ opacity: [1, 1, 0] }, { duration: ms, easing: 'ease' });
  });
}
const step = by => { if (set.length > 1) page(() => cur + by); };

// Slideshow: the next photo every five seconds until it is paused, zoomed or closed. Paging by hand restarts the wait.
let playing = 0;
function play(on) {
  clearTimeout(playing);
  playing = 0;
  const b = $('lb-play'), word = on ? 'Pause slideshow' : 'Play slideshow';
  b.querySelector('use').setAttribute('href', on ? '#i-pause' : '#i-play');
  b.lastChild.textContent = on ? 'Pause' : 'Play';
  b.setAttribute('aria-label', word);
  lb.classList.toggle('playing', on);
  if (on) playing = setTimeout(() => { step(1); play(true); }, 5000);
}
$('lb-play').onclick = () => play(!playing);
play(false);
$('watch').onclick = () => { open(all[0], all, tileOf(all[0])); play(true); };
$('lb-close').onclick = close;
const turn = by => { step(by); if (playing) play(true); };
$('lb-prev').onclick = () => turn(-1);
$('lb-next').onclick = () => turn(1);
lb.addEventListener('click', e => { if (e.target === lb || e.target.tagName === 'FIGURE') close(); });
// Esc leaves the zoom first, then closes our way (with the transition). `close` also covers a browser-forced close.
lb.addEventListener('cancel', e => { e.preventDefault(); lb.classList.contains('zoomed') ? zoom(false) : close(); });
lb.addEventListener('close', () => { play(false); root.style.overflow = root.style.paddingRight = ''; if (photoAt(location.hash) >= 0) { leaving = false; close(); } });

// Zoom shows the file's own pixels (at least double size). The mouse pans by pointing, a finger by dragging, and
// the arrow keys work for both.
let pan = { x: 0, y: 0 }, last = { i: -1, x: 0, y: 0 }, scale = 1, drag = null;
function move(x, y) {
  const fig = $('lb-fig');
  // The furthest the photo can travel before its edge would come away from the edge of the screen area.
  const limX = Math.max(0, (img.offsetWidth * scale - fig.clientWidth) / 2), limY = Math.max(0, (img.offsetHeight * scale - fig.clientHeight) / 2);
  pan = { x: Math.max(-limX, Math.min(limX, x)), y: Math.max(-limY, Math.min(limY, y)), limX, limY };
  img.style.setProperty('--tx', `${pan.x}px`);
  img.style.setProperty('--ty', `${pan.y}px`);
}
const point = e => {
  const box = $('lb-fig').getBoundingClientRect();
  move((.5 - (e.clientX - box.left) / box.width) * 2.2 * pan.limX, (.5 - (e.clientY - box.top) / box.height) * 2.2 * pan.limY);
};
function zoom(on, e) {
  if (on) play(false);
  if (lb.classList.contains('zoomed') && !on) last = { i: set[cur], x: pan.x, y: pan.y };
  if (on && last.i !== set[cur]) last = { i: set[cur], x: 0, y: 0 };
  lb.classList.toggle('zoomed', on);
  $('lb-zoom').setAttribute('aria-pressed', on);
  $('lb-zoom').querySelector('use').setAttribute('href', on ? '#i-out' : '#i-in');
  $('lb-zoom').lastChild.textContent = on ? 'Zoom out' : 'Zoom in';
  $('lb-zoom').setAttribute('aria-label', on ? 'Zoom out' : 'Zoom in');
  if (!on) return;
  // Until the full file is in, assume the usual 2400px on the long side.
  const wide = img.naturalWidth > 1000 ? img.naturalWidth : 2400 * Math.min(1, photos[set[cur]].w / photos[set[cur]].h);
  scale = Math.max(2, wide / img.offsetWidth / devicePixelRatio);
  img.style.setProperty('--zoom', scale);
  const box = $('lb-fig').getBoundingClientRect();
  move(0, 0); // works out how far this photo can travel
  // A finger brings what it tapped to the middle. The button goes back to the last place, which starts at the centre.
  if (e?.pointerType === 'mouse') point(e);
  else if (e) move((box.left + box.width / 2 - e.clientX) * scale, (box.top + box.height / 2 - e.clientY) * scale);
  else move(last.x, last.y);
}
$('lb-zoom').onclick = () => zoom(!lb.classList.contains('zoomed'));
$('lb-fig').addEventListener('pointerdown', e => { if (e.target !== img) return; drag = { x: e.clientX, y: e.clientY, from: pan, far: false }; if (lb.classList.contains('zoomed')) img.setPointerCapture(e.pointerId); });
$('lb-fig').addEventListener('pointermove', e => {
  if (!lb.classList.contains('zoomed') || e.target !== img) return;
  if (e.pointerType === 'mouse') return point(e);
  if (!drag) return;
  if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) drag.far = true;
  lb.classList.add('drag');
  move(drag.from.x + e.clientX - drag.x, drag.from.y + e.clientY - drag.y);
});
$('lb-fig').addEventListener('pointerup', () => lb.classList.remove('drag'));
$('lb-fig').addEventListener('click', e => { if (e.target !== img) return; if (!drag?.far) zoom(!lb.classList.contains('zoomed'), e); drag = null; });

$('lb-copy').onclick = async () => {
  const b = $('lb-copy');
  let said = 'Link copied';
  try { await navigator.clipboard.writeText(location.href); } catch { said = 'Copy it from the address bar'; }
  $('lb-say').textContent = b.lastChild.textContent = said;
  b.classList.toggle('failed', said !== 'Link copied'); // on a phone the words only show when they are needed
  b.querySelector('use').setAttribute('href', said === 'Link copied' ? '#i-done' : '#i-link');
  setTimeout(() => { b.classList.remove('failed'); b.lastChild.textContent = 'Copy link'; $('lb-say').textContent = ''; b.querySelector('use').setAttribute('href', '#i-link'); }, 2400);
};
$('lb-copy').setAttribute('aria-label', 'Copy link');
addEventListener('keydown', e => {
  if (!lb.open || e.altKey || e.ctrlKey || e.metaKey) return; // Alt+Left is the browser's Back
  const [x, y] = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key] ?? [0, 0];
  if (!x && !y) return;
  e.preventDefault();
  if (lb.classList.contains('zoomed')) move(pan.x + x * 120, pan.y + y * 120);
  else if (x) turn(-x);
});
// The pan limits belong to one screen shape, so turning the phone leaves the zoom.
addEventListener('resize', () => { if (lb.classList.contains('zoomed')) zoom(false); });
let x0 = null, y0 = 0;
lb.addEventListener('touchstart', e => { x0 = e.touches.length === 1 && !lb.classList.contains('zoomed') && !(visualViewport?.scale > 1) ? e.touches[0].clientX : null; y0 = e.touches[0].clientY; }, { passive: true });
lb.addEventListener('touchend', e => {
  if (x0 === null) return;
  const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
  x0 = null;
  if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) { if (drag) drag.far = true; turn(dx < 0 ? 1 : -1); }
});

/* ---- Page ---- */

// Motion switches. The head script has already set the starting value.
const switches = document.querySelectorAll('.motion');
function motion(on, save) {
  root.dataset.motion = on ? 'on' : 'off';
  if (save) try { localStorage.setItem('motion', on ? 'on' : 'off'); } catch { /* storage blocked: lasts for this visit */ }
  for (const b of switches) {
    b.lastChild.textContent = on ? 'Pause motion' : 'Play motion';
    b.setAttribute('aria-label', b.lastChild.textContent);
    b.querySelector('use').setAttribute('href', on ? '#i-pause' : '#i-play');
  }
}
motion(moving());
switches.forEach(b => { b.onclick = () => motion(!moving(), true); });
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', e => {
  let saved = null;
  try { saved = localStorage.getItem('motion'); } catch { /* no saved choice */ }
  if (!saved) motion(!e.matches);
});

// The entrance starts when the bird can be painted (or has failed, so the text still shows).
const hero = $('hero'), go = () => hero.classList.add('go');
$('eagle').decode().then(go, go);

// Pointer parallax: the layers chase the pointer and settle, so they never jump.
let aim = [0, 0], now = [0, 0], frame = 0;
function drift() {
  now = now.map((v, k) => v + (aim[k] - v) * .06);
  hero.firstElementChild.style.setProperty('--mx', now[0].toFixed(4));
  hero.firstElementChild.style.setProperty('--my', now[1].toFixed(4));
  frame = now.some((v, k) => Math.abs(aim[k] - v) > .002) ? requestAnimationFrame(drift) : 0;
}
if (matchMedia('(hover: hover) and (pointer: fine)').matches) hero.addEventListener('pointermove', e => {
  if (!moving()) return;
  aim = [e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1];
  frame ||= requestAnimationFrame(drift);
});

const menu = $('menu');
$('burger').onclick = () => menu.showModal();
menu.querySelector('.close').onclick = () => menu.close();
menu.addEventListener('click', e => { if (e.target.closest('a')) menu.close(); });

// Nav turns solid after the hero; the link for the section on screen is underlined.
const nav = $('nav'), solid = () => nav.classList.toggle('solid', scrollY > innerHeight * .25);
addEventListener('scroll', solid, { passive: true });
solid();
const links = document.querySelectorAll('nav ul a');
const spy = new IntersectionObserver(entries => entries.forEach(e => {
  if (e.isIntersecting) links.forEach(a => a.classList.toggle('active', a.hash === '#' + e.target.id));
}), { rootMargin: '-45% 0px -50% 0px' });
document.querySelectorAll('section[id]').forEach(s => spy.observe(s));

// Glide to in-page links instead of jumping (same feel as the resume site).
const ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
let glide;
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  const target = a.hash ? document.querySelector(a.hash) : document.body;
  if (!target) return;
  e.preventDefault();
  // Land with the section's first element right under the nav, past the empty space above it.
  const start = scrollY, pad = target === document.body ? 0 : parseFloat(getComputedStyle(target).paddingTop);
  const air = target.classList.contains('collection') ? 0 : AIR; // openers sit flush under the nav
  const end = target === document.body ? 0 : Math.min(target.getBoundingClientRect().top + scrollY + Math.max(0, pad - air - nav.offsetHeight), root.scrollHeight - innerHeight);
  const dur = moving() ? Math.min(1400, 600 + Math.abs(end - start) * .25) : 0, t0 = performance.now();
  cancelAnimationFrame(glide);
  const step = now => {
    const p = dur ? Math.min(1, (now - t0) / dur) : 1;
    scrollTo(0, start + (end - start) * ease(p));
    if (p < 1) glide = requestAnimationFrame(step);
  };
  glide = requestAnimationFrame(step);
  if (target !== document.body) { target.tabIndex = -1; target.focus({ preventScroll: true }); }
  history.replaceState(null, '', a.hash || location.pathname);
});
addEventListener('wheel', () => cancelAnimationFrame(glide), { passive: true });
addEventListener('touchstart', () => cancelAnimationFrame(glide), { passive: true });

// Each photo's link is its file name (#wildlife-30), kept in the address while it is open, so the address can be
// shared and opens the same photo.
const linked = photoAt(location.hash);
if (linked >= 0) open(linked, listOf(linked), tileOf(linked), false);
else if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
root.dataset.ready = ''; // from here on an error no longer means the page failed to build (see the head script)
