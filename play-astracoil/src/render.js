// Canvas drawing. Everything is drawn in code; glows are pre-rendered sprites (no shadowBlur per frame).
import { HUD_TOP, TRAIL_LIFE, makeRng, moonBox } from './logic.js';

function glowSprite(color, size = 64) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, color);
  grad.addColorStop(0.25, color + 'aa');
  grad.addColorStop(1, color + '00');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

const INK = '#10183a';

export const STAR_HUES = ['#5cf2ff', '#ff6ad5', '#b4ff5a', '#ffd84a', '#a98bff'];

const hex = (c, i) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
const mixCache = new Map();
function mix(a, b, t) {
  const q = Math.round(t * 12), key = a + b + q;
  let v = mixCache.get(key);
  if (!v) { v = '#' + [0, 1, 2].map((i) => Math.round(hex(a, i) + (hex(b, i) - hex(a, i)) * (q / 12)).toString(16).padStart(2, '0')).join(''); mixCache.set(key, v); } // stays hex, so it can be mixed again
  return v;
}

function starPath(g, x, y, outer, inner, points, rot) {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = rot + (i / (points * 2)) * Math.PI * 2, r = i % 2 ? inner : outer;
    g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  g.closePath();
}

// Colour-blind safe: each star colour also has its own shape (circle, heart, triangle, square, plus).
export function drawMark(g, hue, x, y, r) {
  g.beginPath();
  if (hue === 0) g.arc(x, y, r * 0.95, 0, Math.PI * 2);
  else if (hue === 1) {
    g.moveTo(x, y + r);
    g.bezierCurveTo(x - r * 1.7, y - r * 0.15, x - r * 0.75, y - r * 1.45, x, y - r * 0.45);
    g.bezierCurveTo(x + r * 0.75, y - r * 1.45, x + r * 1.7, y - r * 0.15, x, y + r);
  } else if (hue === 2) {
    g.moveTo(x, y - r * 1.2);
    g.lineTo(x + r * 1.15, y + r * 0.8);
    g.lineTo(x - r * 1.15, y + r * 0.8);
  } else if (hue === 3) g.rect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7);
  else {
    const a = r * 0.4, b = r * 1.15;
    for (const [dx, dy] of [[-a, -b], [a, -b], [a, -a], [b, -a], [b, a], [a, a], [a, b], [-a, b], [-a, a], [-b, a], [-b, -a], [-a, -a]]) g.lineTo(x + dx, y + dy);
  }
  g.closePath();
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(255,255,255,0.75)'; // a light rim outside the ink one
  g.lineWidth = r * 0.95;
  g.stroke();
  g.strokeStyle = INK;
  g.lineWidth = r * 0.55;
  g.stroke();
  g.fillStyle = STAR_HUES[hue];
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.8)'; // gloss, off centre so the middle stays the pure colour
  g.beginPath();
  g.ellipse(x - r * 0.38, y - r * 0.34, r * 0.24, r * 0.16, -0.7, 0, 7);
  g.fill();
}

// Pre-rendered pictures: drawn once, then only stamped each frame.
const SPR = 6; // pixels per world unit
const spriteCache = new Map();
function cached(key, half, paint) {
  let c = spriteCache.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = half * 2 * SPR;
    const k = c.getContext('2d');
    k.setTransform(SPR, 0, 0, SPR, half * SPR, half * SPR);
    paint(k);
    spriteCache.set(key, c);
  }
  return c;
}
const stamp = (g, c, x, y, half) => g.drawImage(c, x - half, y - half, half * 2, half * 2);
const markSprite = (hue) => cached('mark' + hue, 14, (k) => drawMark(k, hue, 0, 0, 8));
const goldSprite = () => cached('gold', 20, (k) => {
  k.lineJoin = 'round';
  starPath(k, 0, 0, 14.5, 7.2, 8, -Math.PI / 2);
  k.strokeStyle = '#fff3c4'; k.lineWidth = 6; k.stroke();
  k.strokeStyle = INK; k.lineWidth = 3.4; k.stroke();
  k.fillStyle = '#ffc52e'; k.fill();
  starPath(k, 0, 0, 8.5, 3.6, 8, -Math.PI / 2 + Math.PI / 8);
  k.fillStyle = '#ffe98a'; k.fill();
  starPath(k, 0, 0, 6, 1.5, 4, 0);
  k.fillStyle = '#ffffff'; k.fill();
});
// four long thin rays that turn slowly behind a spirit
const raySprite = (color) => cached('ray' + color, 24, (k) => {
  starPath(k, 0, 0, 23, 3.2, 4, 0);
  k.fillStyle = color; k.globalAlpha = 0.55; k.fill();
  starPath(k, 0, 0, 16, 2.6, 4, Math.PI / 4);
  k.fill();
  starPath(k, 0, 0, 18, 1.4, 4, 0);
  k.fillStyle = '#ffffff'; k.globalAlpha = 0.8; k.fill();
});

// A spirit: its shape is its body, inside a soft halo with turning rays, two orbiting motes and a twinkle.
export function drawSpirit(g, sprite, x, y, t, phase, gold, calm, color = '#ffd84a', hue = null) {
  const pulse = calm ? 1 : 0.9 + 0.1 * Math.sin(t * 4.2 + phase);
  if (!calm) y += Math.sin(t * 2.4 + phase) * 1.8; // bob
  const R = (gold ? 44 : 31) * pulse;
  const base = g.globalAlpha;
  g.globalCompositeOperation = 'lighter';
  g.drawImage(sprite, x - R, y - R, R * 2, R * 2);
  g.save();
  g.translate(x, y);
  g.rotate(calm ? phase : t * (gold ? 1.2 : 0.55) + phase);
  stamp(g, raySprite(color), 0, 0, (gold ? 35 : 25) * (calm ? 1 : 0.88 + 0.24 * Math.sin(t * 3.1 + phase * 5) ** 2));
  if (gold) { g.rotate(calm ? 0.8 : -t * 2.1); stamp(g, raySprite('#fff3c4'), 0, 0, 25); }
  g.restore();
  g.globalCompositeOperation = 'source-over';

  g.save();
  g.translate(x, y);
  if (gold) { g.rotate(calm ? 0 : t * 0.9); stamp(g, goldSprite(), 0, 0, 20 * pulse); }
  else if (hue !== null) { g.rotate(calm ? 0 : Math.sin(t * 1.7 + phase) * 0.22); stamp(g, markSprite(hue), 0, 0, 14); }
  g.restore();

  if (!calm) {
    const motes = gold ? 4 : 2, d = gold ? 22 : 15.5;
    for (let i = 0; i < motes; i++) {
      const a = t * 2.6 + phase + (i / motes) * Math.PI * 2;
      for (let tail = 2; tail >= 0; tail--) { // each mote drags two fading dots
        const q = a - tail * 0.3;
        g.globalAlpha = base * (1 - tail * 0.33);
        g.fillStyle = tail ? color : '#ffffff';
        g.beginPath();
        g.arc(x + Math.cos(q) * d, y + Math.sin(q) * d * 0.55, (gold ? 2.2 : 1.8) - tail * 0.4, 0, 7);
        g.fill();
      }
    }
    const w = Math.sin(t * 3.1 + phase * 5);
    if (w > 0.55) {
      g.globalAlpha = base;
      g.fillStyle = '#ffffff';
      starPath(g, x + (gold ? 12 : 8), y - (gold ? 13 : 9), (w - 0.55) * (gold ? 18 : 14), (w - 0.55) * 2.6, 4, 0);
      g.fill();
    }
    g.globalAlpha = base;
  }
}

// Where the request's icons sit, in world units. Also used by the browser test.
export function requestLayout(box, n) {
  const left = box.x0 + 40, right = box.x1, step = 30;
  const first = (left + right) / 2 - ((n - 1) * step) / 2;
  return { left, right, icons: Array.from({ length: n }, (_, i) => ({ x: first + i * step, y: (box.y0 + box.y1) / 2 })) };
}

// ---- the dragon, the same creature as on the cover ----
const TAIL = '#ff6ad5';
const HEAD_SCALE = 0.57; // head units to world units
const PIVOT = { x: -4, y: 12 }; // jaw hinge, in head units

function dragonColours(skin) {
  if (skin.glow === '#35c8ff') return { head: '#7fe4ff', jaw: '#4fd8ff', mid: '#8f8cff', tail: TAIL };
  const tail = skin.glow === '#ff4fc3' ? '#8f8cff' : TAIL;
  return { head: mix(skin.glow, '#ffffff', 0.42), jaw: skin.glow, mid: mix(skin.glow, tail, 0.5), tail };
}

function shape(k, fill, path, lw = 4.5) {
  k.beginPath();
  path();
  k.closePath();
  k.fillStyle = fill;
  k.fill();
  k.strokeStyle = INK;
  k.lineWidth = lw;
  k.stroke();
}
const disc = (k, x, y, r, fill) => { k.fillStyle = fill; k.beginPath(); k.arc(x, y, r, 0, 7); k.fill(); };

// The head in profile, facing +x, split into layers so that the jaw can move between them.
function paintHead(col) {
  const layer = (paint) => {
    const c = document.createElement('canvas');
    c.width = 540; c.height = 420;
    const k = c.getContext('2d');
    k.setTransform(3, 0, 0, 3, 210, 222); // 3 px per head unit, origin at (210, 222)
    k.lineJoin = k.lineCap = 'round';
    paint(k);
    return c;
  };
  const horn = (k, dx, dy, fill) => shape(k, fill, () => { k.moveTo(8 + dx, -24 + dy); k.quadraticCurveTo(-18 + dx, -50 + dy, -58 + dx, -60 + dy); k.quadraticCurveTo(-30 + dx, -44 + dy, -24 + dx, -37 + dy);
    k.lineTo(-40 + dx, -34 + dy); k.quadraticCurveTo(-12 + dx, -22 + dy, -4 + dx, -12 + dy); });
  const back = layer((k) => { // mane and far horn
    for (const [dy, len, fill] of [[-22, 50, col.tail], [-3, 62, '#ffe36b'], [17, 48, col.tail]])
      shape(k, fill, () => { k.moveTo(2, dy - 12); k.quadraticCurveTo(-len * 0.55, dy - 9, -len, dy - 3); k.quadraticCurveTo(-len * 0.5, dy + 3, 0, dy + 13); });
    horn(k, 18, -5, '#c9b56a');
  });
  const jaw = layer((k) => {
    shape(k, col.jaw, () => { k.moveTo(-8, 8); k.quadraticCurveTo(18, 19, 66, 14); k.quadraticCurveTo(70, 27, 48, 31); k.quadraticCurveTo(8, 37, -15, 22); });
    for (const x of [46, 58]) shape(k, '#ffffff', () => { k.moveTo(x - 4, 16); k.lineTo(x + 1, 7); k.lineTo(x + 5, 16); }, 2);
  });
  const front = layer((k) => {
    shape(k, col.head, () => { k.moveTo(-18, -10); k.quadraticCurveTo(-6, -38, 24, -33); k.quadraticCurveTo(42, -29, 48, -17); k.quadraticCurveTo(58, -13, 66, -20);
      k.quadraticCurveTo(84, -21, 88, -4); k.quadraticCurveTo(90, 10, 76, 11); k.quadraticCurveTo(44, 9, 16, 9); k.quadraticCurveTo(-4, 15, -18, 14); });
    for (const x of [68, 50]) shape(k, '#ffffff', () => { k.moveTo(x - 4, 10); k.lineTo(x + 6, 10); k.lineTo(x + 1, 20); }, 2);
    k.fillStyle = INK; k.beginPath(); k.ellipse(75, -8, 4.6, 3.4, -0.5, 0, 7); k.fill();
    disc(k, 22, -13, 17, INK); disc(k, 22, -13, 14, '#ffffff'); disc(k, 26, -12, 9.4, '#ffa51f'); disc(k, 27.5, -12, 5.6, INK); disc(k, 22.5, -17, 3.8, '#ffffff'); disc(k, 30, -8, 1.8, '#ffffff');
    k.strokeStyle = INK; k.lineWidth = 6; k.beginPath(); k.moveTo(2, -26); k.quadraticCurveTo(20, -40, 42, -28); k.stroke();
    k.strokeStyle = 'rgba(16,24,58,0.45)'; k.lineWidth = 2.6;
    for (const [x, y] of [[-8, -4], [-2, 5]]) { k.beginPath(); k.arc(x, y, 5.5, -1.2, 1.2); k.stroke(); }
    horn(k, -3, -2, '#ffe9a8');
    shape(k, col.tail, () => { k.moveTo(2, -4); k.quadraticCurveTo(-14, -18, -38, -13); k.quadraticCurveTo(-20, -8, -31, 1); k.quadraticCurveTo(-12, 1, 0, 8); });
  });
  return { back, jaw, front };
}
const headCache = new Map();

// `open` 0..1 is how far the mouth is open.
function drawHead(g, col, open, sway) {
  let h = headCache.get(col.head);
  if (!h) headCache.set(col.head, (h = paintHead(col)));
  const put = (c) => g.drawImage(c, -70, -74, 180, 140);
  g.save();
  g.scale(HEAD_SCALE, HEAD_SCALE);
  g.translate(-24, 4); // the flying point sits in the middle of the head
  put(h.back);
  const a = 0.05 + open * 0.5;
  const turn = (x, y) => [PIVOT.x + (x - PIVOT.x) * Math.cos(a) - (y - PIVOT.y) * Math.sin(a), PIVOT.y + (x - PIVOT.x) * Math.sin(a) + (y - PIVOT.y) * Math.cos(a)];
  g.fillStyle = '#5a1446';
  g.beginPath();
  g.moveTo(PIVOT.x, PIVOT.y);
  g.lineTo(74, 6);
  g.lineTo(...turn(62, 18));
  g.fill();
  g.save();
  g.translate(PIVOT.x, PIVOT.y);
  g.rotate(a);
  g.translate(-PIVOT.x, -PIVOT.y);
  put(h.jaw);
  g.restore();
  put(h.front);
  g.strokeStyle = '#ffffff'; // long whiskers
  g.lineWidth = 3.4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(80, 2);
  g.bezierCurveTo(106, 16 + sway, 84, 46 + sway, 54, 52 + sway * 2);
  g.moveTo(74, -18);
  g.bezierCurveTo(94, -42 - sway, 66, -60 - sway, 38, -52 - sway * 2);
  g.stroke();
  g.restore();
}

// The body along `segs` (x, y, u 0 head..1 tail, freshness), which starts at the head.
const BANDS = 8;
const bodyRadius = (u) => 3.2 + 9.2 * Math.pow(1 - u, 0.8);
function drawBody(g, segs, col, side, time, calm) {
  const count = segs.length / 4;
  if (count < 2) return;
  const at = (i) => { // position, forward and back-of-the-dragon directions of segment i
    const x = segs[i * 4], y = segs[i * 4 + 1];
    const a = Math.max(0, i - 1) * 4, b = Math.min(count - 1, i + 1) * 4;
    let fx = segs[a] - segs[b], fy = segs[a + 1] - segs[b + 1];
    const l = Math.hypot(fx, fy) || 1;
    fx /= l; fy /= l;
    return { x, y, fx, fy, nx: fy * side, ny: -fx * side, u: segs[i * 4 + 2], a: segs[i * 4 + 3], r: bodyRadius(segs[i * 4 + 2]) };
  };
  g.lineJoin = g.lineCap = 'round';

  // tail fin
  {
    const f = at(count - 1), z = 18;
    const px = (along, across) => [f.x + f.fx * along + f.nx * across, f.y + f.fy * along + f.ny * across];
    g.globalAlpha = Math.max(0.65, Math.min(1, f.a * 1.6));
    g.beginPath();
    g.moveTo(...px(5, 0));
    g.quadraticCurveTo(...px(0, z * 0.8), ...px(-z, z * 0.7));
    g.quadraticCurveTo(...px(-z * 0.35, 0), ...px(-z, -z * 0.7));
    g.quadraticCurveTo(...px(0, -z * 0.8), ...px(5, 0));
    g.fillStyle = col.tail;
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.fill();
    g.stroke();
  }

  // back spikes, behind the body
  g.globalAlpha = 1;
  g.beginPath();
  for (let i = 3; i < count - 2; i += 4) {
    const f = at(i);
    if (f.a < 0.4) break;
    const z = f.r * 0.8 + 1.8;
    g.moveTo(f.x + f.nx * f.r * 0.6 + f.fx * z * 0.7, f.y + f.ny * f.r * 0.6 + f.fy * z * 0.7);
    g.lineTo(f.x + f.nx * (f.r + z) - f.fx * z * 0.6, f.y + f.ny * (f.r + z) - f.fy * z * 0.6);
    g.lineTo(f.x + f.nx * f.r * 0.6 - f.fx * z * 0.7, f.y + f.ny * f.r * 0.6 - f.fy * z * 0.7);
    g.closePath();
  }
  g.strokeStyle = INK;
  g.lineWidth = 2.6;
  g.stroke();
  g.fillStyle = '#ffe36b';
  g.fill();

  // one path per colour band, so each band is a single fill however many discs it has
  const band = (b, grow) => {
    let alpha = 0, n = 0;
    g.beginPath();
    for (let i = count - 1; i >= 0; i--) {
      if (Math.min(BANDS - 1, (segs[i * 4 + 2] * BANDS) | 0) !== b) continue;
      const x = segs[i * 4], y = segs[i * 4 + 1], r = bodyRadius(segs[i * 4 + 2]) + grow;
      g.moveTo(x + r, y);
      g.arc(x, y, r, 0, 7);
      alpha += segs[i * 4 + 3]; n++;
    }
    return n ? Math.min(1, (alpha / n) * 1.7) : 0;
  };
  for (let b = BANDS - 1; b >= 0; b--) {
    const a = band(b, 1.7);
    if (!a) continue;
    g.globalAlpha = a;
    g.fillStyle = INK;
    g.fill();
  }
  for (let b = BANDS - 1; b >= 0; b--) {
    const a = band(b, 0);
    if (!a) continue;
    const u = (b + 0.5) / BANDS;
    g.globalAlpha = a;
    g.fillStyle = u < 0.5 ? mix(col.head, col.mid, u * 2) : mix(col.mid, col.tail, u * 2 - 1);
    g.fill();
  }

  // belly plates and scales
  g.globalAlpha = 0.9;
  g.strokeStyle = '#ffffff';
  g.lineWidth = 1.8;
  g.beginPath();
  for (let i = 2; i < count - 2; i += 2) {
    const f = at(i);
    if (f.a < 0.4) break;
    g.moveTo(f.x - f.nx * f.r * 0.3, f.y - f.ny * f.r * 0.3);
    g.lineTo(f.x - f.nx * f.r * 0.82, f.y - f.ny * f.r * 0.82);
  }
  g.stroke();
  g.strokeStyle = 'rgba(16,24,58,0.42)';
  g.lineWidth = 1.3;
  g.beginPath();
  for (let i = 3; i < count - 2; i += 2) {
    const f = at(i);
    if (f.a < 0.4) break;
    const a = Math.atan2(f.fy, f.fx), x = f.x + f.nx * f.r * 0.28, y = f.y + f.ny * f.r * 0.28, r = f.r * 0.38;
    g.moveTo(x + Math.cos(a - 1.2) * r, y + Math.sin(a - 1.2) * r);
    g.arc(x, y, r, a - 1.2, a + 1.2);
  }
  g.stroke();

  if (!calm) { // a shimmer of light running down the back
    g.fillStyle = '#ffffff';
    for (let i = 1; i < count; i++) {
      const wave = Math.sin(time * 8 - i * 0.42);
      if (wave < 0.93) continue;
      const f = at(i);
      g.globalAlpha = Math.min(1, f.a) * 0.8;
      g.beginPath();
      g.arc(f.x + f.nx * f.r * 0.45, f.y + f.ny * f.r * 0.45, f.r * 0.22, 0, 7);
      g.fill();
    }
  }
  g.globalAlpha = 1;
}

// A thorn becoming a gold star: a white flash, then the bramble itself turned gold, shrinking into the star.
function drawTurn(g, e, calm) {
  const t = 1 - e.life; // 0..1
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = Math.max(0, 1 - t * 3);
  g.drawImage(e.sprite, e.x - 70, e.y - 70, 140, 140);
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = Math.min(1, e.life * 2.2);
  g.lineJoin = 'round';
  starPath(g, e.x, e.y, 30 - 12 * t, 15 - 5 * t, 8, calm ? 0 : t * 4);
  g.fillStyle = '#ffc52e';
  g.fill();
  g.strokeStyle = '#fff8d8';
  g.lineWidth = 3;
  g.stroke();
  g.strokeStyle = '#ffe36b';
  g.lineWidth = 4 * e.life;
  g.beginPath();
  g.arc(e.x, e.y, 18 + (calm ? 14 : t * 62), 0, 7);
  g.stroke();
  g.globalAlpha = 1;
}

// The crescent moon that asks. `joy` 0..1 lights it up after a fulfilled request.
export function drawMoon(g, x, y, r, joy = 0) {
  g.save();
  g.translate(x, y);
  g.fillStyle = joy > 0 ? '#ffe36b' : '#fdf3c8';
  g.beginPath();
  g.arc(0, 0, r, Math.PI * 0.28, Math.PI * 1.72);
  g.bezierCurveTo(-r * 0.15, -r * 0.55, -r * 0.15, r * 0.55, Math.cos(Math.PI * 0.28) * r, Math.sin(Math.PI * 0.28) * r);
  g.fill();
  g.strokeStyle = '#10183a';
  g.fillStyle = '#10183a';
  g.lineWidth = r * 0.11;
  g.lineCap = 'round';
  g.beginPath();
  if (joy > 0) g.arc(-r * 0.52, -r * 0.16, r * 0.17, Math.PI, Math.PI * 2);
  else g.arc(-r * 0.52, -r * 0.2, r * 0.11, 0, Math.PI * 2);
  if (joy > 0) g.stroke(); else g.fill();
  g.beginPath();
  g.arc(-r * 0.42, r * 0.22, r * 0.22, 0.15 * Math.PI, 0.8 * Math.PI);
  g.stroke();
  g.restore();
}

// The enemy: a dark bramble with an angry face, so it reads as "keep away" without words.
export function drawThorn(g, x, y, r, spin, alpha = 1) {
  g.save();
  g.translate(x, y);
  g.globalAlpha = alpha;
  g.save();
  g.rotate(spin);
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, rr = i % 2 ? r * 0.62 : r * 1.35;
    g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  g.closePath();
  g.fillStyle = '#2a0716';
  g.fill();
  g.lineWidth = 2.5;
  g.lineJoin = 'round';
  g.strokeStyle = '#ff3b5c';
  g.stroke();
  g.restore();
  const e = r * 0.26;
  g.fillStyle = '#ffe9a8';
  g.strokeStyle = '#ff3b5c';
  g.lineWidth = Math.max(1.4, r * 0.11);
  g.lineCap = 'round';
  for (const side of [-1, 1]) {
    g.beginPath();
    g.arc(side * e * 1.25, e * 0.15, e * 0.62, 0, 7);
    g.fill();
    g.beginPath();
    g.moveTo(side * e * 2.1, -e * 1.25);
    g.lineTo(side * e * 0.45, -e * 0.45);
    g.stroke();
  }
  g.fillStyle = '#2a0716';
  for (const side of [-1, 1]) {
    g.beginPath();
    g.arc(side * e * 1.1, e * 0.25, e * 0.3, 0, 7);
    g.fill();
  }
  g.restore();
}

// Wordless "do not touch": a red crossed circle above a thorn.
function drawAvoidSign(g, x, y, size, alpha) {
  g.save();
  g.globalAlpha = alpha;
  g.lineWidth = size * 0.2;
  g.lineCap = 'round';
  g.fillStyle = '#ffffff';
  g.strokeStyle = '#ff2f55';
  g.beginPath();
  g.arc(x, y, size, 0, 7);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(x - size * 0.68, y - size * 0.68);
  g.lineTo(x + size * 0.68, y + size * 0.68);
  g.stroke();
  // a small spark inside the sign: "the light must not go here"
  g.fillStyle = '#10183a';
  starPath(g, x, y, size * 0.52, size * 0.14, 4, 0);
  g.fill();
  g.beginPath();
  g.moveTo(x - size * 0.68, y - size * 0.68);
  g.lineTo(x + size * 0.68, y + size * 0.68);
  g.stroke();
  g.restore();
}

export function drawBackground(g, w, h, seed = 7) {
  const rng = makeRng(seed);
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0a0b24');
  sky.addColorStop(0.6, '#10183a');
  sky.addColorStop(1, '#0d2a33');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < (w * h) / 6000; i++) {
    g.fillStyle = `rgba(200,215,255,${0.12 + rng() * 0.35})`;
    g.fillRect(rng() * w, rng() * h * 0.8, 1.3, 1.3);
  }
  const hill = (base, amp, color, k) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w + 20; x += 20) g.lineTo(x, base + Math.sin(x * k + amp) * amp);
    g.lineTo(w, h);
    g.fill();
  };
  hill(h - 70, 18, '#0b2029', 0.012);
  hill(h - 34, 10, '#07161d', 0.023);
  g.strokeStyle = '#0f3138';
  g.lineWidth = 1.6;
  for (let x = 0; x < w; x += 7) {
    g.beginPath();
    g.moveTo(x, h);
    g.quadraticCurveTo(x + rng() * 6 - 3, h - 14, x + rng() * 14 - 7, h - 10 - rng() * 26);
    g.stroke();
  }
}

export function createRenderer(canvas) {
  const g = canvas.getContext('2d', { alpha: false });
  const bg = document.createElement('canvas');
  const fly = glowSprite('#ffd84a'), goldFly = glowSprite('#ff9d2e'), white = glowSprite('#ffffff'), red = glowSprite('#ff2f55');
  const hueSprites = STAR_HUES.map((c) => glowSprite(c));
  let bite = 0, flip = false; // mouth opening 1..0, and whether the profile is mirrored to stay upright
  const turns = [];
  let headAngle = -Math.PI / 2, thornHint = 0, sawThorn = false;
  const segs = [];
  const trailGlow = new Map();
  const sparkSprite = (color) => trailGlow.get(color) || trailGlow.set(color, glowSprite(color)).get(color);
  let view = { scale: 1, dpr: 1 };
  const parts = [], texts = [], flashes = [];
  let shake = 0;
  let moonGlow = null, wished = null, askAge = 1; // the moon's celebration and the pop of a new request

  function drawSky(s, dt, calm) {
    if (s.grace) return;
    const b = moonBox(s), cy = (b.y0 + b.y1) / 2, mx = b.x0 + 18;
    let joy = 0;
    if (wished) {
      wished.t += dt;
      if (wished.t > 1.8) wished = null; else joy = Math.min(1, (1.8 - wished.t) * 2);
    }
    askAge += dt;
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.3 + 0.5 * joy;
    const halo = 30 + 34 * joy;
    g.drawImage(moonGlow || (moonGlow = glowSprite('#ffe9a0')), mx - halo, cy - halo, halo * 2, halo * 2);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    if (joy && !calm) { // turning rays
      g.strokeStyle = `rgba(255,227,107,${joy})`;
      g.lineWidth = 3;
      g.lineCap = 'round';
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + wished.t * 2, r0 = 20 + wished.t * 14, r1 = r0 + 11;
        g.beginPath();
        g.moveTo(mx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        g.lineTo(mx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        g.stroke();
      }
    }
    drawMoon(g, mx, cy, 17 * (1 + (calm ? 0 : 0.22 * joy)), joy);
    const want = wished ? wished.want : s.request && s.request.want;
    if (!want) return;
    const lay = requestLayout(b, want.length);
    const pop = !wished && !calm && askAge < 0.45 ? 1 + 0.25 * Math.sin((askAge / 0.45) * Math.PI) : 1;
    g.fillStyle = wished ? 'rgba(255,214,74,0.35)' : 'rgba(10,14,44,0.88)';
    g.strokeStyle = wished ? '#ffe36b' : '#fdf3c8';
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(lay.left, b.y0 + 2, lay.right - lay.left, b.y1 - b.y0 - 4, 16);
    g.fill();
    g.stroke();
    g.beginPath(); // the bubble's tail, toward the moon
    g.moveTo(lay.left, cy - 5);
    g.lineTo(lay.left - 9, cy);
    g.lineTo(lay.left, cy + 5);
    g.stroke();
    lay.icons.forEach((p, i) => {
      let { x, y } = p, size = 9 * pop;
      if (wished) { // the caught stars fly up into the bubble
        const q = calm ? 1 : Math.min(1, wished.t / 0.55), e = q * q * (3 - 2 * q), f = wished.from[i] || p;
        x = f.x + (p.x - f.x) * e;
        y = f.y + (p.y - f.y) * e - Math.sin(e * Math.PI) * 26;
        size = 9 * (1 + (calm ? 0 : Math.max(0, Math.sin((wished.t - 0.55) * 9)) * 0.3));
      }
      drawMark(g, want[i], x, y, size);
    });
    if (wished && wished.t > 0.55) { // a tick: done
      const x = lay.right + 6, y = b.y1 - 4;
      g.lineCap = 'round';
      for (const [color, width] of [['#10183a', 9], ['#7dff8a', 5]]) {
        g.strokeStyle = color;
        g.lineWidth = width;
        g.beginPath();
        g.moveTo(x - 9, y - 4);
        g.lineTo(x - 3, y + 2);
        g.lineTo(x + 9, y - 12);
        g.stroke();
      }
    }
  }

  function resize(cssW, cssH, scale, dpr) {
    view = { scale, dpr };
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    bg.width = canvas.width;
    bg.height = canvas.height;
    const b = bg.getContext('2d');
    b.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    drawBackground(b, cssW / scale, cssH / scale);
  }

  function burst(x, y, color, n, speed, calm) {
    const fixed = color === 'gold' ? goldFly : color === 'red' ? red : color === 'white' ? white : null;
    for (let i = 0; i < (calm ? Math.ceil(n / 4) : n) && parts.length < 260; i++) {
      const a = Math.random() * 6.28, v = speed * (0.3 + Math.random());
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, decay: 1.3 + Math.random(), size: 4 + Math.random() * 7, sprite: fixed || hueSprites[(Math.random() * hueSprites.length) | 0] });
    }
  }

  return {
    resize,
    burst,
    text(x, y, str, size, color, life = 1) { texts.push({ x, y, str, size, color, life }); },
    flash(poly, color) { flashes.push({ poly, color, life: 1 }); bite = 1; }, // every closed loop opens the mouth
    turned(x, y) { turns.push({ x, y, life: 1, sprite: white }); },
    shake(v, calm) { if (!calm) shake = Math.min(14, shake + v); },
    clear() { parts.length = texts.length = flashes.length = turns.length = 0; bite = 0; shake = 0; thornHint = 0; sawThorn = false; wished = null; askAge = 1; },
    ask() { askAge = 0; },
    wish(want, flies) {
      const stars = [...flies].sort((a, b) => a.hue - b.hue);
      wished = { t: 0, want: [...want], from: stars.map((f) => ({ x: f.x, y: f.y })) };
    },

    draw(s, { skin, time, dt, calm, tutorial }) {
      const k = view.dpr * view.scale;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(bg, 0, 0);
      shake *= Math.exp(-dt * 9);
      const ox = shake > 0.3 ? (Math.random() - 0.5) * shake : 0, oy = shake > 0.3 ? (Math.random() - 0.5) * shake : 0;
      g.setTransform(k, 0, 0, k, ox * k, oy * k);

      for (let i = flashes.length - 1; i >= 0; i--) {
        const f = flashes[i];
        f.life -= dt * 2.6;
        if (f.life <= 0) { flashes.splice(i, 1); continue; }
        g.beginPath();
        for (const p of f.poly) g.lineTo(p.x, p.y);
        g.closePath();
        g.globalAlpha = f.life * 0.35;
        g.fillStyle = f.color;
        g.fill();
        g.globalAlpha = f.life;
        g.strokeStyle = f.color;
        g.lineWidth = 3;
        g.stroke();
        g.globalAlpha = 1;
      }

      drawSky(s, dt, calm);

      // where the dragon's head points (the profile is mirrored so it never flies upside down)
      const tr = s.trail, n = tr.length;
      let bx = s.head.x, by = s.head.y;
      for (let i = n - 1; i >= 0; i--) { bx = tr[i].x; by = tr[i].y; if (Math.hypot(s.head.x - bx, s.head.y - by) > 9) break; }
      if (Math.hypot(s.head.x - bx, s.head.y - by) > 3) headAngle = Math.atan2(s.head.y - by, s.head.x - bx);
      if (Math.cos(headAngle) < -0.2) flip = true; else if (Math.cos(headAngle) > 0.2) flip = false;
      const col = dragonColours(skin);

      // the light dragon's body, sampled from the head backwards
      if (!s.over) {
        const STEP = 5, MIN_LEN = 105;
        let total = 0, px = s.head.x, py = s.head.y;
        for (let i = n - 1; i >= 0; i--) { total += Math.hypot(tr[i].x - px, tr[i].y - py); px = tr[i].x; py = tr[i].y; }
        const length = Math.max(MIN_LEN, total);
        segs.length = 0;
        let acc = 0, next = 4;
        px = s.head.x; py = s.head.y;
        for (let i = n - 1; i >= 0 && segs.length < 1040; i--) {
          const q = tr[i], d = Math.hypot(q.x - px, q.y - py);
          while (d > 0 && acc + d >= next && segs.length < 1040) {
            const t = (next - acc) / d;
            segs.push(px + (q.x - px) * t, py + (q.y - py) * t, next / length, Math.max(0.2, 1 - q.age / TRAIL_LIFE));
            next += STEP;
          }
          acc += d; px = q.x; py = q.y;
        }
        // right after a loop the trail is empty: a short curling tail keeps it a dragon (looks only, no rule uses it)
        if (total < MIN_LEN) {
          const m = segs.length;
          let x = m ? segs[m - 4] : s.head.x, y = m ? segs[m - 3] : s.head.y, a = headAngle + Math.PI;
          for (; next <= MIN_LEN; next += STEP) {
            a += (flip ? -1 : 1) * 0.055 + (calm ? 0 : Math.sin(time * 5 - next * 0.09) * 0.12);
            x += Math.cos(a) * STEP; y += Math.sin(a) * STEP;
            segs.push(x, y, next / length, 1);
          }
        }
        const glowS = sparkSprite(skin.glow), tintS = sparkSprite(col.tail);
        g.globalCompositeOperation = 'lighter';
        for (let j = segs.length - 4; j >= 0; j -= 8) { // glow, every other segment, tail first
          const u = segs[j + 2], r = bodyRadius(u) * 2.5;
          g.globalAlpha = segs[j + 3] * 0.3;
          g.drawImage(u > 0.55 ? tintS : glowS, segs[j] - r, segs[j + 1] - r, r * 2, r * 2);
        }
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 1;
        drawBody(g, segs, col, flip ? -1 : 1, time, calm);
      }

      for (const f of s.flies) {
        const appear = Math.min(1, f.age * 3 + (s.grace ? 1 : 0.05));
        g.globalAlpha = f.gold && f.life < 2.5 && Math.sin(time * 14) < 0 ? 0.45 : appear;
        drawSpirit(g, f.gold ? goldFly : hueSprites[f.hue], f.x, f.y, time, f.phase, f.gold, calm, f.gold ? '#ffb347' : STAR_HUES[f.hue], f.hue);
        g.globalAlpha = 1;
      }
      for (const t of s.thorns) {
        if (t.warm > 0) {
          g.strokeStyle = 'rgba(255,59,92,0.8)';
          g.lineWidth = 2;
          g.beginPath();
          g.arc(t.x, t.y, t.r + t.warm * 22, 0, 7);
          g.stroke();
          drawThorn(g, t.x, t.y, t.r, t.spin, 0.35);
        } else {
          g.globalAlpha = 0.35;
          g.drawImage(red, t.x - t.r * 2.2, t.y - t.r * 2.2, t.r * 4.4, t.r * 4.4);
          g.globalAlpha = 1;
          drawThorn(g, t.x, t.y, t.r, t.spin);
        }
      }

      // first thorns of a run carry a "do not touch" sign for a few seconds
      if (s.thorns.length && !sawThorn) { sawThorn = true; thornHint = 9; }
      if (thornHint > 0) {
        thornHint -= dt;
        const al = Math.min(1, thornHint) * (calm ? 1 : 0.82 + 0.18 * Math.sin(time * 7));
        for (const t of s.thorns) drawAvoidSign(g, t.x, t.y - t.r * 1.5 - 20, 14, al);
      }

      for (let i = turns.length - 1; i >= 0; i--) {
        const e = turns[i];
        e.life -= dt * 1.25;
        if (e.life <= 0) { turns.splice(i, 1); continue; }
        drawTurn(g, e, calm);
      }

      // the dragon's head
      bite = Math.max(0, bite - dt * 2.2);
      if (!s.over) {
        const blink = s.invuln > 0 && Math.sin(time * 26) < -0.2;
        g.globalAlpha = blink ? 0.3 : 1;
        g.globalCompositeOperation = 'lighter';
        g.drawImage(sparkSprite(skin.glow), s.head.x - 52, s.head.y - 52, 104, 104);
        g.globalCompositeOperation = 'source-over';
        g.save();
        g.translate(s.head.x, s.head.y);
        g.rotate(headAngle);
        if (flip) g.scale(1, -1);
        drawHead(g, col, Math.sin(Math.min(1, bite) * Math.PI * 0.5), calm ? 0 : Math.sin(time * 7) * 4);
        g.restore();
        g.globalAlpha = 1;
      }

      g.globalCompositeOperation = 'lighter';
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life -= p.decay * dt;
        if (p.life <= 0) { parts.splice(i, 1); continue; }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= Math.exp(-dt * 3);
        p.vy *= Math.exp(-dt * 3);
        g.globalAlpha = p.life;
        g.drawImage(p.sprite, p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
      }
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';

      if (tutorial) drawDemo(g, s, time);

      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (let i = texts.length - 1; i >= 0; i--) {
        const t = texts[i];
        t.life -= dt * 1.1;
        if (t.life <= 0) { texts.splice(i, 1); continue; }
        const pop = calm ? 1 : 1 + Math.max(0, Math.min(1, t.life) - 0.8) * 2;
        g.globalAlpha = Math.min(1, t.life * 2);
        g.font = `800 ${t.size * pop}px system-ui, sans-serif`;
        g.fillStyle = t.color;
        const half = g.measureText(t.str).width / 2 + 6;
        g.fillText(t.str, Math.max(half, Math.min(s.w - half, t.x)), Math.max(HUD_TOP + 14, t.y - Math.max(0, 1 - t.life) * 34));
      }
      g.globalAlpha = 1;
    },
  };

  // Wordless instruction: a hand traces a dashed loop around the first three stars.
  function drawDemo(g, s, time) {
    const cx = s.w / 2, cy = s.h * 0.46 + 6, R = 90; // passes through the spark's start
    const p = (time % 2.4) / 2.4;
    const a0 = Math.PI / 2, a = a0 + Math.min(1, p * 1.25) * Math.PI * 2.08;
    g.setLineDash([5, 9]);
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    g.strokeStyle = 'rgba(190,246,255,0.95)';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(cx, cy, R, a0, a);
    g.stroke();
    // direction arrow ahead of the drawn part
    const ax = cx + Math.cos(a) * R, ay = cy + Math.sin(a) * R;
    g.save();
    g.translate(ax, ay);
    // hand: index finger tip at the origin
    g.fillStyle = '#ffffff';
    g.strokeStyle = '#10183a';
    g.lineWidth = 2;
    const part = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.stroke(); g.fill(); };
    part(-5, -2, 11, 30, 5.5);
    part(5, 14, 10, 18, 5);
    part(14, 17, 9, 17, 4.5);
    part(-13, 24, 12, 14, 6);
    part(-6, 24, 29, 22, 9);
    g.restore();
  }
}
