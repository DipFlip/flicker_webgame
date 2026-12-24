// Each level: need = passes to finish, scene(w, n, to) builds the table for pass n heading to side `to`
// (`mat` in it resizes the receiving mat),
// check(coin, w, scene) returns a complaint when a catch doesn't count, or nothing when it does.

const rand = (a, b) => a + Math.random() * (b - a);
function coaster(w, side, y, k) {
  const r = w.R * k, x = Math.max(w.matW * 0.5, r + 4);
  return { x: side === 'L' ? x : w.W - x, y, r };
}
const cup = (w, x, y, r) => ({ kind: 'cup', x, y, r });

// Salt and pepper `gap` apart, somewhere in the middle unless told where.
function gate(w, gap, x = w.W * rand(0.38, 0.62), at = rand(0, w.H)) {
  const r = w.R * 0.75, room = Math.min(w.H / 2, gap / 2 + r * 1.6);
  const y = Math.min(w.H - room, Math.max(room, at));
  return {
    x, y, gap,
    obstacles: [
      { kind: 'salt', x, y: y - gap / 2 - r, r },
      { kind: 'pepper', x, y: y + gap / 2 + r, r },
    ],
  };
}
const throughGate = (c, w, s) =>
  (c.crossY === null || Math.abs(c.crossY - s.gate.y) > s.gate.gap / 2 ? 'Around the shakers' : null);

// A row of crockery right across the table with one gap in it.
function wall(w, y, gap, x = w.W / 2) {
  const obstacles = [], sizes = [['salt', 0.75], ['cup', 1.25], ['pepper', 0.75], ['saucer', 1]];
  for (const dir of [-1, 1]) {
    let edge = y + (dir * gap) / 2;
    // Fill up to the table's edge, or until what's left is too narrow for a coin.
    for (let i = dir > 0 ? 2 : 0; ; i++) {
      const room = dir > 0 ? w.H - edge : edge;
      if (room < w.R * 1.8) break;
      const [kind, k] = sizes[i % sizes.length], r = Math.min(w.R * k, room / 2);
      obstacles.push({ kind, x, y: edge + dir * r, r });
      edge += dir * (r * 2 + 3);
    }
  }
  return { gapY: y, obstacles };
}

// A receiving mat shrunk by t = 0 (nearly full) to 1 (about a third of the height), somewhere along the edge.
function smallMat(t) {
  const h = 0.8 - 0.45 * t;
  return { w: 0.27 - 0.09 * t, h, y: rand(h / 2 + 0.02, 0.98 - h / 2) };
}

// Where a straight shot from the mat the coin is on to the one it's going to crosses x.
function lane(w, to, mat, x) {
  const from = w.mat(to === 'R' ? 'L' : 'R'), y0 = (from.y0 + from.y1) / 2, y1 = mat.y * w.H;
  const far = to === 'R' ? 1 - mat.w / 2 : mat.w / 2, x0 = (from.x0 + from.x1) / 2;
  return y0 + ((y1 - y0) * (x - x0)) / (far * w.W - x0);
}

// Two gaps along the table that a straight shot fits through.
function twoGaps(w, to, mat, gap, row) {
  const ends = [w.H * rand(0.3, 0.7), w.H * rand(0.3, 0.7)], xs = [w.W * 0.37, w.W * 0.63];
  const rows = xs.map((x, i) => {
    const y = mat ? lane(w, to, mat, x) : ends[i];
    return row === wall ? wall(w, y, gap, x) : gate(w, gap, x, y);
  });
  return { obstacles: rows.flatMap((r) => r.obstacles) };
}

// Both mats sit on one side of the table and the only way past the crockery is along the other,
// so the coin has to come off the wall. The open side stays the same from pass to pass.
function bank(w, gap, h, prev) {
  const low = prev?.low ?? Math.random() < 0.5, flip = (y) => (low ? 1 - y : y);
  return {
    low, rails: true, mat: { w: 0.24, h, y: flip(0.96 - h / 2) },
    obstacles: wall(w, w.H * flip(gap / 2), w.H * gap).obstacles,
  };
}

// Crockery in the middle, with a way round it along either wall.
function roundIt(w, size, h) {
  const r = Math.min(w.R, (w.H * size) / 4), kinds = ['pepper', 'cup', 'salt'];
  const n = Math.max(2, Math.round((w.H * size) / (r * 2))), step = (w.H * size) / n;
  return {
    rails: true, mat: { w: 0.24, h, y: 0.5 },
    obstacles: Array.from({ length: n }, (_, i) => ({ kind: kinds[i % 3], x: w.W / 2, y: w.H / 2 + (i - (n - 1) / 2) * step, r: step / 2 - 1 })),
  };
}

// Moving things depend only on the clock, so they glide on from one pass to the next.
const moving = (w, thing, move) => ({ ...thing, ...move(w.time), move });

function slider(w, kind, r, speed) {
  const mid = w.H / 2, amp = w.H / 2 - r;
  return moving(w, { kind, r }, (t) => ({ x: w.W / 2, y: mid + amp * Math.sin(t * speed) }));
}

// Back and forth between lo and hi at a steady speed.
function pingPong(t, lo, hi, speed, phase) {
  const p = (((t * speed) / (hi - lo) + phase) % 2 + 2) % 2;
  return lo + (hi - lo) * (p < 1 ? p : 2 - p);
}

// A cup bouncing off all four edges, over the mats too. It sets off from somewhere in the middle
// of the table and then carries on from pass to pass.
function runaway(w, speed, prev) {
  const r = w.H * 0.1;
  const start = prev?.obstacles?.[0]?.start ?? {
    time: w.time, x: rand(0.4, 0.6) + (Math.random() < 0.5 ? 1 : 0), y: rand(0.3, 0.7) + (Math.random() < 0.5 ? 1 : 0),
  };
  return moving(w, { kind: 'cup', r, start }, (t) => ({
    x: pingPong(t - start.time, r, w.W - r, speed * w.W * 0.17, start.x),
    y: pingPong(t - start.time, r, w.H - r, speed * w.H * 0.31, start.y),
  }));
}

// The widest stretch across the middle of the table without coffee on it.
export function dryLane(w, stains) {
  let best = { size: 0, mid: w.H / 2 }, from = w.R;
  const wet = stains.map((p) => [p.y - p.r, p.y + p.r]).sort((a, b) => a[0] - b[0]);
  for (const [a, b] of [...wet, [w.H - w.R, w.H]]) {
    if (a - from > best.size) best = { size: a - from, mid: (a + from) / 2 };
    from = Math.max(from, b);
  }
  return best;
}

// The cup slops over on every other pass, always while the coin is in someone's hand.
// Stains stay where they fall; the oldest is wiped up when there'd be no dry way across.
function spilling(w, n, prev, thing) {
  let stains = prev?.stains ?? [], spilled = null;
  const r = Math.min(w.H * 0.15, w.W * 0.13);
  if (n % 2 === 1 && prev?.n !== n && thing.x > w.matW + r * 0.6 && thing.x < w.W - w.matW - r * 0.6) {
    spilled = { kind: 'coffee', x: thing.x, y: thing.y, r, turn: rand(0, 6) };
    stains = [...stains, spilled].slice(-3);
    while (dryLane(w, stains).size < w.R * 1.6) stains = stains.slice(1);
  }
  return { n, obstacles: [thing], patches: stains, stains, spilled };
}

export const LEVELS = [
  {
    id: 'first', name: 'First pass', goal: 'Pass the coin across 3 times', need: 3,
    scene: () => ({}),
  },
  {
    id: 'coaster', name: 'On the coaster', goal: 'Catch it on the coaster', need: 5,
    scene: (w, n, to) => ({ coaster: coaster(w, to, w.H * rand(0.25, 0.7), 2.7 - n * 0.1) }),
    check: (c, w, s) => (Math.hypot(c.x - s.coaster.x, c.y - s.coaster.y) > s.coaster.r ? 'Off the coaster' : null),
  },
  {
    id: 'gate', name: 'Salt and pepper', goal: 'Shoot between the shakers', need: 5,
    scene: (w, n) => {
      const g = gate(w, w.R * (rand(4, 5.6) - n * 0.25));
      return { gate: g, obstacles: g.obstacles };
    },
    check: throughGate,
  },
  {
    id: 'soft', name: 'Hands off', goal: 'Let it stop on the coaster by itself', need: 3, stop: true,
    scene: (w, n, to) => ({ coaster: coaster(w, to, w.H / 2, 2.9) }),
  },
  {
    id: 'hot', name: 'Hot plate', goal: '10 passes, as fast as you can', need: 10, times: [16, 24],
    scene: () => ({}),
  },
  {
    id: 'napkin', name: 'Under the napkin', goal: 'Catch it when it comes out', need: 5,
    scene: () => ({ napkin: true }),
  },
  {
    id: 'rail', name: 'Off the rail', goal: 'Bounce it off a rail', need: 5,
    scene: (w) => ({ rails: true, obstacles: [cup(w, w.W / 2, w.H / 2, w.H * 0.15)] }),
    check: (c) => (c.railHits ? null : 'Use the rail'),
  },
  {
    id: 'spill', name: 'Coffee spill', goal: 'Mind the cup. It spills', need: 7,
    scene: (w, n, to, prev) => spilling(w, n, prev, slider(w, 'cup', w.H * 0.12, 1.1)),
  },
  {
    id: 'boards', name: 'Small plates', goal: 'Hit the mat. It keeps shrinking', need: 6,
    scene: (w, n) => ({ mat: smallMat(n / 5) }),
  },
  {
    id: 'squeeze', name: 'Tight squeeze', goal: 'Find the gap', need: 6,
    scene: (w, n) => wall(w, w.H * rand(0.3, 0.7), w.R * (4.2 - n * 0.24)),
  },
  {
    id: 'double', name: 'Line it up', goal: 'Straight through both gaps', need: 5,
    scene: (w, n, to) => twoGaps(w, to, null, w.R * (4.8 - n * 0.2), wall),
  },
  {
    id: 'bank', name: 'Bank shot', goal: 'Bounce it off the open wall', need: 5,
    scene: (w, n, to, prev) => bank(w, 0.42, 0.46, prev),
    check: (c) => (c.railHits ? null : 'Use the wall'),
  },
  {
    id: 'saucer', name: 'Busy waiter', goal: 'Get it past the moving saucer', need: 6,
    scene: (w) => ({ obstacles: [slider(w, 'saucer', w.H * 0.15, 1.3)] }),
    check: (c) => (c.clinks ? 'Hit the saucer' : null),
  },
  {
    id: 'runaway', name: 'Runaway cup', goal: 'The cup goes everywhere. Dodge it', need: 7,
    scene: (w, n, to, prev) => ({ obstacles: [runaway(w, 1, prev)] }),
  },
  {
    id: 'centre', name: 'Dead centre', goal: 'Press right in the middle of the coin', need: 5,
    scene: () => ({}),
    check: (c) => (c.offset < 0.7 ? null : 'Not quite the middle'),
  },
  {
    id: 'change', name: 'Loose change', goal: 'Keep two coins going', need: 8, coins: 2,
    scene: () => ({}),
  },
  {
    id: 'special', name: 'House special', goal: 'Between the shakers, onto the coaster', need: 5,
    scene: (w, n, to) => {
      const g = gate(w, w.R * rand(3.8, 4.8));
      return { gate: g, obstacles: g.obstacles, coaster: coaster(w, to, w.H * rand(0.35, 0.65), 2.6) };
    },
    check: (c, w, s) => throughGate(c, w, s)
      || (Math.hypot(c.x - s.coaster.x, c.y - s.coaster.y) > s.coaster.r ? 'Off the coaster' : null),
  },
];

// Endless mode: every few passes the table changes, and the time to hold the coin shrinks.
// The first round of tables mixes small mats in with some of them, later rounds with all of them.
const STAGE = 3;
const TABLES = [
  (w, { hard, to, mat }) => gate(w, w.R * (rand(3.8, 5.4) - hard), ...(mat ? [w.W / 2, lane(w, to, mat, w.W / 2)] : [])),
  () => ({}),
  (w, { hard, n, prev }) => spilling(w, n, prev, slider(w, 'cup', w.H * 0.12, 1 + hard)),
  (w, { hard, prev }) => bank(w, 0.42 - hard * 0.04, 0.48 - hard * 0.12, prev),
  (w, { hard, to, mat, round }) => twoGaps(w, to, mat, w.R * (4.8 - hard), round ? wall : gate),
  (w, { hard }) => ({ obstacles: [slider(w, 'saucer', w.H * 0.15, 1.1 + hard * 1.4)] }),
  () => ({ napkin: true }),
  (w, { hard, to, mat }) => wall(w, mat ? lane(w, to, mat, w.W / 2) : w.H * rand(0.3, 0.7), w.R * (4.4 - hard * 1.2)),
  (w, { hard, n, prev }) => spilling(w, n, prev, runaway(w, 1 + hard * 0.6, prev)),
  (w, { hard }) => roundIt(w, 0.36 + hard * 0.06, 0.48 - hard * 0.12),
];
const SMALL = [1, 5, 6, 7]; // tables with small mats from the start

export const RALLY = {
  id: 'rally', name: 'Rally', need: Infinity, rally: true, stage: STAGE, tables: TABLES.length,
  holdTime: (n) => Math.max(1.3, 4 - n * 0.09),
  scene: (w, n, to, prev) => {
    const stage = Math.floor(n / STAGE);
    if (stage === 0) return {};
    const kind = (stage - 1) % TABLES.length, round = Math.floor((stage - 1) / TABLES.length), hard = Math.min(1, stage / 14);
    const mat = round || SMALL.includes(kind) ? smallMat(0.3 + hard * 0.6) : undefined;
    return { mat, ...TABLES[kind](w, { hard, n, to, prev, mat, round }) };
  },
};
