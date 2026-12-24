// The rules of one round: counts passes, judges catches, takes coins away. No DOM.

const other = (s) => (s === 'L' ? 'R' : 'L');
export const VALUES = { perfect: 25, good: 10, rim: 5 };

export class Match {
  constructor(world, level, emit = () => {}) {
    Object.assign(this, { world, level, emit });
    this.n = 0;
    this.lives = level.rally ? 3 : 5;
    this.misses = 0;
    this.score = 0;
    this.streak = 0;
    this.best = 0;
    this.over = false;
    this.startedAt = null;
    this.endedAt = null;
    this.respawns = [];
    this.to = 'R';
    world.coins = [];
    this.build();
    world.addCoin('L');
    if (level.coins === 2) world.addCoin('R');
  }

  build() {
    this.scene = { ...this.level.scene(this.world, this.n, this.to, this.scene) };
    this.world.setScene(this.scene);
    this.emit('scene', this.scene);
  }

  // The coin now waits on `side`, so the next pass goes the other way.
  ready(side, force) {
    if (!force && this.to === other(side)) return;
    this.to = other(side);
    this.build();
  }

  get elapsed() {
    return this.startedAt === null ? 0 : (this.endedAt ?? this.world.time) - this.startedAt;
  }

  // Seconds left to hold on to the coin in a rally, as 1..0, or null when there is no clock.
  clock(c) {
    if (!this.level.rally || this.startedAt === null || this.over) return null;
    if (c.state !== 'held' && c.state !== 'idle') return null;
    return Math.max(0, 1 - (this.world.time - (c.waitFrom ?? c.since)) / this.level.holdTime(this.n));
  }

  handle(type, e) {
    if (this.over) return;
    if (type === 'flick') {
      this.startedAt ??= this.world.time;
      e.coin.waitFrom = null;
    } else if (type === 'grab') this.onGrab(e);
    else if (type === 'stop') this.onStop(e);
    else if (type === 'drop') this.lose(e.coin, 'Dropped');
  }

  onGrab({ coin, side, from, wasMoving, offset, x, y }) {
    coin.waitFrom ??= this.world.time;
    if (!from || from === side) { this.solo(side); return; }
    if (this.level.stop) { this.foul(coin, 'Let it stop by itself'); this.solo(side); return; }
    if (!wasMoving) { this.emit('note', { coin, text: 'Catch it while it moves' }); this.solo(side); return; }
    const reason = this.level.check?.({ ...coin, x, y }, this.world, this.scene);
    if (reason) { this.foul(coin, reason); this.solo(side); return; }
    this.success(coin, side, offset < 0.6 ? 'perfect' : offset < 1.15 ? 'good' : 'rim');
  }

  solo(side) {
    if (this.level.coins !== 2) this.ready(side);
  }

  onStop({ coin, side, from }) {
    if (!side) { this.lose(coin, 'Out of reach'); return; }
    coin.waitFrom ??= this.world.time;
    if (!this.level.stop || !from || side === from) return;
    coin.from = null;
    const t = this.scene.coaster, d = Math.hypot(coin.x - t.x, coin.y - t.y);
    if (d > t.r) { this.foul(coin, 'Off the coaster'); this.solo(side); return; }
    this.success(coin, side, d < t.r * 0.3 ? 'perfect' : 'good');
  }

  success(coin, side, quality) {
    this.n++;
    this.streak = quality === 'perfect' ? this.streak + 1 : 0;
    this.best = Math.max(this.best, this.streak);
    const times = 1 + Math.min(3, Math.floor(this.streak / 3));
    const value = VALUES[quality] * times;
    this.score += value;
    this.emit('pass', { coin, quality, value, times, streak: this.streak });
    if (this.n >= this.level.need) { this.finish(true); return; }
    if (this.level.coins !== 2) this.ready(side, true);
  }

  foul(coin, text) {
    this.misses++;
    this.streak = 0;
    if (!this.level.rally) this.lives--;
    this.emit('foul', { coin, text });
    if (this.lives <= 0) this.finish(false);
  }

  lose(coin, text) {
    this.misses++;
    this.lives--;
    this.streak = 0;
    this.emit('lost', { coin, text });
    if (this.lives <= 0) { this.finish(false); return; }
    let side = coin.from ?? this.world.sideOf(coin.x) ?? other(this.to);
    if (this.level.coins === 2) {
      const mate = this.world.coins.find((c) => c !== coin && c.state !== 'fall');
      if (mate && mate.state !== 'slide') side = other(this.world.sideOf(mate.x) ?? 'L');
    }
    this.respawns.push({ coin, side, at: this.world.time + 0.75 });
  }

  update() {
    if (this.over) return;
    for (const r of this.respawns.filter((q) => q.at <= this.world.time)) {
      this.world.removeCoin(r.coin);
      this.world.addCoin(r.side);
      this.solo(r.side);
      this.emit('respawn', { side: r.side });
    }
    this.respawns = this.respawns.filter((q) => q.at > this.world.time);
    if (this.level.rally) for (const c of this.world.coins) {
      if (this.clock(c) !== 0 || this.respawns.some((r) => r.coin === c)) continue;
      const side = this.world.sideOf(c.x, this.world.R) ?? 'L';
      if (c.held) c.held.coin = null;
      c.held = null;
      Object.assign(c, { from: side, state: 'fall', fall: 0, vx: 0, vy: 0 });
      this.lose(c, 'Too slow');
    }
  }

  finish(won) {
    this.over = true;
    this.endedAt = this.world.time;
    this.emit('finish', { won, stars: won ? this.stars() : 0 });
  }

  stars() {
    const t = this.level.times;
    if (t) return this.elapsed <= t[0] ? 3 : this.elapsed <= t[1] ? 2 : 1;
    return this.misses === 0 ? 3 : this.misses <= 2 ? 2 : 1;
  }
}
