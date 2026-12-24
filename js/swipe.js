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
// {dir, speed}, where dir is the angle of the fitted line.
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

  return { dir, speed: sl / st };
}
