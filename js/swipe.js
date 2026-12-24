// Works out what a swipe was meant to do from noisy touch samples {x, y, t}.
//
// A fingertip slows down and rolls sideways as it lifts, so the last few samples often point
// somewhere the player never meant. The direction is therefore a line fitted through the whole
// stroke, and the moments around lift-off count for little.

const TAIL = 0.045;      // seconds before lift-off that are played down...
const TAIL_SHARE = 0.45; // ...but never more than this share of the stroke
const SPEED_SPAN = 0.024; // speeds are measured over this long, so one uneven sample doesn't matter
const STALE = 0.08;      // stopped for this long before lifting: put down, not flicked

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function speedAt(s, i) {
  let j = i - 1;
  while (j > 0 && s[i].t - s[j].t < SPEED_SPAN) j--;
  return dist(s[i], s[j]) / Math.max(0.004, s[i].t - s[j].t);
}

// Returns null when the coin was just put down, otherwise
// {dir, speed, curve, ahead}: dir is the fitted line's angle, curve is a signed 1/radius,
// and ahead is the distance from the middle of the fit to the lift-off point.
export function readSwipe(samples, now) {
  const s = samples.filter((p, i) => !i || p.t > samples[i - 1].t);
  if (s.length < 2) return null;
  const speeds = s.map((_, i) => (i ? speedAt(s, i) : 0));
  const end = s.length - 1;

  // The final stroke: back from lift-off to where the finger was last slow.
  let start = end, top = 0;
  while (start > 0 && speeds[start] > top * 0.4) top = Math.max(top, speeds[start--]);
  let lastFast = end;
  while (lastFast > 0 && speeds[lastFast] < top * 0.5) lastFast--;
  if (top < 90 || now - s[lastFast].t > STALE) return null;

  const stroke = s.slice(start), n = stroke.length;
  const a = stroke[0], z = stroke[n - 1], span = z.t - a.t;
  const tail = Math.min(TAIL, span * TAIL_SHARE);

  // Weighted line fit. Each piece of the path counts by its length.
  let sw = 0, sx = 0, sy = 0, st = 0, sl = 0;
  const pieces = [];
  for (let i = 1; i < n; i++) {
    const p = stroke[i - 1], q = stroke[i], len = dist(p, q);
    const left = z.t - (p.t + q.t) / 2;
    const trust = Math.max(0.05, Math.min(1, left / tail)) ** 2;
    const w = len * trust, x = (p.x + q.x) / 2, y = (p.y + q.y) / 2;
    pieces.push({ w, x, y, vx: (q.x - p.x) * trust, vy: (q.y - p.y) * trust });
    sw += w; sx += w * x; sy += w * y;
    st += trust * (q.t - p.t); sl += w;
  }
  if (!sw) return null;
  const cx = sx / sw, cy = sy / sw;
  let xx = 0, xy = 0, yy = 0, hx = 0, hy = 0;
  for (const { w, x, y, vx, vy } of pieces) {
    xx += w * (x - cx) ** 2; yy += w * (y - cy) ** 2; xy += w * (x - cx) * (y - cy);
    hx += vx; hy += vy;
  }
  let dir = Math.atan2(hy, hx);
  if (pieces.length > 2) {
    const fit = 0.5 * Math.atan2(2 * xy, xx - yy);
    dir = Math.cos(fit - dir) < 0 ? fit + Math.PI : fit;
  }

  // A real arc bends all the way along; a hook at the end vanishes when the end is left out.
  const body = stroke.filter((p) => z.t - p.t >= tail * 0.8);
  const k1 = curvature(body), k2 = curvature(body.slice(0, -1), 0);
  const curve = k1 * k2 <= 0 ? 0 : Math.abs(k1) < Math.abs(k2) ? k1 : k2;
  return { dir, speed: sl / st, curve, ahead: Math.hypot(z.x - cx, z.y - cy) };
}

// Signed 1/radius of the circle through the start, middle and end of a stroke.
// Bows of less than minBow pixels are just a shaky finger and count as straight.
export function curvature(s, minBow = 1.2) {
  if (s.length < 3) return 0;
  const len = [0];
  for (let i = 1; i < s.length; i++) len.push(len[i - 1] + dist(s[i], s[i - 1]));
  const total = len[len.length - 1];
  const a = s[0], b = s[len.findIndex((l) => l >= total / 2)], c = s[s.length - 1];
  const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
  const p = dist(a, b) * dist(b, c) * dist(a, c);
  const k = p ? (2 * cross) / p : 0;
  return (Math.abs(k) * total ** 2) / 8 < minBow ? 0 : k;
}
