// Coin-on-a-table simulation. No DOM in here, so it also runs under Node (see tests/).
// Units are CSS pixels and seconds, with (0,0) at the table's top-left corner.

const SUBSTEP = 1 / 240;
const LOOKBACK = 0.07;    // a press is judged against where the coin was up to 70 ms ago (touch lag)
const FLICK_WINDOW = 0.07; // seconds of swipe that decide the launch speed
const FINGER_R = 17;
const GRAB_SLACK = 22;    // a press this far outside the coin still counts
export const MAT_GRIP = 2.2; // the paper mat slows an arriving coin this much more than the bare table
const RIM_BOUNCE = 0.35;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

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
    // The softest real flick just reaches the far mat; the hardest is 1.7 times that.
    this.minFlick = Math.sqrt(2 * this.friction * W * 0.55);
    this.maxSpeed = this.minFlick * 1.7;
    this.rimHop = this.maxSpeed * 0.6; // hit the table's raised rim harder than this and the coin jumps it
  }

  // Swipes vary several-fold in speed. Squeeze them into the range that works on this table,
  // so harder is still faster but an ordinary swipe always gets across.
  flickSpeed(v) {
    const soft = 200 * this.scale;
    if (v < soft) return this.minFlick * (v / soft);
    return this.minFlick + (this.maxSpeed - this.minFlick) * (1 - Math.exp(-(v - soft) / (1300 * this.scale)));
  }

  // obstacles: circles {x,y,r,move?}, rails: bounce off top/bottom edges, patches: {x,y,r,mu}
  setScene({ obstacles = [], rails = false, patches = [] }) {
    this.obstacles = obstacles;
    this.rails = rails;
    this.patches = patches;
  }

  sideOf(x, slack = 0) {
    if (x < this.matW + slack) return 'L';
    if (x > this.W - this.matW - slack) return 'R';
    return null;
  }

  addCoin(side, y = this.H / 2) {
    const c = {
      x: side === 'L' ? this.matW * 0.5 : this.W - this.matW * 0.5, y,
      vx: 0, vy: 0, angle: 0, spin: 0, curve: 0,
      state: 'idle', held: null, from: null, crossY: null, railHits: 0, rimHits: 0, clinks: 0, hop: false,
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
    const side = this.sideOf(x, 10);
    if (!side) { this.emit('nohands', { x, y }); return; }
    const f = { id, side, x, y, tx: x, ty: y, vx: 0, vy: 0, coin: null, samples: [{ x, y, t }] };
    this.fingers.set(id, f);

    let best = null, bestD = this.R + GRAB_SLACK, at = null;
    for (const c of this.coins) {
      if (c.held || c.state === 'fall') continue;
      const spots = [c, ...c.hist.filter((h) => this.time - h.t <= LOOKBACK)];
      for (const s of spots) {
        if (!this.sideOf(s.x, this.R * 0.6)) continue;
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
    best.held = f;
    best.state = 'held';
    best.since = this.time;
    best.vx = best.vy = best.curve = 0;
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
    while (f.samples.length > 2 && t - f.samples[0].t > 0.16) f.samples.shift();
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
    f.spent = true; // the same finger can't also push the coin it just let go of
    c.held = null;
    c.state = 'idle';
    c.since = this.time;
    c.hist.length = 0;
    if (now === null) return;

    const s = f.samples, last = s[s.length - 1];
    if (now - last.t > 0.06) return;
    const recent = s.filter((p) => last.t - p.t <= FLICK_WINDOW);
    const first = recent[0], dt = last.t - first.t;
    if (dt < 0.004) return;
    let vx = (last.x - first.x) / dt, vy = (last.y - first.y) / dt;
    let v = Math.hypot(vx, vy);
    if (v < 90) return;

    // The coin keeps some of the bend of a curved swipe.
    const k = swipeCurvature(s, Math.min(45, this.matW * 0.3));
    const maxK = 1 / (this.W * 0.3);
    const dead = 1 / (this.W * 1.3);
    c.curve = Math.abs(k) < dead ? 0 : clamp((k - Math.sign(k) * dead) * 0.9, -maxK, maxK);
    // The average direction lags the direction at the moment of letting go.
    const turn = clamp(k * v * dt * 0.5, -0.7, 0.7);
    [vx, vy] = [vx * Math.cos(turn) - vy * Math.sin(turn), vx * Math.sin(turn) + vy * Math.cos(turn)];

    const k2 = this.flickSpeed(v) / v;
    this.launch(c, vx * k2, vy * k2, f.side);
    c.spin = c.curve ? Math.sign(c.curve) * 22 : (vy / v) * 5;
  }

  launch(c, vx, vy, side) {
    Object.assign(c, { vx, vy, from: side, state: 'slide', since: this.time, crossY: null, railHits: 0, rimHits: 0, clinks: 0, hop: false });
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
      if (c.state !== 'slide') continue;
      c.hist.push({ x: c.x, y: c.y, t: this.time });
      while (c.hist.length && this.time - c.hist[0].t > 0.25) c.hist.shift();
    }
  }

  substep(h) {
    this.time += h;
    for (const f of this.fingers.values()) { f.x += f.vx * h; f.y += f.vy * h; }
    for (const o of this.obstacles) if (o.move) {
      const y = o.move(this.time);
      o.vy = (y - o.y) / h;
      o.y = y;
    }
    for (const c of this.coins) {
      if (c.state === 'held') this.stepHeld(c, h);
      else if (c.state === 'fall') this.stepFall(c, h);
      else this.stepFree(c, h);
    }
    for (let i = 0; i < this.coins.length; i++)
      for (let j = i + 1; j < this.coins.length; j++) this.collideCoins(this.coins[i], this.coins[j]);
  }

  stepHeld(c, h) {
    const f = c.held, k = 1 - Math.exp(-h * 60);
    c.x += (clamp(f.x + f.gx, this.R, this.W - this.R) - c.x) * k;
    c.y += (clamp(f.y + f.gy, this.R, this.H - this.R) - c.y) * k;
    // Hands stay on their own mat: past its edge the coin slips out from under the finger.
    if (this.sideOf(c.x, this.R * 0.3) !== f.side) this.release(f, f.samples[f.samples.length - 1].t);
  }

  stepFall(c, h) {
    c.x += c.vx * h * 0.6;
    c.y += c.vy * h * 0.6;
    c.angle += c.spin * h;
    c.fall += h;
  }

  stepFree(c, h) {
    for (const f of this.fingers.values()) if (!f.coin && !f.spent) this.collideFinger(c, f);

    const v = Math.hypot(c.vx, c.vy);
    if (v > 0) {
      const side = this.sideOf(c.x);
      let mu = side && c.from && side !== c.from ? MAT_GRIP : 1;
      for (const p of this.patches) if (Math.hypot(c.x - p.x, c.y - p.y) < p.r) mu = p.mu;
      const v2 = Math.max(0, v - this.friction * mu * h);
      const a = c.curve * v * h, cos = Math.cos(a), sin = Math.sin(a), k = v2 / v;
      [c.vx, c.vy] = [(c.vx * cos - c.vy * sin) * k, (c.vx * sin + c.vy * cos) * k];
      const x0 = c.x;
      c.x += c.vx * h;
      c.y += c.vy * h;
      c.angle += c.spin * h;
      c.spin *= 1 - 1.2 * h;
      const mid = this.W / 2;
      if ((x0 - mid) * (c.x - mid) <= 0 && x0 !== c.x) c.crossY = c.y;

      for (const o of this.obstacles) this.collideObstacle(c, o);
      if (this.rails) this.collideRails(c);
      this.collideRim(c);
      if (c.state === 'slide' && v2 === 0) {
        c.state = 'idle';
        c.spin = 0;
        c.since = this.time;
        this.emit('stop', { coin: c, side: this.sideOf(c.x, this.R * 0.6), from: c.from });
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
      c[v] *= -RIM_BOUNCE;
      c.curve = 0;
      c.rimHits++;
      this.emit('clink', { coin: c, hit, kind: 'rim', x: p === 'x' ? (low ? 0 : size) : c.x, y: p === 'y' ? (low ? 0 : size) : c.y });
    }
  }

  collideRails(c) {
    const r = this.R;
    if (c.y < r && c.vy < 0) c.y = r; else if (c.y > this.H - r && c.vy > 0) c.y = this.H - r; else return;
    const hit = Math.abs(c.vy);
    c.vy *= -0.82;
    c.curve *= 0.3;
    c.railHits++;
    this.emit('clink', { coin: c, hit, kind: 'rail', x: c.x, y: c.y < this.H / 2 ? 0 : this.H });
  }

  collideObstacle(c, o) {
    const dx = c.x - o.x, dy = c.y - o.y, d = Math.hypot(dx, dy) || 1, min = o.r + this.R;
    if (d >= min) return;
    const nx = dx / d, ny = dy / d;
    c.x = o.x + nx * min;
    c.y = o.y + ny * min;
    const vn = c.vx * nx + (c.vy - (o.move ? o.vy : 0)) * ny;
    if (vn >= 0) return;
    c.vx -= 1.65 * vn * nx;
    c.vy -= 1.65 * vn * ny;
    c.curve *= 0.3;
    c.spin += (c.vx * -ny + c.vy * nx) * 0.02;
    c.clinks++;
    if (c.state === 'idle') { c.state = 'slide'; c.since = this.time; }
    this.emit('clink', { coin: c, hit: -vn, kind: o.kind, x: o.x + nx * o.r, y: o.y + ny * o.r, obstacle: o });
  }

  // A finger that is down but not on a coin is a soft bumper, or a bat when it moves.
  collideFinger(c, f) {
    const dx = c.x - f.x, dy = c.y - f.y, d = Math.hypot(dx, dy) || 1, min = FINGER_R + this.R;
    if (d >= min) return;
    const nx = dx / d, ny = dy / d;
    const vn = (c.vx - f.vx) * nx + (c.vy - f.vy) * ny;
    if (vn >= 0) return;
    c.x = f.x + nx * min;
    c.y = f.y + ny * min;
    let vx = c.vx - 1.25 * vn * nx, vy = c.vy - 1.25 * vn * ny;
    const v = Math.hypot(vx, vy), cap = Math.min(1, this.maxSpeed / (v || 1));
    vx *= cap; vy *= cap;
    const active = f.vx * nx + f.vy * ny > 150;
    if (active && v > 90) {
      if (c.from !== f.side || c.state === 'idle') this.launch(c, vx, vy, f.side);
      else { c.vx = vx; c.vy = vy; }
    } else {
      if (c.state === 'slide') this.emit('block', { coin: c, hit: -vn });
      c.vx = vx; c.vy = vy;
      if (c.state === 'idle' && v > 0) { c.state = 'slide'; c.from = f.side; }
    }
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
    this.emit('clink', { coin: a, hit: -vn, kind: 'coin', x: a.x + nx * this.R, y: a.y + ny * this.R });
  }
}

// Signed 1/radius of the circle through the start, middle and end of the final stroke.
// Only the stroke counts: moving the coin into place first shouldn't bend the shot.
export function swipeCurvature(samples, minLength = 45) {
  const seg = (i) => Math.hypot(samples[i].x - samples[i - 1].x, samples[i].y - samples[i - 1].y);
  const speed = (i) => seg(i) / Math.max(0.001, samples[i].t - samples[i - 1].t);
  let start = samples.length - 1, top = 0;
  while (start > 0 && speed(start) > top * 0.4) top = Math.max(top, speed(start--));
  const s = samples.slice(start);
  if (s.length < 3) return 0;
  const len = [0];
  for (let i = 1; i < s.length; i++) len.push(len[i - 1] + Math.hypot(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y));
  const total = len[len.length - 1];
  if (total < minLength) return 0;
  const m = len.findIndex((l) => l >= total / 2);
  const a = s[0], b = s[m], c = s[s.length - 1];
  const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
  const p = Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - b.x, c.y - b.y) * Math.hypot(c.x - a.x, c.y - a.y);
  return p ? (2 * cross) / p : 0;
}
