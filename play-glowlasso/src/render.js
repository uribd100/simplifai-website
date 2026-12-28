// Canvas drawing. Everything is drawn in code; glows are pre-rendered sprites (no shadowBlur per frame).
import { HUD_TOP, TRAIL_LIFE, makeRng } from './logic.js';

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

export const STAR_HUES = ['#5cf2ff', '#ff6ad5', '#b4ff5a', '#ffd84a', '#a98bff'];
export const hueOf = (phase) => Math.floor(Math.abs(phase) * 7.3) % STAR_HUES.length;

const hex = (c, i) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
const mixCache = new Map();
function mix(a, b, t) {
  const q = Math.round(t * 12), key = a + b + q;
  let v = mixCache.get(key);
  if (!v) { v = `rgb(${[0, 1, 2].map((i) => Math.round(hex(a, i) + (hex(b, i) - hex(a, i)) * (q / 12))).join(',')})`; mixCache.set(key, v); }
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

// A star spirit: a jewel-coloured sparkle with a turning halo and two orbiting motes. (Kept under its old export name.)
export function drawFirefly(g, sprite, x, y, t, phase, gold, calm, color = '#ffd84a') {
  const pulse = calm ? 1 : 0.86 + 0.14 * Math.sin(t * 4.2 + phase);
  const R = (gold ? 36 : 25) * pulse;
  g.globalCompositeOperation = 'lighter';
  g.drawImage(sprite, x - R, y - R, R * 2, R * 2);
  const rot = calm ? phase : t * (gold ? 1.4 : 0.7) + phase;
  const out = (gold ? 17 : 11.5) * pulse;
  g.fillStyle = color;
  g.globalAlpha *= 0.75;
  starPath(g, x, y, out * 0.72, out * 0.22, gold ? 8 : 4, rot + Math.PI / (gold ? 8 : 4));
  g.fill();
  g.globalAlpha /= 0.75;
  g.fillStyle = '#ffffff';
  starPath(g, x, y, out, out * 0.2, 4, rot);
  g.fill();
  if (!calm) {
    for (const side of [0, Math.PI]) {
      const a = t * 2.6 + phase + side, d = gold ? 19 : 13;
      g.beginPath();
      g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.55, gold ? 1.9 : 1.4, 0, 7);
      g.fill();
    }
  }
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = gold ? '#fff3c4' : '#ffffff';
  g.beginPath();
  g.arc(x, y, gold ? 4.4 : 3.1, 0, 7);
  g.fill();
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
  const tailTint = '#ff6ad5';
  let headAngle = -Math.PI / 2, thornHint = 0, sawThorn = false;
  const segs = [];
  const trailGlow = new Map();
  const sparkSprite = (color) => trailGlow.get(color) || trailGlow.set(color, glowSprite(color)).get(color);
  let view = { scale: 1, dpr: 1 };
  const parts = [], texts = [], flashes = [];
  let shake = 0;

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
    text(x, y, str, size, color) { texts.push({ x, y, str, size, color, life: 1 }); },
    flash(poly, color) { flashes.push({ poly, color, life: 1 }); },
    shake(v, calm) { if (!calm) shake = Math.min(14, shake + v); },
    clear() { parts.length = texts.length = flashes.length = 0; shake = 0; thornHint = 0; sawThorn = false; },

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

      // the light dragon's body: overlapping lantern segments, large and white at the head, thinning to a rose tail
      const tr = s.trail, n = tr.length;
      if (n > 1) {
        let total = Math.hypot(s.head.x - tr[n - 1].x, s.head.y - tr[n - 1].y);
        for (let i = n - 1; i > 0; i--) total += Math.hypot(tr[i].x - tr[i - 1].x, tr[i].y - tr[i - 1].y);
        const STEP = 5;
        segs.length = 0;
        let acc = 0, next = 4, px = s.head.x, py = s.head.y;
        for (let i = n - 1; i >= 0 && segs.length < 260; i--) {
          const q = tr[i], d = Math.hypot(q.x - px, q.y - py);
          while (d > 0 && acc + d >= next && segs.length < 260) {
            const t = (next - acc) / d;
            segs.push(px + (q.x - px) * t, py + (q.y - py) * t, next / Math.max(1, total), Math.max(0.2, 1 - q.age / TRAIL_LIFE));
            next += STEP;
          }
          acc += d; px = q.x; py = q.y;
        }
        const glowS = sparkSprite(skin.glow), tintS = sparkSprite(tailTint);
        g.globalCompositeOperation = 'lighter';
        for (let j = segs.length - 4; j >= 0; j -= 8) { // glow, every other segment, tail first
          const u = segs[j + 2], r = (3.5 + 9.5 * (1 - u)) * 2.1;
          g.globalAlpha = segs[j + 3] * 0.3;
          g.drawImage(u > 0.55 ? tintS : glowS, segs[j] - r, segs[j + 1] - r, r * 2, r * 2);
        }
        g.globalCompositeOperation = 'source-over';
        for (let j = segs.length - 4, k = segs.length / 4 - 1; j >= 0; j -= 4, k--) { // solid body, tail first so the head overlaps
          const u = segs[j + 2], r = 1.4 + 6.4 * (1 - u) * (1 - u * 0.35);
          const wave = calm ? 0 : Math.max(0, Math.sin(time * 8 - k * 0.42));
          g.globalAlpha = Math.min(1, segs[j + 3] * (0.55 + 0.45 * (1 - u)) + wave * 0.25);
          g.fillStyle = k % 5 === 2 ? '#ffffff' : mix(skin.core, tailTint, Math.min(1, u * 1.25));
          g.beginPath();
          g.arc(segs[j], segs[j + 1], r * (k % 5 === 2 ? 0.62 + wave * 0.3 : 1), 0, 7);
          g.fill();
        }
        g.globalAlpha = 1;
      }

      for (const f of s.flies) {
        const appear = Math.min(1, f.age * 3 + (s.grace ? 1 : 0.05));
        g.globalAlpha = f.gold && f.life < 2.5 && Math.sin(time * 14) < 0 ? 0.45 : appear;
        const hue = hueOf(f.phase);
        drawFirefly(g, f.gold ? goldFly : hueSprites[hue], f.x, f.y, time, f.phase, f.gold, calm, f.gold ? '#ffb347' : STAR_HUES[hue]);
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

      // the dragon's head
      if (!s.over) {
        const blink = s.invuln > 0 && Math.sin(time * 26) < -0.2;
        let bx = s.head.x, by = s.head.y;
        for (let i = n - 1; i >= 0; i--) { bx = tr[i].x; by = tr[i].y; if (Math.hypot(s.head.x - bx, s.head.y - by) > 9) break; }
        if (Math.hypot(s.head.x - bx, s.head.y - by) > 3) headAngle = Math.atan2(s.head.y - by, s.head.x - bx);
        g.globalAlpha = blink ? 0.3 : 1;
        g.globalCompositeOperation = 'lighter';
        g.drawImage(sparkSprite(skin.glow), s.head.x - 38, s.head.y - 38, 76, 76);
        g.globalCompositeOperation = 'source-over';
        g.save();
        g.translate(s.head.x, s.head.y);
        g.rotate(headAngle);
        g.scale(1.45, 1.45);
        g.lineCap = 'round';
        const sway = calm ? 0 : Math.sin(time * 7) * 3;
        g.strokeStyle = skin.glow;
        g.lineWidth = 1.6;
        for (const side of [-1, 1]) { // whiskers flowing back
          g.beginPath();
          g.moveTo(7, side * 3);
          g.quadraticCurveTo(-4, side * (13 + sway * side), -19, side * (9 - sway));
          g.stroke();
        }
        g.strokeStyle = '#ffffff';
        g.lineWidth = 2.4;
        for (const side of [-1, 1]) { // horns
          g.beginPath();
          g.moveTo(-3, side * 5.5);
          g.quadraticCurveTo(-9, side * 9, -14, side * 6.5);
          g.stroke();
        }
        g.fillStyle = '#ffffff';
        g.beginPath(); // head: a rounded arrow of light
        g.moveTo(12.5, 0);
        g.quadraticCurveTo(3, -9.5, -8.5, -6.5);
        g.quadraticCurveTo(-5, 0, -8.5, 6.5);
        g.quadraticCurveTo(3, 9.5, 12.5, 0);
        g.fill();
        g.fillStyle = skin.core;
        g.globalAlpha *= 0.55;
        g.beginPath();
        g.ellipse(-2, 0, 5.5, 4.2, 0, 0, 7);
        g.fill();
        g.globalAlpha = blink ? 0.3 : 1;
        g.fillStyle = '#10183a';
        for (const side of [-1, 1]) {
          g.beginPath();
          g.arc(3.6, side * 3.4, 1.7, 0, 7);
          g.fill();
        }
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
        const pop = calm ? 1 : 1 + Math.max(0, t.life - 0.8) * 2;
        g.globalAlpha = Math.min(1, t.life * 2);
        g.font = `800 ${t.size * pop}px system-ui, sans-serif`;
        g.fillStyle = t.color;
        const half = g.measureText(t.str).width / 2 + 6;
        g.fillText(t.str, Math.max(half, Math.min(s.w - half, t.x)), Math.max(HUD_TOP + 14, t.y - (1 - t.life) * 34));
      }
      g.globalAlpha = 1;
    },
  };

  // Wordless instruction: a hand traces a dashed loop around the first three fireflies.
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
