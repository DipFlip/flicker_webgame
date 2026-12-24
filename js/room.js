// The start screen: a diner table seen from above one shoulder, with two hands passing the coin.
//
// Everything is placed in table units (x along the table, y towards the player, z up) and
// projected without perspective, so flat things can be drawn with one canvas transform.

import { drawMat } from './art.js';

const TAU = Math.PI * 2;
const TURN = 0.4, COS = Math.cos(TURN), SIN = Math.sin(TURN);
const FLAT = 0.6, TALL = 0.8; // how much depth and height show, seen from this angle
const BACK = -120, FRONT = 130; // the table reaches this far beyond the playing area
const FLOOR = -230, WALL = -330;

function heart(g, s) {
  g.beginPath();
  g.moveTo(0, s);
  g.bezierCurveTo(-s * 1.5, -s * 0.1, -s * 0.8, -s * 1.1, 0, -s * 0.35);
  g.bezierCurveTo(s * 0.8, -s * 1.1, s * 1.5, -s * 0.1, 0, s);
  g.fill();
}
const SUITS = {
  heart: ['#c8322b', heart],
  spade: ['#26262b', (g, s) => { g.save(); g.scale(1, -1); heart(g, s); g.restore(); g.beginPath(); g.moveTo(0, 0); g.lineTo(s * 0.45, s * 1.15); g.lineTo(-s * 0.45, s * 1.15); g.fill(); }],
  diamond: ['#c8322b', (g, s) => { g.beginPath(); g.moveTo(0, -s * 1.1); g.lineTo(s * 0.8, 0); g.lineTo(0, s * 1.1); g.lineTo(-s * 0.8, 0); g.fill(); }],
};

export class Room {
  // cx, cy: where the middle of the table goes on screen; k: pixels per table unit
  constructor({ w, h, dpr, cx, cy, k }) {
    Object.assign(this, { w, h, dpr, cx, cy, k });
    this.hands = { L: null, R: null };
  }

  at(x, y, z = 0) {
    const { k } = this;
    return [this.ox + k * (x * COS - y * SIN), this.oy + k * ((x * SIN + y * COS) * FLAT - z * TALL)];
  }

  // Draw on a level surface at height z, in table units.
  onLevel(g, z, draw) {
    const { k, dpr } = this, [x, y] = this.at(0, 0, z);
    g.save();
    g.setTransform(dpr * k * COS, dpr * k * SIN * FLAT, -dpr * k * SIN, dpr * k * COS * FLAT, dpr * x, dpr * y);
    draw(g);
    g.restore();
  }

  // Draw on an upright surface facing the player at depth y; canvas y runs down from z = 0.
  onWall(g, depth, draw) {
    const { k, dpr } = this, [x, y] = this.at(0, depth, 0);
    g.save();
    g.setTransform(dpr * k * COS, dpr * k * SIN * FLAT, 0, dpr * k * TALL, dpr * x, dpr * y);
    draw(g);
    g.restore();
  }

  build(world, table, board) {
    const { w, h, dpr, k } = this, W = world.W, H = world.H;
    this.ox = 0; this.oy = 0;
    const [mx, my] = this.at(W / 2, (H + BACK + FRONT) / 2);
    this.ox = this.cx - mx;
    this.oy = this.cy - my;

    const still = this.still = document.createElement('canvas');
    still.width = Math.round(w * dpr);
    still.height = Math.round(h * dpr);
    const g = still.getContext('2d');
    g.scale(dpr, dpr);
    this.walls(g, W);
    this.tableTop(g, W, H, table);
    this.onLevel(g, 0, () => { for (const side of ['L', 'R']) drawMat(g, world.mat(side), board); });
    this.flatThings(g, W, H);
    this.standingThings(g, W);
    // lamp light in the middle, dusk at the edges
    const v = g.createRadialGradient(this.cx, this.cy - 60 * k, 120 * k, this.cx, this.cy, Math.max(w, h) * 0.85);
    v.addColorStop(0, '#ffd99a26'); v.addColorStop(0.45, '#2a151800'); v.addColorStop(1, '#14080acc');
    g.fillStyle = v; g.fillRect(0, 0, w, h);
  }

  walls(g, W) {
    g.fillStyle = '#1f5457'; g.fillRect(0, 0, this.w, this.h);
    this.onWall(g, WALL, () => {
      // window on a night street
      const x = 20, y = -330, w = 300, h = 210;
      const sky = g.createLinearGradient(0, y, 0, y + h);
      sky.addColorStop(0, '#141b42'); sky.addColorStop(1, '#4a3166');
      g.fillStyle = '#fff1da'; g.fillRect(x - 12, y - 12, w + 24, h + 24);
      g.fillStyle = sky; g.fillRect(x, y, w, h);
      g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
      for (const [bx, bw, bh] of [[0, 60, 110], [66, 44, 80], [116, 70, 140], [194, 50, 96], [250, 60, 122]]) {
        g.fillStyle = '#0d1230'; g.fillRect(x + bx, y + h - bh, bw, bh);
        g.fillStyle = '#ffd36b';
        for (let i = 0; i < bw / 16 - 1; i++) for (let j = 0; j < bh / 20 - 1; j++) if ((i * 7 + j * 5 + bx) % 3) g.fillRect(x + bx + 8 + i * 16, y + h - bh + 9 + j * 20, 6, 9);
      }
      g.fillStyle = '#fdf0c4'; g.beginPath(); g.arc(x + 236, y + 40, 19, 0, TAU); g.fill();
      g.restore();
      g.fillStyle = '#fff1da'; g.fillRect(x + w / 2 - 4, y, 8, h);
      // framed pictures
      for (const [px, py, pw, ph, c] of [[395, -320, 78, 96, '#e0a13c'], [500, -290, 96, 72, '#e58b78'], [650, -330, 84, 104, '#a5dccb'], [-130, -300, 90, 110, '#e58b78']]) {
        g.fillStyle = '#17282a'; g.fillRect(px + 5, py + 6, pw, ph);
        g.fillStyle = '#fff1da'; g.fillRect(px, py, pw, ph);
        g.fillStyle = c; g.fillRect(px + 9, py + 9, pw - 18, ph - 18);
        g.fillStyle = '#fff6e6'; g.beginPath(); g.arc(px + pw / 2, py + ph / 2, Math.min(pw, ph) * 0.24, 0, TAU); g.fill();
        g.fillStyle = '#5b2f16'; g.beginPath(); g.arc(px + pw / 2, py + ph / 2, Math.min(pw, ph) * 0.15, 0, TAU); g.fill();
      }
      g.fillStyle = '#dfe8e9'; g.fillRect(-1500, -86, 4000, 8);
      g.fillStyle = '#17393b'; g.fillRect(-1500, -78, 4000, 400);
    });
    // floor
    this.onLevel(g, FLOOR, () => {
      const t = 95;
      for (let i = -14; i < 22; i++) for (let j = 0; j < 20; j++) {
        g.fillStyle = (i + j) % 2 ? '#3a1d21' : '#d9b9a0';
        g.fillRect(i * t, WALL + j * t, t + 0.5, t + 0.5);
      }
      const s = g.createRadialGradient(W / 2, 140, 60, W / 2, 140, 560);
      s.addColorStop(0, '#0d0506d0'); s.addColorStop(1, '#0d050600');
      g.fillStyle = s; g.fillRect(-500, WALL, 1700, 1400);
    });
    // padded bench against the wall
    this.onWall(g, WALL + 14, () => {
      const top = -40, bottom = 184;
      g.fillStyle = '#7f1c1d'; g.fillRect(-60, top + 8, 800, bottom - top);
      for (let x = -60; x < 740; x += 50) {
        const p = g.createLinearGradient(x, 0, x + 50, 0);
        p.addColorStop(0, '#96231f'); p.addColorStop(0.45, '#d8463c'); p.addColorStop(1, '#96231f');
        g.fillStyle = p; g.beginPath(); g.roundRect(x + 1, top, 48, bottom - top, 14); g.fill();
      }
      g.fillStyle = '#f0d9b8'; g.fillRect(-64, top - 6, 808, 9);
    });
  }

  tableTop(g, W, H, table) {
    const x = -22, y = BACK, w = W + 44, h = H + FRONT - BACK, { k } = this;
    // pedestal
    const [px, top] = this.at(W / 2, 70, -10), [, foot] = this.at(W / 2, 70, FLOOR);
    this.onLevel(g, FLOOR, () => { g.fillStyle = '#8fa3a6'; g.beginPath(); g.arc(W / 2, 70, 105, 0, TAU); g.fill(); });
    this.onLevel(g, FLOOR + 9, () => { g.fillStyle = '#dfe8e9'; g.beginPath(); g.arc(W / 2, 70, 98, 0, TAU); g.fill(); });
    const c = g.createLinearGradient(px - 22 * k, 0, px + 22 * k, 0);
    c.addColorStop(0, '#5f7276'); c.addColorStop(0.35, '#f7fafa'); c.addColorStop(1, '#5f7276');
    g.fillStyle = c; g.fillRect(px - 22 * k, top, 44 * k, foot - top);
    // ribbed metal edge, then the top
    for (let z = -24; z <= 0; z += 1.5) this.onLevel(g, z, () => {
      g.fillStyle = z > -1 ? '#eef4f4' : Math.round(-z / 1.5) % 5 === 2 ? '#6d8084' : '#c3cfd1';
      g.beginPath(); g.roundRect(x - 7, y - 7, w + 14, h + 14, 34); g.fill();
    });
    this.onLevel(g, 0, () => {
      g.beginPath(); g.roundRect(x, y, w, h, 28); g.clip();
      g.translate(x, y);
      table.paint(g, w, h);
    });
  }

  flatThings(g, W, H) {
    const card = (x, y, a, suit, count) => {
      g.save();
      g.translate(x, y); g.rotate(a);
      g.fillStyle = '#0b282945'; g.beginPath(); g.roundRect(-27, -37, 58, 80, 6); g.fill();
      g.fillStyle = '#fffdf7'; g.beginPath(); g.roundRect(-29, -40, 58, 80, 6); g.fill();
      g.strokeStyle = '#17393b30'; g.lineWidth = 1; g.stroke();
      const [color, pip] = SUITS[suit];
      g.fillStyle = color;
      for (const [px, py] of { 1: [[0, 0]], 2: [[0, -20], [0, 20]], 3: [[0, -23], [0, 0], [0, 23]], 4: [[-12, -20], [12, -20], [-12, 20], [12, 20]] }[count]) {
        g.save(); g.translate(px, py); pip(g, count === 1 ? 15 : 7.5); g.restore();
      }
      g.restore();
    };
    this.onLevel(g, 0, () => {
      card(W * 0.42, H + 66, -0.42, 'spade', 3);
      card(W * 0.48, H + 60, -0.12, 'heart', 4);
      card(W * 0.545, H + 64, 0.2, 'spade', 1);
      card(W * 0.3, -66, 1.2, 'diamond', 2);
      card(W * 0.36, -54, 0.5, 'heart', 1);
      // the bill
      g.save();
      g.translate(W * 0.93, -58); g.rotate(-0.2);
      g.fillStyle = '#0b282940'; g.fillRect(-26, -36, 60, 82);
      g.fillStyle = '#e3f0dc'; g.fillRect(-30, -40, 60, 82);
      g.fillStyle = '#c8322b'; g.fillRect(-22, -32, 44, 7);
      g.fillStyle = '#17393b70';
      for (let i = 0; i < 5; i++) g.fillRect(-22, -16 + i * 10, 26 + ((i * 13) % 17), 3);
      g.restore();
    });
  }

  // A round thing standing on the table, as a stack of [radius, height, color] slices from the bottom up.
  turned(g, x, y, slices, base = 0) {
    const { k } = this;
    this.onLevel(g, 0, () => { g.fillStyle = '#0b282950'; g.beginPath(); g.ellipse(x + slices[0][0] * 0.5, y + 4, slices[0][0] * 1.4, slices[0][0] * 1.05, 0, 0, TAU); g.fill(); });
    let z = base;
    for (const [r0, height, color, r1 = r0, lid] of slices) {
      const [cx, y0] = this.at(x, y, z), [, y1] = this.at(x, y, z + height), a = r0 * k, b = r1 * k;
      g.fillStyle = color;
      g.beginPath(); g.ellipse(cx, y0, a, a * FLAT, 0, 0, Math.PI);
      g.lineTo(cx - b, y1); g.ellipse(cx, y1, b, b * FLAT, 0, Math.PI, 0, true); g.closePath(); g.fill();
      const shade = g.createLinearGradient(cx - a, 0, cx + a, 0);
      shade.addColorStop(0, '#0003'); shade.addColorStop(0.3, '#fff5'); shade.addColorStop(0.55, '#fff0'); shade.addColorStop(1, '#0005');
      g.fillStyle = shade; g.fill();
      g.fillStyle = lid ?? color;
      g.beginPath(); g.ellipse(cx, y1, b, b * FLAT, 0, 0, TAU); g.fill();
      if (lid) { g.strokeStyle = color; g.lineWidth = 2.5 * k; g.stroke(); }
      z += height;
    }
  }

  standingThings(g, W) {
    const sauce = (x, y, c, cap) => this.turned(g, x, y, [[17, 62, c], [17, 14, c, 8], [6, 16, cap, 3]]);
    // napkin holder: a chrome box with paper in it
    const box = (x, y, w, d, h, front, side, top) => {
      const p = (dx, dy, z) => this.at(x + dx, y + dy, z);
      for (const [pts, c] of [[[p(0, d, 0), p(w, d, 0), p(w, d, h), p(0, d, h)], front], [[p(w, d, 0), p(w, 0, 0), p(w, 0, h), p(w, d, h)], side], [[p(0, 0, h), p(w, 0, h), p(w, d, h), p(0, d, h)], top]]) {
        g.fillStyle = c; g.beginPath(); pts.forEach((q) => g.lineTo(...q)); g.fill();
      }
    };
    box(W * 0.5, -104, 74, 34, 62, '#dfe8e9', '#7d9094', '#f7fafa');
    box(W * 0.5 + 9, -70, 56, 1, 48, '#fffdf7', '#fffdf7', '#fffdf7');
    sauce(W * 0.67, -92, '#c8322b', '#fff6e6');
    sauce(W * 0.735, -78, '#e0a92f', '#fff6e6');
    this.turned(g, W * 0.655, -46, [[11, 24, '#eef4f4'], [11, 9, '#a9b8bb', 8]]);
    this.turned(g, W * 0.71, -36, [[11, 24, '#37373c'], [11, 9, '#a9b8bb', 8]]);
    // coffee, with its saucer
    this.turned(g, W * 0.13, -62, [[38, 4, '#fffaf0', 40], [15, 27, '#fffdf7', 24, '#5b2f16']]);
    const [hx, hy] = this.at(W * 0.13 + 27, -62, 20);
    g.strokeStyle = '#fffdf7'; g.lineWidth = 5 * this.k; g.beginPath(); g.arc(hx, hy, 8 * this.k, -1.6, 1.9); g.stroke();
  }

  // ---- each frame ------------------------------------------------------------

  draw(g, world, coinArt) {
    const { dpr } = this;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.still, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const c of world.coins) this.coin(g, c, coinArt);
    for (const side of ['L', 'R']) this.hand(g, world, side);
  }

  coin(g, c, art) {
    const R = art.R, gone = c.state === 'fall' ? Math.min(1, c.fall / 0.4) : 0, z = -gone * 160;
    g.globalAlpha = 1 - gone;
    if (!gone) this.onLevel(g, 0, () => { g.fillStyle = '#0b282955'; g.beginPath(); g.arc(c.x + 5, c.y + 4, R * 1.05, 0, TAU); g.fill(); });
    for (let i = 0; i < 4; i++) this.onLevel(g, z + i * 1.6, () => { g.fillStyle = '#0006'; if (!i) return; g.translate(c.x, c.y); g.rotate(c.angle); g.drawImage(art.face, -art.size / 2, -art.size / 2, art.size, art.size); if (i < 3) { g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fill(); } });
    g.globalAlpha = 1;
  }

  // The index fingertip follows the made-up finger when it presses, and hovers ready when it doesn't.
  hand(g, world, side) {
    const s = side === 'L' ? 1 : -1, m = world.mat(side), c = world.coins[0], { k } = this;
    const f = [...world.fingers.values()].find((q) => q.side === side);
    const coming = c && c.state === 'slide' && c.from && c.from !== side;
    const goal = f ? { x: f.x, y: f.y, z: 7 }
      : { x: (m.x0 + m.x1) / 2 + s * 8, y: coming ? c.y : world.H * 0.6, z: coming ? 26 : 34 };
    const h = this.hands[side] ??= { ...goal };
    const quick = f ? 0.6 : 0.14;
    h.x += (goal.x - h.x) * quick; h.y += (goal.y - h.y) * quick; h.z += (goal.z - h.z) * (f ? 0.7 : 0.25);

    const at = (dx, dy, dz) => this.at(h.x + s * dx, h.y + dy, h.z + dz);
    this.onLevel(g, 0, () => {
      g.fillStyle = '#0b28292e';
      g.beginPath(); g.ellipse(h.x + h.z * 0.4 + s * 6, h.y + 62, 34, 62, 0, 0, TAU); g.fill();
    });
    g.lineCap = g.lineJoin = 'round';
    const limb = (points, width, color, edge) => {
      for (const [c2, w2] of [[edge, width + 3.5], [color, width]]) {
        g.strokeStyle = c2; g.lineWidth = w2 * k;
        g.beginPath(); points.forEach((p) => g.lineTo(...p)); g.stroke();
      }
    };
    const skin = '#d99a6c', line = '#8a5232';
    // dx runs towards the middle of the table, which is the thumb's side on both hands
    limb([at(4, 158, 26), at(70, 760, 40)], 60, '#2c5f9e', '#1b3d69'); // sleeve
    limb([at(3, 146, 26), at(5, 162, 26)], 54, '#fff6e6', '#b9a88c'); // cuff
    limb([at(20, 104, 22), at(31, 76, 12), at(24, 56, 5)], 14, skin, line); // thumb
    limb([at(-3, 92, 24), at(1, 126, 25)], 46, skin, line); // back of the hand
    for (const [dx, dy] of [[-29, 84], [-20, 77], [-10, 74]]) limb([at(dx, dy + 16, 24), at(dx, dy, 14)], 14, skin, line); // folded fingers
    limb([at(4, 88, 27), at(3, 44, 27), at(0, 0, 3)], 15, skin, line); // index finger
    g.strokeStyle = skin; g.lineWidth = 14 * k; g.beginPath(); g.moveTo(...at(4, 84, 27)); g.lineTo(...at(2, 108, 26)); g.stroke();
    const [nx, ny] = at(-0.5, 3, 9);
    g.fillStyle = '#f3cdb0'; g.beginPath(); g.ellipse(nx, ny, 5 * k, 5.5 * k, 0, 0, TAU); g.fill();
  }
}
