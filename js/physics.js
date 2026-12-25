// Coin-on-a-table simulation. No DOM in here, so it also runs under Node (see tests/).
// Units are CSS pixels and seconds, with (0,0) at the table's top-left corner.

import { readSwipe } from './swipe.js';

const SUBSTEP = 1 / 240;
const LOOKBACK = 0.07;    // a press is judged against where the coin was up to 70 ms ago (touch lag)
const FINGER_R = 17;
const TAP_TIME = 0.25;    // how long a tap that found no coin can still stop one
const GRAB_SLACK = 22;    // a press this far outside the coin still counts
export const MAT_GRIP = 2.4; // the paper mat slows an arriving coin this much more than the bare table
const COFFEE_GRIP = 6;    // a stain stops a gentle pass, but a hard one gets through
const END_BOUNCE = 0.35;  // speed kept off the table's ends, low so an arriving coin stays to be caught...
const SIDE_BOUNCE = 0.8;  // ...off its long sides...
const RAIL_BOUNCE = 0.94; // ...off a metal rail...
const THING_BOUNCE = 0.88; // ...and off something standing on the table

// Round things collide as squares with cut corners, so a coin that runs into one comes straight
// back to be caught again. Only the outer corners are slanted, and those let it glance past.
const FLAT = 0.65, SLANT = [0.47, 0.883]; // how much of a side is flat; which way the cut corner faces

const DROP = 90;          // a new coin drops in from this high. Height is only for show: it never changes a bounce or a catch
const GRAVITY = 1500;

const CRACK = 60;         // a plate only cracks when it's hit at least this hard

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Things that travel over the table by themselves.
export const roams = (o) => !!(o.move || o.drift);

export class World {
  constructor(W, H, emit = () => {}) {
    this.emit = emit;
    this.time = 0;
    this.coins = [];
    this.fingers = new Map();
    this.setScene({});
    this.resize(W, H);
  }

  resize(W, H) {
    this.W = W;
    this.H = H;
    this.matW = W * 0.28;
    this.R = clamp(Math.min(H * 0.095, W * 0.068), 20, 36);
    this.scale = Math.sqrt(W / 760);
    this.friction = 380 * this.scale;
    // The softest real flick just reaches the far mat; the hardest is over two and a half times that.
    this.minFlick = Math.sqrt(2 * this.friction * W * 0.55);
    this.maxSpeed = this.minFlick * 2.65;
    this.rimHop = this.maxSpeed * 0.75; // hit the table's raised rim harder than this and the coin jumps it
  }

  // Swipes vary several-fold in speed. Squeeze them into the range that works on this table,
  // so harder is still faster but an ordinary swipe always gets across.
  flickSpeed(v) {
    const soft = 200 * this.scale;
    if (v < soft) return this.minFlick * (v / soft);
    const push = (v - soft) / (1300 * this.scale);
    // Ordinary swipes level off early; only a really hard one gets the last bit of speed.
    return this.minFlick * (1 + 0.7 * (1 - Math.exp(-push)) + 0.95 * (1 - Math.exp(-push / 1.8)) ** 2);
  }

  // obstacles: circles {x,y,r,move?}, rails: bounce off top/bottom edges, patches: puddles {x,y,r},
  // mats: {L, R}, each {w, h, y} as shares of the table; a missing one is full size
  // An obstacle is round, or with `len` a bar that reaches this far each way, lying along the table or at an angle (`turn`).
  // drift: it wanders at this speed, bouncing off the edges and its own kind; fragile: breaks on the second hit.
  // gate: {x}, where a pass has to be measured; move(t) gives an obstacle's {x, y}
  setScene({ obstacles = [], rails = false, patches = [], mats = {}, gate = null }) {
    this.crossX = gate?.x ?? null;
    this.mats = mats;
    this.obstacles = obstacles;
    this.rails = rails;
    this.patches = patches;
  }

  mat(side) {
    const { w = 0.28, h = 1, y = 0.5 } = this.mats[side] ?? {};
    const mw = w * this.W;
    return { x0: side === 'L' ? 0 : this.W - mw, x1: side === 'L' ? mw : this.W, y0: (y - h / 2) * this.H, y1: (y + h / 2) * this.H };
  }

  // Which mat is this spot on? Without y, only the distance from the table's end counts.
  sideOf(x, slack = 0, y = null) {
    const side = x < this.W / 2 ? 'L' : 'R', m = this.mat(side);
    const across = side === 'L' ? x < m.x1 + slack : x > m.x0 - slack;
    return across && (y === null || (y > m.y0 - slack && y < m.y1 + slack)) ? side : null;
  }

  addCoin(side) {
    const m = this.mat(side);
    const c = {
      x: (m.x0 + m.x1) / 2, y: (m.y0 + m.y1) / 2,
      vx: 0, vy: 0, angle: 0, spin: 0,
      state: 'idle', held: null, from: null, crossY: null, railHits: 0, rimHits: 0, clinks: 0, hop: false,
      z: DROP, vz: 0, rock: 0, rockAt: 0, rockDir: 0, // how high it is, and how it wobbles
      fall: 0, born: this.time, since: this.time, hist: [],
    };
    this.coins.push(c);
    return c;
  }

  removeCoin(c) {
    if (c.held) c.held.coin = null;
    this.coins = this.coins.filter((o) => o !== c);
  }

  // ---- fingers -------------------------------------------------------------

  fingerDown(id, x, y, t) {
    const side = this.sideOf(x, this.R * 0.9, y);
    if (!side) { this.emit('nohands', { x, y }); return; }
    const f = { id, side, x, y, tx: x, ty: y, downX: x, downY: y, born: this.time, coin: null, samples: [{ x, y, t }] };
    this.fingers.set(id, f);

    let best = null, bestD = this.R + GRAB_SLACK, at = null;
    for (const c of this.coins) {
      if (c.held || c.state === 'fall') continue;
      const spots = [c, ...c.hist.filter((h) => this.time - h.t <= LOOKBACK)];
      for (const s of spots) {
        if (!this.sideOf(s.x, this.R * 0.9, s.y)) continue;
        const d = Math.hypot(s.x - x, s.y - y);
        if (d < bestD) { best = c; bestD = d; at = s; }
      }
    }
    if (!best) { this.emit('miss', { x, y, side }); return; }

    const speed = Math.hypot(best.vx, best.vy);
    // Pressing only the rim of a fast coin squirts it out from under the finger.
    if (bestD > this.R + 10 && speed > this.minFlick * 0.75) {
      const nx = (best.x - x) / (Math.hypot(best.x - x, best.y - y) || 1);
      const ny = (best.y - y) / (Math.hypot(best.x - x, best.y - y) || 1);
      best.vx = best.vx * 0.35 + nx * 260;
      best.vy = best.vy * 0.35 + ny * 260;
      best.spin += (Math.random() - 0.5) * 30;
      this.emit('squirt', { coin: best, x, y });
      return;
    }
    const wasMoving = best.state === 'slide';
    f.coin = best;
    f.gx = at.x - x;
    f.gy = at.y - y;
    // A coin picked up half off the mat may stay that far out.
    const m = this.mat(side), out = side === 'L' ? best.x - m.x1 : m.x0 - best.x;
    f.slack = Math.max(this.R * 0.3, out + 6);
    best.held = f;
    best.state = 'held';
    best.since = this.time;
    best.vx = best.vy = 0;
    best.spin = 0;
    const from = best.from;
    best.from = null;
    this.emit('grab', { coin: best, side, from, wasMoving, speed, offset: bestD / this.R, x: at.x, y: at.y });
  }

  fingerMove(id, x, y, t) {
    const f = this.fingers.get(id);
    if (!f) return;
    f.tx = x;
    f.ty = y;
    f.samples.push({ x, y, t });
    while (f.samples.length > 2 && t - f.samples[0].t > 0.25) f.samples.shift();
  }

  fingerUp(id, t, cancelled = false) {
    const f = this.fingers.get(id);
    if (!f) return;
    this.fingers.delete(id);
    if (f.coin) this.release(f, cancelled ? null : t);
  }

  release(f, now) {
    const c = f.coin;
    f.coin = null;
    f.spent = true; // the same finger can't also stop the coin it just let go of
    c.held = null;
    c.state = 'idle';
    c.since = this.time;
    c.hist.length = 0;
    if (now === null) return;

    const swipe = readSwipe(f.samples, now);
    if (!swipe) return;
    const v = this.flickSpeed(swipe.speed);
    this.launch(c, Math.cos(swipe.dir) * v, Math.sin(swipe.dir) * v, f.side);
    c.spin = Math.sin(swipe.dir) * 5; // only turns the picture; coins always slide straight
  }

  launch(c, vx, vy, side) {
    Object.assign(c, { vx, vy, from: side, state: 'slide', since: this.time, crossY: null, railHits: 0, rimHits: 0, clinks: 0, hop: false, wet: null });
    this.emit('flick', { coin: c, speed: Math.hypot(vx, vy), side });
  }

  // ---- stepping ------------------------------------------------------------

  step(dt) {
    dt = Math.min(dt, 0.05);
    const n = Math.max(1, Math.ceil(dt / SUBSTEP)), h = dt / n;
    for (const f of this.fingers.values()) {
      f.vx = (f.tx - f.x) / dt;
      f.vy = (f.ty - f.y) / dt;
    }
    for (let i = 0; i < n; i++) this.substep(h);
    for (const c of this.coins) {
      this.stepHeight(c, dt);
      if (c.state !== 'slide') continue;
      c.hist.push({ x: c.x, y: c.y, t: this.time });
      while (c.hist.length && this.time - c.hist[0].t > 0.25) c.hist.shift();
    }
  }

  substep(h) {
    this.time += h;
    for (const f of this.fingers.values()) { f.x += f.vx * h; f.y += f.vy * h; }
    for (const o of this.obstacles) if (o.move) {
      const { x, y } = o.move(this.time);
      o.vx = (x - o.x) / h;
      o.vy = (y - o.y) / h;
      o.x = x;
      o.y = y;
    }
    this.driftObstacles(h);
    for (const c of this.coins) {
      if (c.state === 'held') this.stepHeld(c, h);
      else if (c.state === 'fall') this.stepFall(c, h);
      else this.stepFree(c, h);
    }
    for (let i = 0; i < this.coins.length; i++)
      for (let j = i + 1; j < this.coins.length; j++) this.collideCoins(this.coins[i], this.coins[j]);
  }

  // A hard knock makes the coin hop a little and rock from side to side.
  jolt(c, hit) {
    if (hit < 120) return;
    c.vz = Math.max(c.vz, Math.min(190, hit * 0.2));
    this.rock(c, hit / 3500);
  }

  rock(c, size) {
    Object.assign(c, { rock: Math.min(0.14, size), rockAt: this.time, rockDir: Math.atan2(c.vy, c.vx) });
  }

  stepHeight(c, dt) {
    if (c.held) { c.z *= Math.exp(-dt * 30); c.vz = 0; c.rock = 0; return; } // pressed flat
    if (!c.z && !c.vz) return;
    c.vz -= GRAVITY * dt;
    c.z += c.vz * dt;
    if (c.z > 0) return;
    const hit = -c.vz;
    c.z = 0;
    c.vz = hit > 90 ? hit * 0.35 : 0;
    if (hit > 200) this.rock(c, hit / 5000);
  }

  driftObstacles(h) {
    const all = this.obstacles.filter((o) => o.drift);
    for (const o of all) {
      o.x += o.vx * h;
      o.y += o.vy * h;
      if (o.x < o.r) o.vx = Math.abs(o.vx); else if (o.x > this.W - o.r) o.vx = -Math.abs(o.vx);
      if (o.y < o.r) o.vy = Math.abs(o.vy); else if (o.y > this.H - o.r) o.vy = -Math.abs(o.vy);
    }
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
      const nx = dx / d, ny = dy / d, vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (d > a.r + b.r || vn >= 0) continue;
      a.vx += vn * nx; a.vy += vn * ny;
      b.vx -= vn * nx; b.vy -= vn * ny;
      for (const o of [a, b]) { // every cup keeps its own pace
        const v = Math.hypot(o.vx, o.vy) || 1;
        o.vx *= o.drift / v; o.vy *= o.drift / v;
      }
    }
  }

  stepHeld(c, h) {
    const f = c.held, k = 1 - Math.exp(-h * 60), m = this.mat(f.side);
    c.x += (clamp(f.x + f.gx, this.R, this.W - this.R) - c.x) * k;
    c.y += (clamp(f.y + f.gy, Math.max(this.R, m.y0), Math.min(this.H - this.R, m.y1)) - c.y) * k;
    // A cup wandering over the mat shoves the coin out from under the finger.
    for (const o of this.obstacles) if (roams(o) && Math.hypot(c.x - o.x, c.y - o.y) < o.r + this.R) {
      f.coin = null;
      f.spent = true;
      Object.assign(c, { held: null, state: 'slide', from: f.side, vx: 0, vy: 0, since: this.time });
      this.collideObstacle(c, o);
      this.emit('bump', { coin: c });
      return;
    }
    // Hands stay on their own mat: past its edge the coin slips out from under the finger.
    if (this.sideOf(c.x, f.slack) !== f.side) this.release(f, f.samples[f.samples.length - 1].t);
  }

  stepFall(c, h) {
    c.x += c.vx * h * 0.6;
    c.y += c.vy * h * 0.6;
    c.angle += c.spin * h;
    c.fall += h;
  }

  stepFree(c, h) {
    for (const f of this.fingers.values()) if (!f.coin && !f.spent) this.collideFinger(c, f);

    if (c.state === 'idle') for (const o of this.obstacles) if (roams(o)) this.collideObstacle(c, o);
    const v = Math.hypot(c.vx, c.vy);
    if (v > 0) {
      const side = this.sideOf(c.x, 0, c.y);
      let mu = side && c.from && side !== c.from ? MAT_GRIP : 1;
      for (const p of this.patches) if (Math.hypot(c.x - p.x, c.y - p.y) < p.r * 0.95) {
        mu = COFFEE_GRIP;
        if (c.wet !== p) { c.wet = p; this.emit('splash', { coin: c }); }
      }
      const v2 = Math.max(0, v - this.friction * mu * h);
      c.vx *= v2 / v;
      c.vy *= v2 / v;
      const x0 = c.x;
      c.x += c.vx * h;
      c.y += c.vy * h;
      c.angle += c.spin * h;
      c.spin *= 1 - 1.2 * h;
      const mid = this.crossX ?? this.W / 2;
      if ((x0 - mid) * (c.x - mid) <= 0 && x0 !== c.x) c.crossY = c.y;

      for (const o of [...this.obstacles]) this.collideObstacle(c, o);
      if (this.rails) this.collideRails(c);
      this.collideRim(c);
      if (c.state === 'slide' && v2 === 0) {
        c.state = 'idle';
        c.spin = 0;
        c.since = this.time;
        this.emit('stop', { coin: c, side: this.sideOf(c.x, this.R * 0.9, c.y), from: c.from });
      }
    }
    if (c.x < 0 || c.x > this.W || c.y < 0 || c.y > this.H) {
      c.state = 'fall';
      c.fall = 0;
      this.emit('drop', { coin: c });
    }
  }

  // The table edge is a soft raised rim: it stops everything but a wild shot.
  collideRim(c) {
    if (c.hop) return;
    const r = this.R;
    for (const [p, v, size] of [['x', 'vx', this.W], ['y', 'vy', this.H]]) {
      const low = c[p] < r && c[v] < 0, high = c[p] > size - r && c[v] > 0;
      if (!low && !high) continue;
      const hit = Math.abs(c[v]);
      if (hit > this.rimHop) { c.hop = true; return; }
      c[p] = low ? r : size - r;
      c[v] *= -(p === 'x' ? END_BOUNCE : SIDE_BOUNCE);
      c.rimHits++;
      this.jolt(c, hit);
      this.emit('clink', { coin: c, hit, kind: 'rim', x: p === 'x' ? (low ? 0 : size) : c.x, y: p === 'y' ? (low ? 0 : size) : c.y });
    }
  }

  collideRails(c) {
    const r = this.R;
    if (c.y < r && c.vy < 0) c.y = r; else if (c.y > this.H - r && c.vy > 0) c.y = this.H - r; else return;
    const hit = Math.abs(c.vy);
    c.vy *= -RAIL_BOUNCE;
    c.railHits++;
    this.jolt(c, hit);
    this.emit('clink', { coin: c, hit, kind: 'rail', x: c.x, y: c.y < this.H / 2 ? 0 : this.H });
  }

  collideObstacle(c, o) {
    // Seen along the bar, everything is as if it lay straight.
    const cos = Math.cos(o.turn ?? 0), sin = Math.sin(o.turn ?? 0), along = (c.x - o.x) * cos + (c.y - o.y) * sin;
    const near = o.len ? clamp(along, -o.len, o.len) : 0, ox = o.x + near * cos, oy = o.y + near * sin; // the nearest point of a bar
    const dx = along - near, dy = (c.y - o.y) * cos - (c.x - o.x) * sin, size = o.r + this.R, roaming = roams(o);
    const ax = Math.abs(dx), ay = Math.abs(dy), sx = Math.sign(dx) || 1, sy = Math.sign(dy) || 1;
    const side = size - ax, top = size - ay, corner = size * (SLANT[0] + FLAT * SLANT[1]) - ax * SLANT[0] - ay * SLANT[1];
    const deep = Math.min(side, top, corner); // how far in, through the nearest face
    if (deep <= 0) return;
    const [mx, my] = deep === side ? [sx, 0] : deep === top ? [0, sy] : [sx * SLANT[0], sy * SLANT[1]];
    const nx = mx * cos - my * sin, ny = mx * sin + my * cos;
    c.x += nx * deep;
    c.y += ny * deep;
    if (roaming && !c.hop) { // never squeeze a coin off the table
      c.x = clamp(c.x, this.R, this.W - this.R);
      c.y = clamp(c.y, this.R, this.H - this.R);
    }
    const vn = (c.vx - (roaming ? o.vx : 0)) * nx + (c.vy - (roaming ? o.vy : 0)) * ny;
    if (vn >= 0) return;
    if (o.fragile && o.cracked && -vn > CRACK) { // through it goes, a little slower
      this.obstacles.splice(this.obstacles.indexOf(o), 1);
      c.vx *= 0.8;
      c.vy *= 0.8;
      c.clinks++;
      this.jolt(c, -vn);
      this.emit('shatter', { coin: c, obstacle: o, hit: -vn });
      return;
    }
    // A plate gives a livelier bounce, so the coin makes it back for the second hit.
    const spring = 1 + (o.fragile ? 0.92 : THING_BOUNCE);
    c.vx -= spring * vn * nx;
    c.vy -= spring * vn * ny;
    if (o.fragile && -vn > CRACK) { o.cracked = true; this.emit('crack', { coin: c, obstacle: o }); }
    c.spin += (c.vx * -ny + c.vy * nx) * 0.02;
    c.clinks++;
    if (c.state === 'idle') { c.state = 'slide'; c.since = this.time; c.from ??= this.sideOf(c.x); }
    this.jolt(c, -vn);
    this.emit('clink', { coin: c, hit: -vn, kind: o.kind, x: ox + nx * o.r, y: oy + ny * o.r, obstacle: o });
  }

  // A tap just ahead of the coin knocks it back, once. It works only for a moment and only where the
  // finger came down, so a finger can't lie in wait or push coins about.
  collideFinger(c, f) {
    if (this.time - f.born > TAP_TIME) return;
    const dx = c.x - f.downX, dy = c.y - f.downY, d = Math.hypot(dx, dy) || 1;
    if (d >= FINGER_R + this.R) return;
    const nx = dx / d, ny = dy / d, vn = c.vx * nx + c.vy * ny;
    if (vn >= 0) return;
    f.spent = true;
    c.vx -= 1.25 * vn * nx;
    c.vy -= 1.25 * vn * ny;
    this.jolt(c, -vn);
    this.emit('block', { coin: c, hit: -vn });
  }

  collideCoins(a, b) {
    if (a.state === 'fall' || b.state === 'fall') return;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, min = this.R * 2;
    if (d >= min) return;
    const ma = a.held ? 0 : 1, mb = b.held ? 0 : 1, m = ma + mb;
    if (!m) return;
    const nx = dx / d, ny = dy / d, over = min - d;
    a.x -= nx * over * ma / m; a.y -= ny * over * ma / m;
    b.x += nx * over * mb / m; b.y += ny * over * mb / m;
    const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (vn >= 0) return;
    const j = -1.85 * vn / m;
    a.vx -= j * nx * ma; a.vy -= j * ny * ma;
    b.vx += j * nx * mb; b.vy += j * ny * mb;
    for (const c of [a, b]) if (c.state === 'idle') { c.state = 'slide'; c.since = this.time; }
    this.jolt(a, -vn);
    this.jolt(b, -vn);
    this.emit('clink', { coin: a, hit: -vn, kind: 'coin', x: a.x + nx * this.R, y: a.y + ny * this.R });
  }
}
