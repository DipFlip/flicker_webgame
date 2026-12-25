import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { World } from '../js/physics.js';
import { Match } from '../js/match.js';
import { JUGGLE, LEVELS, RALLY, dryLane } from '../js/levels.js';
import { SKINS, find, howTo } from '../js/skins.js';
import { drawObstacle } from '../js/art.js';
import { Bot, speedFor, straight } from '../js/bot.js';

const SCREENS = { phone: [794, 366], 'small phone': [550, 302], tablet: [1006, 704] };

function play(level, [W, H], opts, seconds = 90) {
  let match;
  const log = [];
  const world = new World(W, H, (type, e) => match?.handle(type, e));
  match = new Match(world, level, (type, e) => log.push(e?.text ?? type));
  const bot = new Bot(world, { ...opts, aim: (w, c, side) => (opts.aim ?? straight)(w, c, side, match) });
  while (!match.over && world.time < seconds) { bot.update(); world.step(1 / 60); match.update(); }
  return { match, log, world };
}

// Aim from (sx, y) at a point on the far side.
function aimAt(w, side, y, tx, ty, reach) {
  const sx = side === 'L' ? w.matW * 0.3 : w.W - w.matW * 0.3;
  return { y, dir: Math.atan2(ty - y, tx - sx), speed: speedFor(w, reach) };
}

// Looks ahead for a straight shot that clears everything on the table, or waits.
function plan(w, c, side, m) {
  const s = side === 'L' ? 1 : -1, speed = speedFor(w, w.W * 0.66), v0 = w.flickSpeed(speed), a = w.friction;
  const x0 = side === 'L' ? w.matW * 0.88 : w.W - w.matW * 0.88, wait = 0.2 + (w.matW * 0.6) / speed;
  const margin = (y) => { // how close it comes to touching anything
    let near = 99;
    for (let t = 0; t < v0 / a; t += 1 / 60) {
      const x = x0 + s * (v0 * t - (a * t * t) / 2);
      if ((side === 'L' ? x - (w.W - w.matW) : w.matW - x) > w.matW * 0.4) break;
      for (const o of w.obstacles) {
        const at = o.move ? o.move(w.time + wait + t) : o;
        near = Math.min(near, Math.hypot(at.x - x, at.y - y) - o.r - w.R);
      }
      for (const p of w.patches) near = Math.min(near, Math.hypot(p.x - x, p.y - y) - p.r);
    }
    return near;
  };
  const g = m.scene.gate;
  let best = null, room = w.obstacles.some((o) => o.move) ? 12 : 1;
  for (let y = w.R; y <= w.H - w.R; y += 4) {
    if (g && Math.abs(y - g.y) > g.gap / 2 - 4) continue;
    const near = margin(y);
    if (near > room) { room = near; best = y; }
  }
  return best === null ? null : { y: best, dir: side === 'L' ? 0 : Math.PI, speed };
}

// Tries shots on a copy of the table until one gets there. Finds bank shots too.
function search(w, c, side, m, tries = 400) {
  const from = w.mat(side), to = side === 'L' ? 'R' : 'L', flip = side === 'L' ? 0 : Math.PI;
  for (let i = 0; i < tries; i++) {
    const y = from.y0 + (from.y1 - from.y0) * (0.15 + 0.7 * Math.random());
    const lean = (i % 3 ? 0.95 : 0.3) * (Math.random() * 2 - 1);
    const shot = { y: Math.min(w.H - w.R, Math.max(w.R, y)), dir: flip + (side === 'L' ? lean : -lean), speed: speedFor(w, w.W * (0.66 + Math.random() * 0.5)) };
    if (works(w, c, to, shot, m)) return shot;
  }
  return null;
}
function works(w, c, to, shot, m) {
  const events = [], copy = new World(w.W, w.H, (type, e) => events.push([type, e]));
  copy.setScene({ ...m.scene, obstacles: w.obstacles.map((o) => ({ ...o })) });
  copy.time = w.time;
  const coin = copy.addCoin('L'), bot = new Bot(copy, { aim: () => shot, pause: 0 });
  Object.assign(coin, { x: c.x, y: c.y, since: -9 });
  while (copy.time < w.time + 7) {
    bot.update(); copy.step(1 / 60);
    for (const [type, e] of events.splice(0)) {
      if (type === 'grab' && e.side === to) return !m.level.check?.({ ...coin, x: e.x, y: e.y, offset: e.offset }, copy, m.scene);
      // A coin that comes back can be shot again: that's how plates are broken.
      if (type === 'drop' || type === 'bump' || (type === 'stop' && (!e.side || e.side === to))) return false;
    }
  }
  return false;
}

const AIMS = {
  double: search,
  bank: search,
  coaster: (w, c, s, m) => aimAt(w, s, m.scene.coaster.y, m.scene.coaster.x, m.scene.coaster.y, w.W * 0.66),
  gate: plan,
  saucer: plan,
  spill: plan,
  runaway: search,
  cups: search,
  straws: search,
  plates: search,
  squeeze: plan,
  special: search,
  soft: (w, c, s, m) => {
    const release = (s === 'L' ? 1 : -1) * w.matW * 0.7; // about where the swipe ends
    const x0 = s === 'L' ? release : w.W + release;
    return aimAt(w, s, w.H / 2, m.scene.coaster.x, w.H / 2, Math.abs(m.scene.coaster.x - x0));
  },
  rail: (w, c, s) => aimAt(w, s, w.H * 0.4, w.W / 2, w.R - w.H * 0.02, w.W * 0.8),
  boards: (w, c, s) => {
    const from = w.mat(s), to = w.mat(s === 'L' ? 'R' : 'L');
    return aimAt(w, s, (from.y0 + from.y1) / 2, (to.x0 + to.x1) / 2, (to.y0 + to.y1) / 2, w.W * 0.66);
  },
  change: (w, c, s) => {
    const y = w.H * (s === 'L' ? 0.25 : 0.75);
    return aimAt(w, s, y, w.W / 2, y, w.W * 0.66);
  },
};

for (const [name, size] of Object.entries(SCREENS)) {
  for (const level of LEVELS) {
    test(`${level.name} can be finished (${name})`, () => {
      const tries = [];
      for (let i = 0; i < 8; i++) {
        const { log } = play(level, size, { aim: AIMS[level.id], catchCoins: !level.stop });
        if (log.includes('finish')) return;
        tries.push(log.filter((l) => l !== 'scene').join(', '));
      }
      assert.fail(tries.join('\n'));
    });
  }

  test(`every rally table can be passed (${name})`, () => {
    for (let stage = 0; stage <= RALLY.tables * 2; stage++) {
      const level = { ...RALLY, need: RALLY.stage, scene: (w, n, to, prev) => RALLY.scene(w, stage * RALLY.stage + n, to, prev) };
      const logs = [];
      while (logs.length < 10 && !logs.at(-1)?.includes('finish')) logs.push(play(level, size, { aim: search, pause: 0 }).log);
      assert.ok(logs.at(-1).includes('finish'), `stage ${stage}: ${logs.join(' | ')}`);
    }
  });
}

test('a caught coin can be held forever in the main game, but not while juggling', () => {
  const holdOn = { aim: (w, c, s, m) => (m.n ? null : straight(w, c, s)) };
  const calm = play(RALLY, SCREENS.phone, holdOn, 60);
  assert.ok(calm.match.n === 1 && !calm.match.over);
  assert.equal(calm.match.clock(calm.world.coins[0]), null);
  assert.ok(play(JUGGLE, SCREENS.phone, holdOn, 60).log.includes('Too slow'));
});

test('holding still and lifting leaves the coin where it is', () => {
  const w = new World(790, 290);
  const c = w.addCoin('L');
  w.fingerDown(1, c.x, c.y, 0);
  w.step(0.3);
  w.fingerUp(1, 0.3);
  assert.equal(c.state, 'idle');
});

test('a finger that missed the coin cannot push it', () => {
  for (const moving of [false, true]) {
    const w = new World(794, 366), c = w.addCoin('L'), x = c.x, y = c.y;
    w.fingerDown(1, x, y - 120, 0);
    if (!moving) w.step(0.05);
    for (let i = 1; i <= 60; i++) { w.fingerMove(1, x, y - 120 + i * 4, i / 60); w.step(1 / 60); }
    assert.deepEqual([c.x, c.y, c.state], [x, y, 'idle']);
  }
});

test('a tap just ahead of the coin knocks it back, a finger lying in wait does not', () => {
  for (const [wait, back] of [[0, true], [0.5, false]]) {
    const w = new World(794, 366), c = w.addCoin('L');
    w.fingerDown(1, 700, 183, 0);
    for (let t = 0; t < wait; t += 1 / 60) w.step(1 / 60);
    c.x = 640;
    w.launch(c, 600, 0, 'L');
    for (let i = 0; i < 6; i++) w.step(1 / 60);
    assert.equal(c.vx < 0, back);
  }
});

test('salt and pepper stand about, with a straight way past them', () => {
  const w = new World(794, 366);
  let stacked = 0;
  for (let i = 0; i < 2000; i++) {
    const { obstacles: [a, b] } = RALLY.scene(w, 3 + (i % 3), 'R');
    if (Math.abs(a.x - b.x) < w.R) stacked++;
    for (const o of [a, b]) assert.ok(Math.abs(o.y - w.H / 2) > o.r + w.R);
  }
  assert.ok(stacked < 700, `${stacked} of 2000 above each other`);
  for (const [W, H] of Object.values(SCREENS)) { // later rounds, with small mats: there is always room
    const t = new World(W, H);
    for (let i = 0; i < 2000; i++) RALLY.scene(t, 3 * 13 + (i % 3), i % 2 ? 'R' : 'L');
  }
});

test('a coin drops in, hops after a hard knock and settles, without that changing its path', () => {
  const w = new World(794, 366), c = w.addCoin('L');
  assert.ok(c.z > 50);
  for (let i = 0; i < 90; i++) w.step(1 / 60);
  assert.deepEqual([c.z, c.vz], [0, 0]);
  w.launch(c, 0, 700, 'L');
  let top = 0;
  for (let i = 0; i < 180; i++) { w.step(1 / 60); top = Math.max(top, c.z); }
  assert.ok(top > 1 && top < 16, `hopped ${top}`);
  assert.equal(c.z, 0);
});

test('the coin cannot be carried across the table', () => {
  const w = new World(790, 290);
  const c = w.addCoin('L');
  w.fingerDown(1, c.x, c.y, 0);
  for (let i = 1; i <= 300; i++) { w.fingerMove(1, 110 + i, c.y, i / 60); w.step(1 / 60); }
  assert.ok(!c.held);
  assert.ok(c.x < w.W / 2);
});

// A person's swipes are uneven. Most of them should end up somewhere the other hand can catch.
for (const [name, [W, H]] of Object.entries(SCREENS)) test(`ordinary uneven swipes get across (${name})`, () => {
  let good = 0, all = 0;
  for (let v = 250 * Math.max(1, W / 794); v <= 3500; v += 125) for (let deg = -20; deg <= 20; deg += 4) {
    const events = [], w = new World(W, H, (t) => events.push(t)), c = w.addCoin('L'), a = (deg * Math.PI) / 180;
    const len = w.matW * 0.4, x = c.x, y = c.y;
    w.fingerDown(1, x, y, 0);
    for (let t = 0.008; v * t < len || t < 0.02; t += 0.008) w.fingerMove(1, x + Math.cos(a) * v * t, y + Math.sin(a) * v * t, t);
    w.fingerUp(1, w.fingers.get(1).samples.at(-1).t);
    let window = 0;
    for (let i = 0; i < 300; i++) { w.step(1 / 60); if (c.state === 'slide' && w.sideOf(c.x) === 'R') window += 1 / 60; }
    all++;
    if (!events.includes('drop') && window > 0.3) good++;
  }
  console.log(name, `${Math.round((good / all) * 100)}% of swipes are catchable`);
  assert.ok(good / all > 0.9);
});

// Straight swipes that end the way real ones do: shaky, slowing, with the finger rolling aside as it lifts.
function sloppyAim(random) {
  const errors = [];
  for (const [W, H] of Object.values(SCREENS)) for (const gap of [1 / 120, 1 / 60])
    for (let v = 500; v <= 2500; v += 250) for (let deg = -20; deg <= 20; deg += 5) for (const roll of [-1, -0.5, 0, 0.5, 1]) {
      let shot = null;
      const w = new World(W, H, (t, e) => { if (t === 'flick') shot ??= Math.atan2(e.coin.vy, e.coin.vx); });
      const c = w.addCoin('L'), a = (deg * Math.PI) / 180, x0 = c.x, y0 = c.y;
      let x = x0, y = y0, t = 0;
      const time = Math.max(0.065, (w.matW * 0.5) / v);
      w.fingerDown(1, x, y, 0);
      while (t < time + 0.025) {
        t += gap;
        const late = t > time - 0.005, dir = late ? a + roll : a, speed = late ? v * 0.5 : v;
        x += Math.cos(dir) * speed * gap;
        y += Math.sin(dir) * speed * gap;
        w.fingerMove(1, x + random() - 0.5, y + random() - 0.5, t);
      }
      w.fingerUp(1, t + 0.004);
      if (process.env.DEBUG && Math.abs(shot - a) * 57.3 > 9) console.log('BAD', W, (gap * 1000) | 0, v, deg, roll, ((shot - a) * 57.3) | 0);
      errors.push(shot === null ? 90 : Math.abs(shot - a) * 57.3);
    }
  errors.sort((p, q) => p - q);
  return { typical: errors[errors.length >> 1], bad: errors[Math.floor(errors.length * 0.95)] };
}

test('the coin follows the swipe, not the lift-off', () => {
  let seed = 7;
  const e = sloppyAim(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
  console.log(`aim error in degrees: typical ${e.typical.toFixed(1)}, worst 5% above ${e.bad.toFixed(1)}`);
  assert.ok(e.typical < 3 && e.bad < 9);
});

test('a curved swipe still slides straight', () => {
  const w = new World(794, 366), c = w.addCoin('L'), x = c.x, y = c.y;
  w.fingerDown(1, x, y, 0);
  for (let i = 1; i <= 12; i++) { const a = i * 0.06; w.fingerMove(1, x + 120 * Math.sin(a), y + 120 * (1 - Math.cos(a)), i / 120); }
  w.fingerUp(1, 0.1);
  const dir = Math.atan2(c.vy, c.vx);
  for (let i = 0; i < 20; i++) w.step(1 / 60);
  assert.ok(Math.abs(Math.atan2(c.vy, c.vx) - dir) < 1e-6);
});

test('one miss ends the attempt', () => {
  const { log } = play(LEVELS[0], SCREENS.phone, { aim: (w, c, s) => ({ y: w.H / 2, dir: s === 'L' ? 1.4 : 1.74, speed: 6000 }) });
  assert.deepEqual(log.filter((l) => l !== 'scene'), ['Dropped']);
});

test('a coin that stops before it is caught breaks the combo but not the run', () => {
  const calm = { ...RALLY, scene: () => ({}) };
  let match;
  const log = [], world = new World(...SCREENS.phone, (t, e) => match?.handle(t, e));
  match = new Match(world, calm, (type) => log.push(type));
  const bot = new Bot(world);
  while (match.combo < 3 && world.time < 60) { bot.update(); world.step(1 / 60); match.update(); }
  assert.equal(match.combo, 3);
  assert.ok(match.score >= 1 + 2 + 3);
  const { score } = match;
  bot.catchCoins = false;
  while (match.combo && world.time < 90) { bot.update(); world.step(1 / 60); match.update(); }
  assert.equal(match.combo, 0);
  assert.equal(match.score, score);
  assert.ok(!match.over && log.includes('stopped'));
  bot.catchCoins = true;
  while (!match.combo && world.time < 120) { bot.update(); world.step(1 / 60); match.update(); }
  assert.equal(match.combo, 1);
});

test('the cup carries on from pass to pass, and its stains stay put', () => {
  const w = new World(...SCREENS.phone), level = LEVELS.find((l) => l.id === 'spill');
  let scene = null, most = 0;
  for (let n = 0; n < 40; n++) {
    w.time = n * 1.37;
    const next = level.scene(w, n, n % 2 ? 'L' : 'R', scene);
    if (scene) assert.deepEqual(scene.obstacles[0].move(w.time), next.obstacles[0].move(w.time));
    for (const p of next.patches) if (p !== next.spilled) assert.ok(scene.patches.includes(p));
    assert.ok(dryLane(w, next.patches).size >= w.R * 1.6);
    most = Math.max(most, next.patches.length);
    scene = next;
  }
  assert.ok(most >= 2);
});

test('coffee stops a gentle pass but not a hard one', () => {
  for (const [W, H] of Object.values(SCREENS)) for (const [swipe, through] of [[500, false], [2600, true]]) {
    const w = new World(W, H), c = w.addCoin('L');
    w.setScene({ patches: [{ x: W / 2, y: c.y, r: Math.min(H * 0.15, W * 0.13) }] });
    w.launch(c, w.flickSpeed(swipe), 0, 'L');
    let reached = false;
    for (let i = 0; i < 300; i++) { w.step(1 / 60); reached ||= w.sideOf(c.x, 0, c.y) === 'R'; }
    assert.equal(reached, through, `${W}x${H} at ${swipe}`);
  }
});

test('roaming cups set off from the middle, carry on, and keep apart', () => {
  for (const id of ['runaway', 'cups']) {
    const w = new World(...SCREENS.phone), level = LEVELS.find((l) => l.id === id);
    let scene = null, near = Infinity, spots = [];
    for (let n = 0; n < 12; n++) {
      const next = level.scene(w, n, n % 2 ? 'L' : 'R', scene);
      if (scene) assert.deepEqual(next.obstacles, scene.obstacles);
      else for (const o of next.obstacles) assert.ok(Math.abs(o.x / w.W - 0.5) < 0.12 && Math.abs(o.y / w.H - 0.5) < 0.26);
      w.setScene(scene = next);
      for (let i = 0; i < 180; i++) {
        w.step(1 / 60);
        for (const [k, a] of w.obstacles.entries()) {
          assert.ok(a.x > a.r - 5 && a.x < w.W - a.r + 5 && a.y > a.r - 5 && a.y < w.H - a.r + 5);
          assert.ok(Math.abs(Math.hypot(a.vx, a.vy) - a.drift) < 1);
          if (spots[k]) assert.ok(Math.hypot(a.x - spots[k].x, a.y - spots[k].y) < 12, 'never jumps');
          spots[k] = { x: a.x, y: a.y };
          for (const b of w.obstacles.slice(k + 1)) near = Math.min(near, Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r);
        }
      }
    }
    assert.ok(near > -5);
  }
});

test('a plate cracks, then breaks and lets the coin through', () => {
  const log = [], w = new World(...SCREENS.phone, (t) => log.push(t)), c = w.addCoin('L');
  w.setScene(LEVELS.find((l) => l.id === 'plates').scene(w));
  const plates = w.obstacles.length, shoot = () => {
    Object.assign(c, { x: 110, y: w.obstacles[1].y });
    w.launch(c, w.flickSpeed(1200), 0, 'L');
    for (let i = 0; i < 240; i++) w.step(1 / 60);
  };
  shoot();
  assert.ok(log.includes('crack') && !log.includes('shatter'));
  assert.equal(w.sideOf(c.x), 'L', 'bounces back to be shot again');
  shoot();
  assert.ok(log.includes('shatter'));
  assert.equal(w.obstacles.length, plates - 1);
  assert.equal(w.sideOf(c.x), 'R');
});

test('a coin that runs into a cup comes straight back', () => {
  for (const off of [-0.6, -0.3, 0, 0.3, 0.6]) {
    const w = new World(...SCREENS.phone), c = w.addCoin('L'), r = 40;
    w.setScene({ obstacles: [{ kind: 'cup', x: w.W / 2, y: w.H / 2, r }] });
    c.y = w.H / 2 + off * (r + w.R);
    w.launch(c, w.flickSpeed(1200), 0, 'L');
    for (let i = 0; i < 240; i++) w.step(1 / 60);
    assert.equal(w.sideOf(c.x, 0, c.y), 'L', `hit ${off} off centre`);
  }
});

test('straws point from one card to the other, and a shot down the middle arrives', () => {
  const level = LEVELS.find((l) => l.id === 'straws');
  for (const [W, H] of Object.values(SCREENS)) for (const from of ['L', 'R']) for (let i = 0; i < 20; i++) {
    const w = new World(W, H), to = from === 'L' ? 'R' : 'L', mats = {};
    if (i % 2) mats[from] = level.scene(w, 0, from).mat;
    w.setScene({ mats });
    const s = level.scene(w, 1, to);
    w.setScene({ ...s, mats: { ...mats, [to]: s.mat } });
    const c = w.addCoin(from), a = w.mat(from), b = w.mat(to), dx = (b.x0 + b.x1 - a.x0 - a.x1) / 2, dy = (b.y0 + b.y1 - a.y0 - a.y1) / 2, d = Math.hypot(dx, dy);
    const v = Math.sqrt(2 * w.friction * d * 1.05);
    w.launch(c, (dx / d) * v, (dy / d) * v, from);
    let arrived = false;
    for (let k = 0; k < 240; k++) { w.step(1 / 60); arrived ||= w.sideOf(c.x, 0, c.y) === to; }
    assert.ok(arrived && !c.clinks, `${W} ${from}`);
  }
});

test('two coins can be juggled, for double points when both are moving', () => {
  let best = 0, juggled = 0;
  for (let i = 0; i < 5; i++) {
    let match;
    const world = new World(...SCREENS.phone, (t, e) => match?.handle(t, e));
    match = new Match(world, { ...JUGGLE, holdTime: () => 5 }, (type, e) => { if (type === 'pass' && e.juggled) juggled++; });
    const bot = new Bot(world, { aim: AIMS.change, pause: 0.1 });
    while (!match.over && world.time < 60) { bot.update(); world.step(1 / 60); match.update(); }
    best = Math.max(best, match.n);
  }
  assert.ok(best >= 20 && juggled > 10, `${best} catches, ${juggled} juggled`);
});

test('a bank shot table has no straight way across', () => {
  const level = LEVELS.find((l) => l.id === 'bank');
  for (const [W, H] of Object.values(SCREENS)) for (let i = 0; i < 10; i++) {
    const w = new World(W, H), m = { level: {}, scene: null };
    w.setScene({ mats: { L: level.scene(w, 0, 'L', null).mat } });
    const scene = level.scene(w, 1, 'R', { low: w.mats.L.y < 0.5 });
    m.scene = { ...scene, rails: false, mats: { L: w.mats.L, R: scene.mat } };
    m.level.check = (c) => (c.rimHits || c.clinks ? 'bounced' : null);
    w.setScene(m.scene);
    const c = w.addCoin('L');
    assert.equal(search(w, c, 'L', m, 150), null);
  }
});

test('a cup shoves a held coin but never off the table', () => {
  const w = new World(...SCREENS.phone), c = w.addCoin('L'), events = [];
  w.emit = (t) => events.push(t);
  w.setScene({ obstacles: [{ kind: 'cup', x: 260, y: c.y, r: 36, move: (t) => ({ x: 260 - 90 * t, y: 183 }) }] });
  w.fingerDown(1, c.x, c.y, 0);
  for (let i = 0; i < 240; i++) w.step(1 / 60);
  assert.ok(events.includes('bump'));
  assert.ok(!events.includes('drop'));
});

test('locked skins fall back to the first one', () => {
  assert.equal(find('coin', 'cookie', {}).id, 'gold');
  assert.equal(find('coin', 'cookie', { score: 250 }).id, 'cookie');
  for (const { list } of Object.values(SKINS)) for (const s of list.slice(1)) assert.ok(howTo(s));
});

test('a coin resting half off the mat can be picked up and held', () => {
  const w = new World(...SCREENS['small phone']), c = w.addCoin('L');
  c.x = w.mat('L').x1 + w.R * 0.8;
  w.fingerDown(1, c.x - 8, c.y, 0);
  for (let i = 0; i < 30; i++) w.step(1 / 60);
  assert.equal(c.state, 'held');
});

test('everything the installed game needs is saved for offline play', () => {
  const root = new URL('../', import.meta.url), saved = readFileSync(new URL('sw.js', root), 'utf8').match(/'[^']+\.\w+'/g).map((s) => s.slice(1, -1));
  for (const f of saved) assert.ok(existsSync(new URL(f, root)), f);
  for (const dir of ['js', 'img']) for (const f of readdirSync(new URL(dir, root))) assert.ok(saved.includes(`${dir}/${f}`), f);
});

test('things can be drawn at every size while they grow in', () => {
  const g = new Proxy({}, {
    get: (_, name) => (...args) => {
      if (name === 'arc') assert.ok(args[2] >= 0, `radius ${args[2]}`);
      return { addColorStop() {} };
    },
    set: () => true,
  });
  for (const kind of ['salt', 'pepper', 'cup', 'saucer', 'plate', 'straw']) for (let pop = 0; pop <= 1; pop += 0.01) {
    drawObstacle(g, { kind, x: 0, y: 0, r: 20, len: 90, cracked: true }, pop);
  }
});
