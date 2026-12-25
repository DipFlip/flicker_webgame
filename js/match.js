// The rules of one round: counts passes and judges catches. No DOM.
// One miss ends it. A coin that stops before it's caught only breaks the combo.

const other = (s) => (s === 'L' ? 'R' : 'L');

export class Match {
  constructor(world, level, emit = () => {}) {
    Object.assign(this, { world, level, emit });
    this.n = 0;
    this.perfects = 0;
    this.bestCombo = 0;
    this.combo = 0; // catches in a row without the coin stopping first
    this.score = 0;
    this.mats = {};
    this.streak = 0;
    this.over = false;
    this.startedAt = null;
    this.endedAt = null;
    this.to = 'R';
    world.coins = [];
    this.build();
    world.addCoin('L');
    if (level.coins === 2) world.addCoin('R');
  }

  build() {
    const scene = { ...this.level.scene(this.world, this.n, this.to, this.scene) };
    // Only the receiving mat changes; the coin is still lying on the other one.
    this.mats = scene.mat ? { ...this.mats, [this.to]: scene.mat } : {};
    this.scene = { ...scene, mats: this.mats };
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

  // Time left to hold on to a caught coin where the level limits it (holdTime), as 1..0, or null when there is no clock.
  // A fresh coin has none, so the game can be left alone.
  clock(c) {
    if (!this.level.holdTime || !c.waitFrom || this.over) return null;
    if (c.state !== 'held' && c.state !== 'idle') return null;
    return Math.max(0, 1 - (this.world.time - c.waitFrom) / this.level.holdTime(this.n));
  }

  handle(type, e) {
    if (this.over) return;
    if (type === 'flick') {
      this.startedAt ??= this.world.time;
      e.coin.waitFrom = null;
    } else if (type === 'grab') this.onGrab(e);
    else if (type === 'stop') this.onStop(e);
    else if (type === 'drop') this.fail('Dropped');
  }

  onGrab({ coin, side, from, wasMoving, offset, x, y }) {
    if (from) coin.waitFrom ??= this.world.time;
    if (!from || from === side) { this.solo(side); return; }
    if (this.level.stop) { this.fail('Let it stop by itself'); return; }
    if (!wasMoving) { this.solo(side); return; }
    const reason = this.level.check?.({ ...coin, x, y, offset }, this.world, this.scene);
    if (reason) { this.fail(reason); return; }
    this.success(coin, side, offset < 0.6 ? 'perfect' : offset < 1.15 ? 'good' : 'rim');
  }

  solo(side) {
    if (this.level.coins !== 2) this.ready(side);
  }

  onStop({ coin, side, from }) {
    if (!side) { this.fail('Out of reach'); return; }
    if (from) coin.waitFrom ??= this.world.time;
    if (!from || side === from) return;
    if (!this.level.stop) {
      const broken = this.level.rally && this.combo > 1;
      this.combo = 0;
      this.emit('stopped', { text: broken ? 'Combo broken' : 'Catch it while it moves' });
      return;
    }
    coin.from = null;
    const t = this.scene.coaster, d = Math.hypot(coin.x - t.x, coin.y - t.y);
    if (d > t.r) { this.fail('Off the coaster'); return; }
    this.success(coin, side, d < t.r * 0.3 ? 'perfect' : 'good');
  }

  success(coin, side, quality) {
    this.n++;
    this.streak = quality === 'perfect' ? this.streak + 1 : 0;
    if (quality === 'perfect') this.perfects++;
    // Every catch is worth the combo so far, and a perfect one twice that. Twice again for a real
    // juggle: the other coin was in the air too.
    const juggled = this.world.coins.some((c) => c !== coin && c.state === 'slide' && c.from);
    this.combo++;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.score += this.combo * (quality === 'perfect' ? 2 : 1) * (juggled ? 2 : 1);
    this.emit('pass', { coin, quality, juggled, streak: this.streak });
    if (this.n >= this.level.need) { this.finish(); return; }
    if (this.level.coins !== 2) this.ready(side, true);
  }

  fail(text) {
    this.over = true;
    this.endedAt = this.world.time;
    this.emit('fail', { text });
  }

  update() {
    if (this.over || !this.level.holdTime) return;
    for (const c of this.world.coins) {
      if (this.clock(c) !== 0) continue;
      if (c.held) c.held.coin = null;
      Object.assign(c, { held: null, state: 'fall', fall: 0, vx: 0, vy: 0 });
      this.fail('Too slow');
      return;
    }
  }

  finish() {
    this.over = true;
    this.endedAt = this.world.time;
    this.emit('finish', { stars: this.stars() });
  }

  stars() {
    const t = this.level.times;
    if (t) return this.elapsed <= t[0] ? 3 : this.elapsed <= t[1] ? 2 : 1;
    return this.perfects >= this.perfectsFor(3) ? 3 : this.perfects >= this.perfectsFor(2) ? 2 : 1;
  }

  perfectsFor(stars) {
    return Math.ceil(this.level.need * (stars === 3 ? 0.8 : 0.4));
  }
}
