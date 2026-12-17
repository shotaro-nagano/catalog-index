import { categories, pinned, works, references } from './sites.js';
import { arrange } from './order.js';
import { createLoader } from './loader.js';

const $ = id => document.getElementById(id);
const body = document.body;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = ms => new Promise(r => setTimeout(r, still ? 0 : ms));
const EASE = 'cubic-bezier(.76, 0, .24, 1)';

/* ---------- データ ---------- */
// thumbs.webp は tools/shots.mjs が works → references の順に 20 列で並べている
const TILE = { cols: 20, w: 180, h: 288 };
const registered = [...works, ...references].map((site, i) => ({
  ...site,
  img: `assets/shots/${site.id}.webp`,
  tile: { x: (i % TILE.cols) * TILE.w, y: Math.floor(i / TILE.cols) * TILE.h, w: TILE.w, h: TILE.h },
}));
const byId = new Map(registered.map(s => [s.id, s]));
const items = arrange(works, references, pinned).map(s => byId.get(s.id));
const START = pinned[0];
const opensOutside = site => site.embed === false;
const belongs = (site, key) => key === 'all' || (key === 'work' ? !!site.work : site.cat === key);

/* ---------- 左の文字 ---------- */
let deck, active = byId.get(START), turn = 0;

function lines(root, state) {
  root.querySelectorAll('.line').forEach((line, i) => {
    if (state === 'in') setTimeout(() => line.classList.remove('is-below'), still ? 0 : i * 70);
    else line.classList.add('is-above');
  });
}

function makeLine(tag, text, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.innerHTML = '<span class="line is-below"><span></span></span>';
  // 折り返すときは「の」のあとで切る（言葉の途中で切らない）
  el.querySelector('.line > span').append(...text.match(/[^の]*の|[^の]+/g).flatMap(part => [part, document.createElement('wbr')]));
  return el;
}

async function describe(site) {
  const mine = ++turn;
  const info = $('info');
  lines(body.classList.contains('is-intro') ? $('hero') : info, 'out');
  body.classList.remove('is-intro');
  await wait(200);
  if (mine !== turn) return; // めくり続けている間は、最後の1枚だけ表示する
  $('hero').hidden = true;
  const go = document.createElement(opensOutside(site) ? 'a' : 'button');
  go.className = 'go';
  go.style.setProperty('--c', site.color);
  go.textContent = opensOutside(site) ? '別タブでサイトを見る' : 'サイトを見る';
  if (opensOutside(site)) Object.assign(go, { href: site.url, target: '_blank', rel: 'noopener' });
  else { go.type = 'button'; go.onclick = () => open(site); }
  info.replaceChildren(makeLine('h2', site.title), makeLine('p', site.note, 'note'), go);
  info.hidden = false;
  info.offsetWidth; // 初期位置を確定させてから動かす
  lines(info, 'in');
}

/* ---------- サイト表示 ---------- */
const viewer = $('viewer');
let shown = null, moving = false, returnTo = null;

const clip = r => `inset(${r.y}px ${innerWidth - r.x - r.width}px ${innerHeight - r.y - r.height}px ${r.x}px)`;
const bottomEdge = () => ({ x: 0, y: innerHeight, width: innerWidth, height: 0 });
const onDeck = () => deck && !body.classList.contains('is-list');

function load(site) {
  // iframe を毎回作り直し、中のページ移動がブラウザの履歴に残らないようにする
  const frame = document.createElement('iframe');
  frame.title = site.title;
  frame.src = site.url;
  viewer.querySelector('.frame').replaceChildren(frame);
  $('viewer-title').textContent = site.title;
  $('external').href = site.url;
}

async function open(site, { push = true } = {}) {
  if (opensOutside(site)) { window.open(site.url, '_blank', 'noopener'); return; }
  if (moving || shown) return;
  moving = true;
  shown = site;
  returnTo = document.activeElement;
  if (push) history.pushState({ site: site.id }, '', '#' + site.id);
  load(site);
  peek(null);
  const fromDeck = onDeck();
  if (fromDeck) await deck.present(site.id);
  const from = fromDeck ? deck.getActiveRect() : bottomEdge();
  viewer.hidden = false;
  const timing = { duration: still ? 1 : 950, easing: EASE };
  if (fromDeck && !still) {
    // 札の絵を広げながら、読み込んだ本物のサイトへ入れ替える
    const shot = $('shot');
    shot.style.backgroundImage = `url(${site.img})`;
    shot.hidden = false;
    const box = (x, y, w, h) => ({ left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
    const bar = viewer.querySelector('.viewer-bar').offsetHeight;
    shot.animate([
      { ...box(from.x, from.y, from.width, from.height), opacity: 1 },
      { opacity: 1, offset: .35 },
      { ...box(0, bar, innerWidth, innerHeight - bar), opacity: 0 },
    ], timing).finished.then(() => { shot.hidden = true; });
  }
  await viewer.animate([{ clipPath: clip(from) }, { clipPath: 'inset(0)' }], timing).finished;
  deck?.pause();
  moving = false;
  $('back').focus({ preventScroll: true });
  if (location.hash.slice(1) !== site.id) close(); // 開いている途中で「戻る」が押された
}

async function close() {
  if (moving || !shown) return;
  moving = true;
  deck?.resume();
  const toDeck = onDeck();
  const to = toDeck ? deck.getActiveRect() : bottomEdge();
  await viewer.animate([{ clipPath: 'inset(0)' }, { clipPath: clip(to) }], { duration: still ? 1 : 800, easing: EASE }).finished;
  viewer.hidden = true;
  viewer.querySelector('.frame').replaceChildren();
  shown = null;
  if (deck) await deck.dismiss();
  moving = false;
  (returnTo?.isConnected ? returnTo : $('deck')).focus({ preventScroll: true });
}

function leave() {
  if (moving || !shown) return;
  if (history.state?.site) history.back();
  else { history.replaceState(null, '', location.pathname); close(); }
}

$('back').onclick = leave;
addEventListener('popstate', () => {
  const site = byId.get(location.hash.slice(1));
  if (!site) close();
  else if (!shown) show(site);
});

// 札をそのサイトまで送ってから開く（URL で直接来たとき・「進む」のとき）
async function show(site) {
  if (onDeck()) {
    if (!deck.visibleItems().some(s => s.id === site.id)) filter('all');
    deck.setIndex(deck.visibleItems().findIndex(s => s.id === site.id), { immediate: true });
  }
  await open(site, { push: false });
}

viewer.querySelectorAll('[data-size]').forEach(b => {
  b.onclick = () => {
    viewer.querySelectorAll('[data-size]').forEach(x => x.setAttribute('aria-pressed', x === b));
    viewer.classList.toggle('is-phone', b.dataset.size === 'sp');
  };
});

/* ---------- 一覧 ---------- */
function ink(color) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255)
    .map(v => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4));
  return .2126 * r + .7152 * g + .0722 * b > .19 ? '#131415' : '#fff';
}

function peek(row) {
  const img = $('peek');
  if (!row || !matchMedia('(hover: hover) and (min-width: 761px)').matches) { img.hidden = true; return; }
  const r = row.getBoundingClientRect();
  const src = `assets/shots/${row.dataset.id}.webp`;
  if (img.getAttribute('src') !== src) img.src = src;
  const y = Math.max(16, Math.min(innerHeight - 320, r.top + r.height / 2 - 152));
  img.style.translate = `0 ${y}px`;
  img.hidden = false;
}

const list = $('list');
const pinnedFirst = sites => [...sites].sort((a, b) => pinned.includes(b.id) - pinned.includes(a.id));
for (const [title, sites] of [['制作集', pinnedFirst(works)], ['参考サイト', pinnedFirst(references)]]) {
  if (!sites.length) continue;
  const section = document.createElement('section');
  const h = document.createElement('h3');
  h.textContent = title;
  section.append(h);
  for (const site of sites) {
    const row = document.createElement(opensOutside(site) ? 'a' : 'button');
    row.className = 'row';
    row.dataset.id = site.id;
    row.style.setProperty('--c', site.color);
    row.style.setProperty('--on', ink(site.color));
    if (opensOutside(site)) Object.assign(row, { href: site.url, target: '_blank', rel: 'noopener' });
    else { row.type = 'button'; row.onclick = () => open(byId.get(site.id)); }
    for (const [tag, text, cls] of [['b', site.title], ['span', site.note, 'row-note'], ['span', site.industry]]) {
      const el = document.createElement(tag);
      el.textContent = text;
      if (cls) el.className = cls;
      row.append(el);
    }
    row.onpointerenter = () => peek(row);
    section.append(row);
  }
  list.append(section);
}
list.onpointerleave = () => peek(null);
list.addEventListener('scroll', () => peek(null), { passive: true });

/* ---------- 切り替えと絞り込み ---------- */
function view(name) {
  const isList = name === 'list';
  body.classList.toggle('is-list', isList);
  list.inert = !isList;
  peek(null);
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === name));
  if (isList) setTimeout(() => onDeck() || deck?.pause(), 950);
  else deck?.resume();
}
document.querySelectorAll('[data-view]').forEach(b => { b.onclick = () => view(b.dataset.view); });

function filter(key) {
  for (const b of $('filter').children) {
    b.setAttribute('aria-pressed', b.dataset.key === key);
    if (b.dataset.key === key) b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: still ? 'auto' : 'smooth' });
  }
  deck?.setFilter(key === 'all' ? null : items.filter(s => belongs(s, key)).map(s => s.id));
  for (const section of list.children) {
    const rows = [...section.querySelectorAll('.row')];
    rows.forEach(r => { r.hidden = !belongs(byId.get(r.dataset.id), key); });
    section.hidden = rows.every(r => r.hidden);
  }
  list.scrollTop = 0;
  if (body.classList.contains('is-intro') && ready) describe(active);
}
for (const { key, label } of categories) {
  // 1件もない分類と、全部が制作サイトのときの「制作集」は出さない
  const count = items.filter(s => belongs(s, key)).length;
  if (key !== 'all' && (!count || count === items.length)) continue;
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.key = key;
  b.textContent = label;
  b.setAttribute('aria-pressed', key === 'all');
  b.onclick = () => filter(key);
  $('filter').append(b);
}
$('home').onclick = () => { view('deck'); filter('all'); };

addEventListener('keydown', e => {
  if (shown) { if (e.key === 'Escape') leave(); return; }
  if (!onDeck() || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'ArrowRight') deck.step(1);
  if (e.key === 'ArrowLeft') deck.step(-1);
  if (e.key === 'Enter' && e.target === $('deck')) open(active);
});

/* ---------- 開始 ---------- */
const narrow = matchMedia('(max-width: 760px), (max-width: 1024px) and (orientation: portrait)');
const layout = () => narrow.matches
  ? { anchor: { x: .5, height: .45 }, top: .26, pivot: .89 }
  : { anchor: { x: .72, height: .52 }, top: .1, pivot: .93 };
const first = items.findIndex(s => s.id === START);
const direct = byId.get(location.hash.slice(1));
let ready = false;

// 同じタブで2回目以降に開いたときは、読み込みの演出を短くする
const seen = sessionStorage.getItem('seen');
sessionStorage.setItem('seen', '1');
const made = references.filter(s => !s.url.startsWith('sites/site.dc.html')).length;
const ring = items.slice(0, works.length + made);
const loader = createLoader($('loader'), ring.map(s => s.color), first, { still, minimum: seen ? 450 : 1500 });
$('loader').classList.add('is-drawn');
body.classList.add('is-closed');

// 日本語の書体は文字ごとに分かれて届く。めくったときに書体が入れ替わって見えないよう、使う文字を先に読む
const words = (family, text) => document.fonts.load(`500 20px "${family}"`, text);
const fonts = Promise.all([
  document.fonts.load('400 80px "Bodoni Moda"', 'Kaname'),
  words('Shippori Mincho B1', $('hero').textContent + items.map(s => s.title).join('')),
  words('Zen Kaku Gothic New', items.map(s => s.note + s.industry).join('')),
]).catch(() => {});

async function start() {
  const { createDeck } = await import('./deck.js');
  loader.progress(.1);
  deck = await createDeck($('deck'), items, {
    ...layout(),
    sheet: 'assets/thumbs.webp',
    initial: first,
    reducedMotion: still,
    onProgress: p => loader.progress(.1 + p * .9),
    onActive: site => {
      if (!site || site.id === active.id) return;
      active = site;
      if (ready) describe(site);
    },
    onSelect: site => open(site),
  });
  addEventListener('resize', () => deck.setLayout(layout()));
  await Promise.race([fonts, wait(1500)]);
  await loader.filled();

  const card = deck.getActiveRect();
  const folding = loader.fold({ ...card, foot: innerHeight * layout().pivot + card.width * .06 });
  setTimeout(() => lines($('hero'), 'in'), still ? 0 : 620);
  await folding;
  loader.remove(320);
  body.classList.remove('is-closed');
  await deck.open();
  ready = true;
  if (active.id !== START) describe(active);
  if (direct) show(direct);
}

start().catch(async error => {
  // 3D が使えない環境では、一覧だけで見られるようにする
  console.error(error);
  deck = undefined;
  $('deck').hidden = true;
  document.querySelector('[data-view]').parentElement.hidden = true;
  view('list');
  await loader.filled();
  await loader.remove(400);
  if (direct) open(direct, { push: false });
});
