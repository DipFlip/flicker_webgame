// The start screen: a diner table seen from above one shoulder, with two hands passing the coin.
//
// The room, the hands and the coins are pictures rendered in 3D (see tools/diner/). They were taken
// without perspective, so a hand or a coin can be moved over the table without looking wrong.
// Everything is placed in table units: x along the table, y towards the player, z up.

const TURN = 0.4, COS = Math.cos(TURN), SIN = Math.sin(TURN);
const FLAT = 0.6, TALL = 0.8; // how much depth and height show, seen from this angle
const BACK = -120, FRONT = 130; // the table reaches this far beyond the playing area
const DUSK = '#0c0709'; // the room picture fades to this at its edges

// Each picture: pixels per table unit, and the spot in it (in units) that goes on the point it is drawn at.
const PICTURES = {
  room: { file: 'room.webp', scale: 1.5, x: 640, y: 640 },
  things: { file: 'things.webp', scale: 1.5, x: 197.333, y: 207.333 },
};
for (const pose of ['press', 'hover']) for (const [side, x] of [['L', 420], ['R', 520]]) {
  PICTURES[`hand-${side}-${pose}`] = { file: `hand-${side}-${pose}.webp`, scale: 1.6, x, y: 90 };
  PICTURES[`shadow-${side}-${pose}`] = { file: `shadow-${side}-${pose}.webp`, scale: 0.7, x, y: 90 };
}

function picture(name) {
  const p = PICTURES[name] ??= { file: `${name}.webp`, scale: 3, x: 30, y: 30 }; // coins, fetched when needed
  if (!p.image) {
    p.image = new Image();
    p.image.src = `img/${p.file}`;
    p.loaded = p.image.decode().catch(() => {});
  }
  return p;
}
const shown = (p) => p.image.complete && p.image.naturalWidth > 0;

// A skin painted on its own, so that it can be blended in as one piece.
function flat(skin, w, h) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = Math.ceil(w * 2); c.height = Math.ceil(h * 2);
  g.scale(c.width / w, c.height / h);
  skin.paint(g, w, h);
  return c;
}

export class Room {
  // Settles once the pictures are in; build() again then.
  static ready = Promise.all(Object.keys(PICTURES).map((name) => picture(name).loaded));

  // cx, cy: where the middle of the table goes on screen; k: pixels per table unit
  constructor({ w, h, dpr, cx, cy, k }) {
    Object.assign(this, { w, h, dpr, cx, cy, k });
    this.hands = { L: null, R: null };
  }

  at(x, y, z = 0) {
    const { k } = this;
    return [this.ox + k * (x * COS - y * SIN), this.oy + k * ((x * SIN + y * COS) * FLAT - z * TALL)];
  }

  // Draw on the table, in table units.
  onTable(g, draw) {
    const { k, dpr } = this, [x, y] = this.at(0, 0);
    g.save();
    g.setTransform(dpr * k * COS, dpr * k * SIN * FLAT, -dpr * k * SIN, dpr * k * COS * FLAT, dpr * x, dpr * y);
    draw(g);
    g.restore();
  }

  put(g, name, x, y, z = 0) {
    const p = picture(name);
    if (!shown(p)) return;
    const { k } = this, [sx, sy] = this.at(x, y, z), s = k / p.scale;
    g.drawImage(p.image, sx - p.x * k, sy - p.y * k, p.image.naturalWidth * s, p.image.naturalHeight * s);
  }

  build(world, table, board) {
    const { w, h, dpr } = this, W = world.W, H = world.H, mid = (H + BACK + FRONT) / 2;
    this.ox = 0; this.oy = 0;
    const [mx, my] = this.at(W / 2, mid);
    this.ox = this.cx - mx;
    this.oy = this.cy - my;

    const still = this.still = document.createElement('canvas');
    still.width = Math.round(w * dpr);
    still.height = Math.round(h * dpr);
    const g = still.getContext('2d');
    g.scale(dpr, dpr);
    g.imageSmoothingQuality = 'high';
    g.fillStyle = DUSK; g.fillRect(0, 0, w, h);
    this.put(g, 'room', W / 2, mid);
    if (!shown(picture('room'))) return;
    // The table and the mats were rendered white: multiplying the chosen skins over them keeps the light and shadow.
    this.onTable(g, () => {
      const x = -19, y = BACK + 3, tw = W + 38, th = H + FRONT - BACK - 6;
      g.globalCompositeOperation = 'multiply';
      g.save();
      g.beginPath(); g.roundRect(x, y, tw, th, 27);
      for (const side of ['L', 'R']) { const m = world.mat(side); g.rect(m.x0 + 6, m.y0 + 6, m.x1 - m.x0 - 12, m.y1 - m.y0 - 12); }
      g.clip('evenodd');
      g.drawImage(flat(table, tw, th), x, y, tw, th);
      g.restore();
      for (const side of ['L', 'R']) {
        const m = world.mat(side), mw = m.x1 - m.x0 - 12, mh = m.y1 - m.y0 - 12;
        g.save();
        g.beginPath(); g.roundRect(m.x0 + 6, m.y0 + 6, mw, mh, 5); g.clip();
        g.drawImage(flat(board, mw, mh), m.x0 + 6, m.y0 + 6, mw, mh);
        g.restore();
      }
      // the pool of light under the lamp
      const p = g.createRadialGradient(W / 2, H * 0.45, 60, W / 2, H * 0.45, 420);
      p.addColorStop(0, '#ffe9c4b0'); p.addColorStop(1, '#ffe9c400');
      g.globalCompositeOperation = 'overlay';
      g.beginPath(); g.roundRect(x, y, tw, th, 27); g.clip();
      g.fillStyle = p; g.fillRect(x, y, tw, th);
    });
    this.put(g, 'things', W / 2, mid);
  }

  // ---- each frame ------------------------------------------------------------

  draw(g, world, coin) {
    const { dpr } = this;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.still, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!shown(picture('room'))) return;
    for (const c of world.coins) this.coin(g, c, world.R, coin);
    const hands = ['L', 'R'].map((side) => this.hand(world, side));
    for (const [name, { x, y }] of hands) this.put(g, `shadow-${name}`, x, y);
    for (const [name, { x, y, z }] of hands) this.put(g, `hand-${name}`, x, y, z);
  }

  coin(g, c, R, id) {
    const gone = c.state === 'fall' ? Math.min(1, c.fall / 0.4) : 0;
    g.globalAlpha = 1 - gone;
    if (!gone) this.onTable(g, () => {
      const s = g.createRadialGradient(c.x + 3, c.y + 5, R * 0.8, c.x + 3, c.y + 5, R * 1.4);
      s.addColorStop(0, '#0a0c16b0'); s.addColorStop(1, '#0a0c1600');
      g.fillStyle = s; g.fillRect(c.x - R * 2, c.y - R * 2, R * 4, R * 4);
    });
    this.put(g, `coin-${id}`, c.x, c.y, -gone * 160);
    g.globalAlpha = 1;
  }

  // The index fingertip follows the made-up finger when it presses, and hovers ready when it doesn't.
  hand(world, side) {
    const s = side === 'L' ? 1 : -1, m = world.mat(side), c = world.coins[0];
    const f = [...world.fingers.values()].find((q) => q.side === side);
    const coming = c && c.state === 'slide' && c.from && c.from !== side;
    const goal = f ? { x: f.x, y: f.y, z: 0 }
      : { x: (m.x0 + m.x1) / 2 + s * 8, y: coming ? c.y : world.H * 0.6, z: coming ? 6 : 12 };
    const h = this.hands[side] ??= { ...goal };
    const quick = f ? 0.6 : 0.14;
    h.x += (goal.x - h.x) * quick; h.y += (goal.y - h.y) * quick; h.z += (goal.z - h.z) * (f ? 0.7 : 0.25);
    return [`${side}-${f ? 'press' : 'hover'}`, h];
  }
}
