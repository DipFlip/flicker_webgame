import test from 'node:test';
import assert from 'node:assert/strict';
import { World, swipeCurvature } from '../js/physics.js';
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
  coaster: (w, c, s, m) => aimAt(w, s, m.scene.coaster.y, m.scene.coaster.x, m.scene.coaster.y, w.W * 0.85),
  gate: (w, c, s, m) => aimAt(w, s, m.scene.gate.y, w.W / 2, m.scene.gate.y, w.W * 0.85),
  special: (w, c, s, m) => {
    const far = m.scene.coaster, g = m.scene.gate, sx = s === 'L' ? w.matW * 0.3 : w.W - w.matW * 0.3;
    const y = g.y + (g.y - far.y) * ((w.W / 2 - sx) / (far.x - w.W / 2));
    return aimAt(w, s, y, far.x, far.y, w.W * 0.85);
  },
  soft: (w, c, s, m) => {
    const release = (s === 'L' ? 1 : -1) * w.matW * 0.7; // about where the swipe ends
    const x0 = s === 'L' ? release : w.W + release;
    return aimAt(w, s, w.H / 2, m.scene.coaster.x, w.H / 2, Math.abs(m.scene.coaster.x - x0));
  },
  rail: (w, c, s) => aimAt(w, s, w.H * 0.4, w.W / 2, w.R - w.H * 0.02, w.W * 1.05),
  saucer: (w, c, s) => {
    const o = w.obstacles[0], reach = (w.W * 0.35) / speedFor(w, w.W * 0.85) + 0.3;
    const y = o.move(w.time + reach) > w.H / 2 ? w.H * 0.2 : w.H * 0.8;
    return Math.abs(o.move(w.time + reach) - w.H / 2) > w.H * 0.2 ? aimAt(w, s, y, w.W / 2, y, w.W * 0.85) : null;
  },
  spill: (w, c, s) => {
    const y = w.patches[0].y;
    return aimAt(w, s, y, w.W / 2, y, w.W * 0.65);
  },
  change: (w, c, s) => {
    const y = w.H * (s === 'L' ? 0.25 : 0.75);
    return aimAt(w, s, y, w.W / 2, y, w.W * 0.85);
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
        aim: (w, c, s) => ({ y: w.H * y, dir: s === 'L' ? tilt : Math.PI - tilt, speed: speedFor(w, w.W), arc: (s === 'L' ? 1 : -1) * arc / w.W }),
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
  for (let i = 1; i <= 120; i++) { w.fingerMove(1, c.x + 5, c.y, i / 60); w.step(1 / 60); }
  assert.ok(!c.held);
  assert.ok(c.x < w.W / 2);
});

test('curvature of a circular swipe', () => {
  const pts = [0, 0.1, 0.2, 0.3, 0.4].map((a) => ({ x: 200 * Math.sin(a), y: 200 * (1 - Math.cos(a)), t: a / 5 }));
  assert.ok(Math.abs(swipeCurvature(pts) - 1 / 200) < 2e-4);
});
