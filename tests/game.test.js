import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../js/physics.js';
import { curvature } from '../js/swipe.js';
import { Match } from '../js/match.js';
import { LEVELS, RALLY } from '../js/levels.js';
import { Bot, speedFor, straight } from '../js/bot.js';

const SCREENS = { landscape: [790, 290], portrait: [344, 292] };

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

const AIMS = {
  coaster: (w, c, s, m) => aimAt(w, s, m.scene.coaster.y, m.scene.coaster.x, m.scene.coaster.y, w.W * 0.66),
  gate: (w, c, s, m) => aimAt(w, s, m.scene.gate.y, w.W / 2, m.scene.gate.y, w.W * 0.66),
  special: (w, c, s, m) => {
    const far = m.scene.coaster, g = m.scene.gate, sx = s === 'L' ? w.matW * 0.3 : w.W - w.matW * 0.3;
    const y = g.y + (g.y - far.y) * ((w.W / 2 - sx) / (far.x - w.W / 2));
    return aimAt(w, s, y, far.x, far.y, w.W * 0.66);
  },
  soft: (w, c, s, m) => {
    const release = (s === 'L' ? 1 : -1) * w.matW * 0.7; // about where the swipe ends
    const x0 = s === 'L' ? release : w.W + release;
    return aimAt(w, s, w.H / 2, m.scene.coaster.x, w.H / 2, Math.abs(m.scene.coaster.x - x0));
  },
  rail: (w, c, s) => aimAt(w, s, w.H * 0.4, w.W / 2, w.R - w.H * 0.02, w.W * 0.8),
  saucer: (w, c, s) => {
    const o = w.obstacles[0], reach = (w.W * 0.3) / w.flickSpeed(speedFor(w, w.W * 0.66)) + 0.3;
    const y = o.move(w.time + reach) > w.H / 2 ? w.H * 0.2 : w.H * 0.8;
    return Math.abs(o.move(w.time + reach) - w.H / 2) > w.H * 0.2 ? aimAt(w, s, y, w.W / 2, y, w.W * 0.66) : null;
  },
  spill: (w, c, s) => {
    const y = w.patches[0].y;
    return aimAt(w, s, y, w.W / 2, y, w.W * 0.55);
  },
  change: (w, c, s) => {
    const y = w.H * (s === 'L' ? 0.25 : 0.75);
    return aimAt(w, s, y, w.W / 2, y, w.W * 0.66);
  },
};

for (const [name, size] of Object.entries(SCREENS)) {
  for (const level of LEVELS.filter((l) => l.id !== 'bend')) {
    test(`${level.name} can be finished (${name})`, () => {
      const { match, log } = play(level, size, { aim: AIMS[level.id], catchCoins: !level.stop });
      assert.ok(match.over && match.n >= level.need, `${match.n}/${level.need}: ${log.filter((l) => l !== 'scene').join(', ')}`);
    });
  }

  test(`Round the cup: straight flicks fail, some arc works (${name})`, () => {
    const level = LEVELS.find((l) => l.id === 'bend');
    let straightWins = 0, arcWins = 0;
    for (let y = 0.1; y <= 0.5; y += 0.04) for (let tilt = -1.2; tilt <= 0.6; tilt += 0.1) for (const arc of [0, 1, 2, 3]) {
      const { match } = play({ ...level, need: 1 }, size, {
        aim: (w, c, s) => ({ y: w.H * y, dir: s === 'L' ? tilt : Math.PI - tilt, speed: speedFor(w, w.W * 0.7), arc: (s === 'L' ? 1 : -1) * arc / w.W }),
      }, 5);
      if (match.n) { if (arc) arcWins++; else straightWins++; }
    }
    console.log(name, { straightWins, arcWins });
    assert.equal(straightWins, 0);
    assert.ok(arcWins > 5);
  });

  test(`Rally reaches every table (${name})`, () => {
    const { match, log } = play({ ...RALLY, holdTime: () => 9 }, size, {}, 200);
    assert.ok(match.score > 0);
    assert.ok(match.n >= 5, `${match.n}: ${log.join()}`);
  });
}

test('a coin nobody touches in a rally runs out of time', () => {
  const { match } = play(RALLY, SCREENS.landscape, { pause: 99 }, 5);
  assert.equal(match.lives, 3, 'no clock before the first flick');
  const late = play(RALLY, SCREENS.landscape, { aim: (w, c, s, m) => (m.n ? null : straight(w, c, s)) }, 60);
  assert.ok(late.match.over);
  assert.ok(late.log.includes('Too slow'));
});

test('holding still and lifting leaves the coin where it is', () => {
  const w = new World(790, 290);
  const c = w.addCoin('L');
  w.fingerDown(1, c.x, c.y, 0);
  w.step(0.3);
  w.fingerUp(1, 0.3);
  assert.equal(c.state, 'idle');
});

test('the coin cannot be carried across the table', () => {
  const w = new World(790, 290);
  const c = w.addCoin('L');
  w.fingerDown(1, c.x, c.y, 0);
  for (let i = 1; i <= 300; i++) { w.fingerMove(1, 110 + i, c.y, i / 60); w.step(1 / 60); }
  assert.ok(!c.held);
  assert.ok(c.x < w.W / 2);
});

test('curvature of a circular swipe', () => {
  const pts = [0, 0.1, 0.2, 0.3, 0.4].map((a) => ({ x: 200 * Math.sin(a), y: 200 * (1 - Math.cos(a)), t: a / 5 }));
  assert.ok(Math.abs(curvature(pts) - 1 / 200) < 2e-4);
});

// A person's swipes are uneven. Most of them should end up somewhere the other hand can catch.
for (const [name, [W, H]] of Object.entries(SCREENS)) test(`ordinary uneven swipes get across (${name})`, () => {
  let good = 0, all = 0;
  for (let v = 250; v <= 3500; v += 125) for (let deg = -20; deg <= 20; deg += 4) {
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
      if (process.env.DEBUG && Math.abs(shot - a) * 57.3 > 9) console.log('BAD', W, (gap * 1000) | 0, v, deg, roll, ((shot - a) * 57.3) | 0, c.curve.toFixed(4));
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
