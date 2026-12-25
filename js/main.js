import { World, roams } from './physics.js';
import { Match } from './match.js';
import { LEVELS, JUGGLE, RALLY } from './levels.js';
import { Bot } from './bot.js';
import * as art from './art.js';
import { Room } from './room.js';
import { openPurse } from './purse.js';
import { SKINS, find, howTo, isOpen } from './skins.js';
import { play, buzz, unlock, setMuted } from './audio.js';

const $ = (id) => document.getElementById(id);
const canvas = $('table'), g = canvas.getContext('2d', { alpha: false });
const upright = matchMedia('(orientation: portrait) and (pointer: coarse)'); // style.css has the same rule
const waiting = () => upright.matches && screen !== 'menu'; // only playing needs it sideways
const DEMO = { id: 'demo', need: Infinity, scene: () => ({}) };

const store = (() => {
  let d = {};
  try { d = JSON.parse(localStorage.getItem('flicker')) || {}; } catch { /* private mode */ }
  d.stars ||= {};
  d.skin ||= {};
  d.known ||= []; // skins the player has been told about
  d.save = () => { try { localStorage.setItem('flicker', JSON.stringify({ ...d, save: undefined })); } catch { /* same */ } };
  return d;
})();
setMuted(!!store.muted);

let screen = 'menu', level = DEMO, world, match, bot;
let view = { w: 0, h: 0, dpr: 1 }, box = { x: 0, y: 0, w: 1, h: 1 };
let diner; // the start screen's room
let napkin = 0, rails = 0; // how far they are faded in
let moved = new Map(); // things on the table now -> the ones they replace from the last pass
let room, coinArt, sceneAt = 0;
let effects = [];
let leaving = { obstacles: [], patches: [] }; // the previous table, on its way out
let current = leaving; // what is on the table now
let shown = {}; // mats as drawn, easing towards their real size
let comboAt = 0;
let lastRun = ''; // how the previous rally went, shown until the next flick

const pips = (n, of) => Array.from({ length: of }, (_, i) => `<i class="pip${i < n ? ' on' : ''}"></i>`).join('');
const rating = (n) => `<span class="rating" role="img" aria-label="${n} of 3">${pips(n, 3)}</span>`;

// ---- skins and what unlocks them ---------------------------------------------

const stats = () => ({ ...store, stars: Object.values(store.stars).reduce((a, b) => a + b, 0) });
const skin = (kind) => find(kind, store.skin[kind], stats());

// Skins opened since last time, a few at a time; any others wait for the next purse.
function unlocks() {
  const now = stats(), fresh = [];
  for (const [kind, { list }] of Object.entries(SKINS)) for (const s of list) {
    const key = `${kind}:${s.id}`;
    if (!s.need || !isOpen(s, now) || store.known.includes(key) || fresh.length === 3) continue;
    store.known.push(key);
    fresh.push({ kind, skin: s });
  }
  if (fresh.length) store.save();
  return fresh;
}

function wear(kind, s) {
  store.skin[kind] = s.id;
  store.save();
  redraw();
}

function celebrate() {
  const fresh = unlocks();
  if (fresh.length) openPurse(fresh, { wear, wearing: (kind, s) => skin(kind) === s, picture });
}

// A skin drawn into an 84 by 60 area.
function picture(p, kind, s) {
  p.save();
  if (kind === 'coin') art.drawCoin(p, art.makeCoin(27, 3, s), { x: 42, y: 29, angle: 0 });
  else {
    const [x, w] = kind === 'board' ? [21, 42] : [0, 84];
    p.beginPath(); p.roundRect(x, 1, w, 58, 4); p.clip();
    p.translate(x, 1);
    p.scale(0.5, 0.5);
    s.paint(p, w * 2, 116);
  }
  p.restore();
}

function renderSkins() {
  const now = stats();
  $('racks').replaceChildren(...Object.entries(SKINS).flatMap(([kind, { title, list }]) => {
    const h = document.createElement('h3'), rack = document.createElement('div');
    h.textContent = title;
    rack.className = 'rack';
    for (const s of list) {
      const b = document.createElement('button'), c = document.createElement('canvas'), open = isOpen(s, now);
      c.width = 168; c.height = 120;
      const p = c.getContext('2d');
      p.scale(2, 2);
      picture(p, kind, s);
      b.append(c, open ? s.name : howTo(s));
      b.disabled = !open;
      b.setAttribute('aria-pressed', skin(kind) === s);
      b.onclick = () => { wear(kind, s); renderSkins(); };
      rack.append(b);
    }
    return [h, rack];
  }));
}

// ---- layout ----------------------------------------------------------------

function layout() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
  const pad = getComputedStyle($('safe'));
  const s = Object.fromEntries(['Top', 'Right', 'Bottom', 'Left'].map((k) => [k, parseFloat(pad[`padding${k}`]) || 0]));
  view = { w, h, dpr };
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const side = Math.max(16, s.Left, s.Right), wide = w > h, home = $('home').style;

  if (screen === 'menu') {
    // The demo is a small game of its own, shown on a table in a room.
    box = { x: 0, y: 0, w: 620, h: 230 };
    const cardW = 270, cardH = 290;
    if (wide) {
      const left = w - Math.max(20, side) - cardW;
      Object.assign(home, { left: `${left}px`, top: `${Math.max(8, (h - cardH) / 2)}px`, width: `${cardW}px`, bottom: 'auto' });
      diner = new Room({ w, h, dpr, cx: left * 0.5, cy: h * 0.65, k: Math.min(left / 780, h / 500) });
    } else {
      // Upright, the card fills the bottom of the screen from side to side, and the arms end behind it.
      const top = h - cardH - s.Bottom;
      Object.assign(home, { left: 0, top: `${top}px`, width: '100%', bottom: 0 });
      diner = new Room({ w, h, dpr, cx: w * 0.5, cy: top * 0.62, k: Math.min(w / 690, top / 560) });
    }
  } else {
    // Edge to edge, apart from the table's own rim and a little room for the notch and home bar.
    const mx = Math.max(9, side - 22), mt = Math.max(9, s.Top), mb = Math.max(9, s.Bottom * 0.6);
    const tw = w - mx * 2, room = h - mt - mb, th = Math.min(room, wide ? tw * 0.7 : tw * 0.9);
    box = { x: mx, y: mt + (room - th) / 2, w: tw, h: th };
  }
  const hint = $('hint').style;
  hint.left = `${box.x + box.w / 2}px`;
  hint.top = `${box.y + box.h - 14}px`;

  $('back').style.left = `${box.x + box.w * 0.28 + 28}px`;
  $('back').style.top = `${box.y + 2}px`;

  if (world) {
    const kx = box.w / world.W, ky = box.h / world.H;
    world.resize(box.w, box.h);
    for (const c of world.coins) { c.x *= kx; c.y *= ky; c.hist.length = 0; }
    match.scene = null;
    match.build();
  }
  redraw();
}

function redraw() {
  if (!world) return;
  if (screen !== 'menu') room = art.drawRoom(view.w, view.h, view.dpr, box, skin('table'));
  if (screen === 'menu') diner.build(world, skin('table'), skin('board'));
  const coin = skin('coin');
  if (coinArt?.R !== world.R || coinArt.dpr !== view.dpr || coinArt.id !== coin.id) {
    coinArt = { ...art.makeCoin(world.R, view.dpr, coin), dpr: view.dpr, id: coin.id };
  }
}

art.ready.then(redraw);

// ---- rounds ----------------------------------------------------------------

function start(next, note = '', view = 'home') {
  if (next !== level) napkin = 0;
  level = next;
  lastRun = note;
  screen = next === DEMO ? 'menu' : 'play';
  document.body.dataset.screen = screen;
  world = match = null;
  layout();
  deal();
  if (screen === 'menu') show(view);
}

function deal() {
  effects = [];
  leaving = current = { obstacles: [], patches: [] };
  moved = new Map();
  shown = {};
  match = null;
  world = new World(box.w, box.h, onWorld);
  match = new Match(world, level, onMatch);
  bot = level === DEMO ? new Bot(world, { sloppy: 16, pause: 0.5 }) : null;
  redraw();
}

function show(view) {
  $('menu').dataset.view = view;
  if (view === 'home') {
    $('best').textContent = store.score ? `High score ${store.score}` : '';
    $('sound').textContent = store.muted ? 'Sound is off' : 'Sound is on';
  } else if (view === 'tests') {
    $('levels').innerHTML = LEVELS.map((l, i) =>
      `<li><button data-i="${i}"><span>${l.name}</span>${rating(store.stars[l.id] || 0)}</button></li>`).join('');
  } else {
    renderSkins();
  }
}

function leave() {
  globalThis.screen.orientation?.unlock?.();
  start(DEMO, '', level.rally ? 'home' : 'tests');
}
// Rally and juggling each keep their own best.
const bestOf = (l) => store[l === JUGGLE ? 'juggle' : 'score'] || 0;

function hint() {
  let text = '';
  if (screen === 'play' && !match.over && !match.n) {
    const c = world.coins[0], learning = level.id === 'first' || (level === RALLY && !store.score);
    if (lastRun && match.startedAt === null) text = lastRun;
    else if (!learning) text = match.startedAt === null ? level.goal ?? '' : '';
    else if (c?.state === 'slide' && c.from) text = 'Press it with your other finger';
    else if (c?.state === 'held') text = 'Swipe across and let go';
    else if (c?.state === 'idle') text = 'Put a finger on the coin';
  }
  if ($('hint').dataset.text !== text) {
    $('hint').dataset.text = text;
    if (text) $('hint').textContent = text;
    $('hint').classList.toggle('on', !!text);
  }
}

function panel(title, text, buttons, stars) {
  screen = 'panel';
  document.body.dataset.screen = screen;
  releaseAll();
  play.slide(0);
  $('panel-title').textContent = title;
  $('panel-text').textContent = text;
  $('panel-rating').innerHTML = stars === undefined ? '' : rating(stars);
  $('panel-buttons').replaceChildren(...buttons.map(([label, fn], i) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.className = i ? '' : 'main';
    b.onclick = fn;
    return b;
  }));
}

function finished({ stars }) {
  const round = match;
  setTimeout(() => {
    if (match !== round || screen !== 'play') return;
    const menu = ['Menu', leave], again = ['Again', () => start(level)];
    if (stars > (store.stars[level.id] || 0)) { store.stars[level.id] = stars; store.save(); }
    const next = LEVELS[LEVELS.indexOf(level) + 1];
    const how = level.times ? `${round.elapsed.toFixed(1)} seconds. Three coins for ${level.times[0]} or less.`
      : `${round.perfects} of ${level.need} perfect.${stars < 3 ? ` Three coins for ${round.perfectsFor(3)}.` : ''}`;
    panel(level.name, how, next ? [['Next', () => start(next)], again, menu] : [again, menu], stars);
    celebrate();
  }, 700);
}

// One miss and the table is laid again, ready to go.
function failed() {
  const round = match, best = bestOf(level);
  setTimeout(() => {
    if (match !== round || screen === 'panel') return;
    if (level === DEMO) { deal(); return; }
    const { score } = round, points = `${score} ${score === 1 ? 'point' : 'points'}`;
    if (level.rally && score > best) { store[level === JUGGLE ? 'juggle' : 'score'] = score; store.save(); }
    const result = !level.rally || !score ? '' : score > best ? `${points}. Your best yet` : `${points}. Best is ${best}`;
    start(level, result);
    celebrate();
  }, 900);
}

// ---- events from the simulation ---------------------------------------------

const inPlay = () => screen === 'play';

function onWorld(type, e) {
  match?.handle(type, e);
  if (!inPlay()) return;
  if (type === 'flick') { play.flick(e.speed); buzz(8); }
  else if (type === 'grab') play.press();
  else if (type === 'clink') { play.clink(e.kind, e.hit); if (e.hit > 100) spark(e.x, e.y, '#fff', 5); }
  else if (type === 'drop') play.floor();
  else if (type === 'splash') { play.splash(); spark(e.coin.x, e.coin.y, '#5b2f16', 22); }
  else if (type === 'crack') play.crack();
  else if (type === 'shatter') { play.shatter(); buzz(20); for (const color of ['#fffaf0', '#2f6fa8', '#dcebf5']) spark(e.obstacle.x, e.obstacle.y, color, 12); }
  else if (type === 'bump') { buzz(25); say('Bumped'); }
  else if (type === 'block') play.clink('mug', e.hit * 0.3);
  else if (type === 'squirt') { play.press(); say('Only the rim'); }
  else if (type === 'nohands') say('Hands on the mats');
}

// Things of the same kind glide to their new places, each from the nearest old one. Only the rest come and go.
function pairUp() {
  moved = new Map();
  const old = new Set(leaving.obstacles);
  for (const o of current.obstacles) {
    let best = old.has(o) ? o : null, near = Infinity;
    if (!best) for (const q of old) {
      const d = Math.hypot(q.x - o.x, q.y - o.y);
      if (q.kind === o.kind && roams(q) === roams(o) && !current.obstacles.includes(q) && d < near) { best = q; near = d; }
    }
    if (best) { moved.set(o, best); old.delete(best); }
  }
}

function onMatch(type, e) {
  if (type === 'scene') {
    if (world) {
      leaving = { obstacles: current.obstacles, patches: current.patches };
      current = { obstacles: e.obstacles ?? [], patches: e.patches ?? [] };
      sceneAt = world.time;
      pairUp();
      if (e.spilled && inPlay()) { play.splash(); spark(e.spilled.x, e.spilled.y, '#5b2f16', 16); }
    }
    return;
  }
  if (type === 'pass') {
    ring(e.coin, e.quality === 'perfect' ? '#d99a1c' : '#2f8f86');
    if (e.quality === 'perfect') spark(e.coin.x, e.coin.y, '#eab23a', 12);
  }
  if (type === 'fail') failed();
  if (!inPlay()) return;
  if (type === 'pass') {
    play.catch(e.quality, e.streak);
    comboAt = now();
    store.catches = (store.catches || 0) + 1;
    if (level.rally) store.combo = Math.max(store.combo || 0, match.combo);
    store.save();
    buzz(e.quality === 'perfect' ? [12, 30, 18] : 12);
    const word = { perfect: 'Perfect', good: 'Good', rim: 'Just' }[e.quality];
    say(e.juggled && level === JUGGLE ? `${word} juggle` : level.rally ? word : `${word} ${match.n}/${level.need}`);
  } else if (type === 'fail') {
    play.foul();
    buzz(40);
    say(e.text, '#c8322b');
  } else if (type === 'stopped') { play.foul(); say(e.text); }
  else if (type === 'finish') { play.win(); finished(e); }
}

// ---- effects ----------------------------------------------------------------

const now = () => performance.now() / 1000;
// Words appear between the mats, never under a hand.
const say = (text, color = '#17393b') => {
  effects = effects.filter((f) => f.kind !== 'say');
  effects.push({ kind: 'say', text, color, t: now(), life: 0.9 });
};
const ring = (c, color) => effects.push({ kind: 'ring', x: c.x, y: c.y, color, t: now(), life: 0.4 });
function spark(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 7, v = 60 + Math.random() * 160;
    effects.push({ kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, color, t: now(), life: 0.35 });
  }
}

function drawEffects(t) {
  effects = effects.filter((f) => t - f.t < f.life);
  for (const f of effects) {
    const k = (t - f.t) / f.life, out = 1 - (1 - k) ** 3;
    g.globalAlpha = Math.min(1, (1 - k) * 2.5);
    if (f.kind === 'ring') {
      g.strokeStyle = f.color;
      g.lineWidth = 7 * (1 - k);
      g.beginPath(); g.arc(f.x, f.y, world.R * (1 + out * 1.4), 0, 7); g.stroke();
    } else if (f.kind === 'spark') {
      g.fillStyle = f.color;
      g.beginPath(); g.arc(f.x + f.vx * out * 0.35, f.y + f.vy * out * 0.35, 3.2 * (1 - k), 0, 7); g.fill();
    } else {
      const pop = k < 0.12 ? 0.7 + k * 2.5 : 1, x = box.w / 2, y = box.w < 500 ? 98 : 72;
      g.font = `${Math.min(32, box.w * 0.06) * pop}px Shrikhand, serif`;
      g.textAlign = 'center';
      g.lineWidth = 7;
      g.lineJoin = 'round';
      g.strokeStyle = '#fffaf0';
      g.strokeText(f.text, x, y - out * 10);
      g.fillStyle = f.color;
      g.fillText(f.text, x, y - out * 10);
    }
  }
  g.globalAlpha = 1;
}

// ---- drawing ----------------------------------------------------------------

function trail(c) {
  if (c.state !== 'slide' || c.hist.length < 2) return;
  const h = c.hist, n = h.length;
  g.lineCap = 'round';
  g.strokeStyle = '#fff6d8';
  for (let i = 1; i < n; i++) {
    g.globalAlpha = (i / n) * 0.45;
    g.lineWidth = world.R * 1.5 * (i / n);
    g.beginPath(); g.moveTo(h[i - 1].x, h[i - 1].y); g.lineTo(h[i].x, h[i].y); g.stroke();
  }
  g.globalAlpha = 1;
}

function draw() {
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (screen === 'menu') { diner.draw(g, world, skin('coin').id); return; }
  g.drawImage(room, 0, 0);
  g.setTransform(view.dpr, 0, 0, view.dpr, box.x * view.dpr, box.y * view.dpr);
  const s = match.scene, age = world.time - sceneAt;
  const pop = Math.min(1, age / 0.18), bounce = pop < 1 ? pop * (1.6 - 0.6 * pop) : 1;
  let clock = null;
  const board = skin('board');
  const falling = world.coins.filter((c) => c.state === 'fall');

  rails = Math.max(0, Math.min(1, rails + (world.rails ? 0.1 : -0.1)));
  if (rails) art.drawRails(g, world.W, world.H, rails);
  for (const side of ['L', 'R']) {
    const m = world.mat(side), was = shown[side] ??= { ...m };
    for (const k in m) was[k] += (m[k] - was[k]) * 0.2;
    art.drawMat(g, was, board, m);
  }
  // Things already on the table glide to their new places; others grow in or shrink away.
  const glide = Math.min(1, age / 0.35), ease = glide * glide * (3 - 2 * glide);
  if (glide < 1) leaving.patches.forEach((p) => { if (!world.patches.includes(p)) art.drawPatch(g, p, 1 - ease); });
  world.patches.forEach((p) => art.drawPatch(g, p, leaving.patches.includes(p) ? 1 : ease));
  if (s.coaster) art.drawCoaster(g, s.coaster, bounce);
  for (const c of world.coins) trail(c);
  for (const c of world.coins) {
    if (c.state === 'fall') continue;
    const t = world.time - c.rockAt;
    art.drawCoin(g, coinArt, c, { tilt: c.rock * Math.exp(-t * 6) * Math.sin(t * 34), alpha: Math.min(1, (world.time - c.born) / 0.12) });
    const left = match.clock(c);
    if (left !== null) clock = Math.min(left, clock ?? 1);
  }
  for (const c of falling) {
    const k = Math.min(1, c.fall / 0.5);
    art.drawCoin(g, coinArt, { ...c, z: 0 }, { scale: 1 - k * 0.55, alpha: c.fall < 0.5 ? 1 : Math.max(0, 1 - (c.fall - 0.5) * 4) });
  }
  const kept = new Set(moved.values());
  if (glide < 1) for (const o of leaving.obstacles) if (!kept.has(o)) art.drawObstacle(g, o, 1 - ease);
  world.obstacles.forEach((o) => {
    const was = moved.get(o);
    if (was && was !== o && was.r !== o.r && glide < 1) o = { ...o, r: was.r + (o.r - was.r) * ease };
    art.drawObstacle(g, o, was ? 1 : bounce, ...(was && !roams(o) ? [was.x + (o.x - was.x) * ease, was.y + (o.y - was.y) * ease] : [o.x, o.y]));
  });
  // The napkin is laid once and stays until the table changes.
  napkin = Math.max(0, Math.min(1, napkin + (s.napkin ? 0.1 : -0.1)));
  const cover = (world.W - world.matW * 2) * 0.8;
  if (napkin) art.drawNapkin(g, (world.W - cover) / 2, cover, world.H, napkin);
  const kick = Math.max(0, 1 - (now() - comboAt) / 0.25);
  if (level.rally && match.combo > 1) art.drawCombo(g, world.W, world.H, match.combo, kick);
  if (level.rally && match.score) art.drawScore(g, world.W, world.matW, match.score, kick);
  if (clock !== null) art.drawClock(g, world.W, clock);
  drawEffects(now());
}

let last = 0;
function frame(ms) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (ms - last) / 1000);
  last = ms;
  if (!world || dt <= 0 || waiting()) return;
  if (screen !== 'panel') {
    bot?.update();
    world.step(dt);
    match.update();
    if (inPlay()) play.slide(Math.max(0, ...world.coins.map((c) => (c.state === 'slide' ? Math.hypot(c.vx, c.vy) : 0))));
  }
  hint();
  draw();
}

// ---- input -------------------------------------------------------------------

const at = (e) => [e.clientX - box.x, e.clientY - box.y, e.timeStamp / 1000];

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (inPlay() && !match.over) world.fingerDown(e.pointerId, ...at(e));
});
addEventListener('pointermove', (e) => {
  if (!inPlay()) return;
  const all = e.getCoalescedEvents?.() ?? [];
  for (const p of all.length ? all : [e]) world.fingerMove(e.pointerId, ...at(p));
});
addEventListener('pointerup', (e) => { if (inPlay()) world.fingerUp(e.pointerId, e.timeStamp / 1000); });
addEventListener('pointercancel', (e) => world?.fingerUp(e.pointerId, 0, true));
function releaseAll() { for (const id of [...world.fingers.keys()]) world.fingerUp(id, 0, true); }

// Keep Safari from scrolling, zooming or going back mid-flick.
canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
for (const type of ['gesturestart', 'contextmenu']) document.addEventListener(type, (e) => e.preventDefault());
for (const type of ['pointerdown', 'pointerup', 'touchend', 'click']) addEventListener(type, unlock, { passive: true });

const screenLock = globalThis.screen.orientation?.lock?.bind(globalThis.screen.orientation);

// Hides the browser's bars where that's possible (Android; iPhones only from the home screen).
function goFull() {
  if (matchMedia('(pointer: coarse)').matches && !document.fullscreenElement) {
    // Android can also be told to stay sideways once it's full screen.
    document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.then(() => screenLock?.('landscape')).catch(() => {});
  }
}

$('back').onclick = () => { play.slide(0); leave(); };
$('to-tests').onclick = () => show('tests');
$('to-skins').onclick = () => show('skins');
document.querySelectorAll('.home').forEach((b) => { b.onclick = () => show('home'); });
$('play').onclick = () => { goFull(); start(RALLY); };
$('juggle').onclick = () => { goFull(); start(JUGGLE); };
$('levels').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) { goFull(); start(LEVELS[b.dataset.i]); }
};
$('sound').onclick = () => { store.muted = !store.muted; setMuted(store.muted); store.save(); show('home'); };
document.addEventListener('visibilitychange', () => { if (document.hidden && world) { play.slide(0); releaseAll(); } });
function turned() {
  if (!world) return;
  play.slide(0);
  releaseAll();
  if (!waiting() && (view.w !== innerWidth || view.h !== innerHeight)) layout();
}
addEventListener('resize', turned);
upright.addEventListener('change', turned);
$('turn').onclick = goFull;
$('turn-back').onclick = (e) => { e.stopPropagation(); leave(); };

document.fonts.load('20px Shrikhand').finally(() => {
  start(DEMO);
  requestAnimationFrame(frame);
});
Room.ready.then(redraw);

// Offline play. Only works on the game's own address, over https.
navigator.serviceWorker?.register('sw.js').catch(() => {});
