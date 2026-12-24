// Plays the game with made-up fingers. Used for the demo behind the menu and by the tests.
// aim(world, coin, side) returns {y, dir, speed} for the next flick.

import { MAT_GRIP } from './physics.js';

export class Bot {
  constructor(world, { aim = straight, catchCoins = true, pause = 0.35, sloppy = 0 } = {}) {
    Object.assign(this, { world, aim, catchCoins, pause, sloppy });
    this.jobs = new Map();
    this.next = 1;
  }

  update() {
    const w = this.world;
    for (const c of w.coins) {
      const job = this.jobs.get(c);
      if (c.state === 'fall') { this.drop(c); continue; }
      if (job) { this.advance(c, job); continue; }
      if (c.state === 'idle' && w.sideOf(c.x, w.R * 0.9, c.y) && w.time - c.since > 0.25) {
        this.grab(c, c.x, c.y);
      } else if (this.catchCoins && c.state === 'slide' && c.from) {
        const to = c.from === 'L' ? 'R' : 'L';
        const m = w.mat(to), edge = to === 'R' ? c.x - m.x0 : m.x1 - c.x;
        if (w.sideOf(c.x, w.R * 0.4, c.y) === to && edge > (m.x1 - m.x0) * 0.35) {
          const s = this.sloppy;
          this.grab(c, c.x + (Math.random() - 0.5) * s, c.y + (Math.random() - 0.5) * s);
        }
      }
    }
    for (const c of this.jobs.keys()) if (!w.coins.includes(c)) this.drop(c);
  }

  drop(c) {
    const job = this.jobs.get(c);
    if (job) this.world.fingerUp(job.id, this.world.time, true);
    this.jobs.delete(c);
  }

  grab(c, x, y) {
    const w = this.world, id = `bot${this.next++}`;
    w.fingerDown(id, x, y, w.time);
    if (!c.held) { w.fingerUp(id, w.time); return; }
    this.jobs.set(c, { id, start: w.time, x, y, side: c.held.side });
  }

  advance(c, job) {
    const w = this.world, t = w.time - job.start;
    if (c.held?.id !== job.id) { w.fingerUp(job.id, w.time); this.jobs.delete(c); return; }
    if (t < this.pause) return;
    if (!job.shot) {
      const shot = this.aim(w, c, job.side);
      if (!shot) return;
      job.shot = shot;
      job.x0 = job.x; job.y0 = job.y; job.t0 = w.time;
      job.sx = job.side === 'L' ? w.matW * 0.28 : w.W - w.matW * 0.28;
    }
    const s = job.shot, u = w.time - job.t0, settle = 0.2;
    if (u < settle) {
      const k = u / settle, e = k * k * (3 - 2 * k);
      job.x = job.x0 + (job.sx - job.x0) * e;
      job.y = job.y0 + (s.y - job.y0) * e;
    } else {
      job.px ??= job.x; job.py ??= job.y; job.last ??= w.time;
      const dt = w.time - job.last;
      job.last = w.time;
      const len = s.speed * (u - settle);
      job.x += Math.cos(s.dir) * s.speed * dt;
      job.y += Math.sin(s.dir) * s.speed * dt;
      if (len > w.matW * 0.6) {
        w.fingerMove(job.id, job.x, job.y, w.time);
        w.fingerUp(job.id, w.time);
        this.jobs.delete(c);
        return;
      }
    }
    w.fingerMove(job.id, job.x, job.y, w.time);
  }
}

// Launch speed that carries the coin `distance` from the edge of its mat, and the swipe that gives it.
export function speedFor(w, distance) {
  const table = Math.min(distance, w.W * 0.48);
  const want = Math.sqrt(2 * w.friction * (table + (distance - table) * MAT_GRIP));
  let lo = 100, hi = 6000;
  for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (w.flickSpeed(mid) < want) lo = mid; else hi = mid; }
  return lo;
}

export function straight(w, c, side) {
  return { y: w.H * (0.35 + Math.random() * 0.3), dir: side === 'L' ? 0 : Math.PI, speed: speedFor(w, w.W * 0.66) };
}
