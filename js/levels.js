// Each level: need = passes to finish, scene(w, n, to) builds the table for pass n heading to side `to`,
// check(coin, w, scene) returns a complaint when a catch doesn't count, or nothing when it does.

const rand = (a, b) => a + Math.random() * (b - a);
function coaster(w, side, y, k) {
  const r = w.R * k, x = Math.max(w.matW * 0.5, r + 4);
  return { x: side === 'L' ? x : w.W - x, y, r };
}
const cup = (w, x, y, r) => ({ kind: 'cup', x, y, r });

function gate(w, y, gap) {
  const r = w.R * 0.75;
  return {
    y, gap,
    obstacles: [
      { kind: 'salt', x: w.W / 2, y: y - gap / 2 - r, r },
      { kind: 'pepper', x: w.W / 2, y: y + gap / 2 + r, r },
    ],
  };
}
const throughGate = (c, w, s) =>
  (c.crossY === null || Math.abs(c.crossY - s.gate.y) > s.gate.gap / 2 ? 'Around the gate' : null);

function slider(w, r, speed) {
  const mid = w.H / 2, amp = w.H / 2 - r;
  return { kind: 'saucer', x: w.W / 2, y: mid, r, move: (t) => mid + amp * Math.sin(t * speed) };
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
      const g = gate(w, w.H * rand(0.36, 0.64), w.R * (5.2 - n * 0.3));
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
    id: 'spill', name: 'Coffee spill', goal: 'Coffee is slippery, sugar is not', need: 6,
    scene: (w, n) => {
      const a = n % 2 ? 0.3 : 0.7;
      return {
        patches: [
          { kind: 'coffee', x: w.W * 0.5, y: w.H * a, r: w.H * 0.25, mu: 0.05 },
          { kind: 'sugar', x: w.W * 0.5, y: w.H * (1 - a), r: w.H * 0.25, mu: 3.2 },
        ],
      };
    },
  },
  {
    id: 'saucer', name: 'Busy waiter', goal: 'Get it past the moving saucer', need: 6,
    scene: (w, n, to, prev) => ({
      obstacles: prev?.obstacles ?? [slider(w, w.H * 0.15, 1.3)],
    }),
    check: (c) => (c.clinks ? 'Hit the saucer' : null),
  },
  {
    id: 'bend', name: 'Round the cup', goal: 'Swipe in an arc to bend it round', need: 3,
    scene: (w, n, to) => ({
      obstacles: [cup(w, w.W / 2, w.H / 2, w.H * 0.2)],
      coaster: coaster(w, to, w.H / 2, 2.6),
    }),
    check: (c, w, s) => (c.rimHits ? 'Bend it, no bouncing' : Math.hypot(c.x - s.coaster.x, c.y - s.coaster.y) > s.coaster.r ? 'Off the coaster' : null),
  },
  {
    id: 'change', name: 'Loose change', goal: 'Keep two coins going', need: 12, coins: 2,
    scene: () => ({}),
  },
  {
    id: 'special', name: 'House special', goal: 'Between the shakers, onto the coaster', need: 5,
    scene: (w, n, to) => {
      const g = gate(w, w.H * rand(0.4, 0.6), w.R * 4.4);
      return { gate: g, obstacles: g.obstacles, coaster: coaster(w, to, w.H * rand(0.35, 0.65), 2.6) };
    },
    check: (c, w, s) => throughGate(c, w, s)
      || (Math.hypot(c.x - s.coaster.x, c.y - s.coaster.y) > s.coaster.r ? 'Off the coaster' : null),
  },
];

// Endless mode: every five passes the table changes, and the time to hold the coin shrinks.
export const RALLY = {
  id: 'rally', name: 'Rally', goal: 'Keep it going', need: Infinity, rally: true,
  holdTime: (n) => Math.max(1.3, 4 - n * 0.06),
  scene: (w, n, to, prev) => {
    const stage = Math.floor(n / 5);
    if (stage === 0) return {};
    const kind = (stage - 1) % 5, hard = Math.min(1, stage / 10);
    if (kind === 0) {
      const g = gate(w, w.H * rand(0.36, 0.64), w.R * (5.4 - hard * 1.8));
      return { obstacles: g.obstacles };
    }
    if (kind === 1) return { napkin: true };
    if (kind === 2) {
      return prev?.stage === stage ? prev
        : { stage, obstacles: [slider(w, w.H * 0.15, 1.1 + hard * 1.4)] };
    }
    if (kind === 3) return { patches: [{ kind: 'coffee', x: w.W / 2, y: w.H * rand(0.35, 0.65), r: w.H * 0.28, mu: 0.05 }] };
    return { rails: true, obstacles: [cup(w, w.W / 2, w.H * rand(0.4, 0.6), w.H * (0.15 + hard * 0.05))] };
  },
};
