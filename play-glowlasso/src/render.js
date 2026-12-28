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

export function drawFirefly(g, sprite, x, y, t, phase, gold, calm) {
  const pulse = calm ? 1 : 0.88 + 0.12 * Math.sin(t * 5 + phase);
  const R = (gold ? 30 : 21) * pulse;
  g.globalCompositeOperation = 'lighter';
  g.drawImage(sprite, x - R, y - R, R * 2, R * 2);
  g.globalCompositeOperation = 'source-over';
  const flap = calm ? 0.5 : Math.abs(Math.sin(t * 22 + phase));
  g.fillStyle = 'rgba(220,235,255,0.55)';
  for (const side of [-1, 1]) {
    g.beginPath();
    g.ellipse(x + side * 5, y - 4, 5.5, 1.6 + flap * 2, side * -0.6, 0, 7);
    g.fill();
  }
  g.fillStyle = gold ? '#fffbe6' : '#fff6b0';
  g.beginPath();
  g.arc(x, y + 1, gold ? 5.5 : 4.2, 0, 7);
  g.fill();
}

export function drawThorn(g, x, y, r, spin, alpha = 1) {
  g.save();
  g.translate(x, y);
  g.rotate(spin);
  g.globalAlpha = alpha;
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
  g.fillStyle = '#ff6a7e';
  g.beginPath();
  g.arc(0, 0, r * 0.22, 0, 7);
  g.fill();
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
    const sprite = color === 'gold' ? goldFly : color === 'red' ? red : color === 'white' ? white : fly;
    for (let i = 0; i < (calm ? Math.ceil(n / 4) : n) && parts.length < 260; i++) {
      const a = Math.random() * 6.28, v = speed * (0.3 + Math.random());
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, decay: 1.3 + Math.random(), size: 4 + Math.random() * 7, sprite });
    }
  }

  return {
    resize,
    burst,
    text(x, y, str, size, color) { texts.push({ x, y, str, size, color, life: 1 }); },
    flash(poly, color) { flashes.push({ poly, color, life: 1 }); },
    shake(v, calm) { if (!calm) shake = Math.min(14, shake + v); },
    clear() { parts.length = texts.length = flashes.length = 0; shake = 0; },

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

      // trail
      const tr = s.trail;
      g.lineCap = 'round';
      g.globalCompositeOperation = 'lighter';
      const chunks = 8;
      for (let c = 0; c < chunks && tr.length > 1; c++) {
        const a = Math.floor((c * (tr.length - 1)) / chunks), b = Math.floor(((c + 1) * (tr.length - 1)) / chunks);
        if (b <= a) continue;
        const fade = Math.max(0.12, (1 - tr[b].age / TRAIL_LIFE) * ((c + 1) / chunks));
        g.beginPath();
        g.moveTo(tr[a].x, tr[a].y);
        for (let i = a + 1; i <= b; i++) g.lineTo(tr[i].x, tr[i].y);
        if (c === chunks - 1) g.lineTo(s.head.x, s.head.y);
        g.lineCap = 'butt'; // round caps would show as beads where the chunks overlap
        g.strokeStyle = skin.glow;
        g.globalAlpha = fade * 0.4;
        g.lineWidth = 11;
        g.stroke();
        g.lineCap = 'round';
        g.strokeStyle = skin.core;
        g.globalAlpha = Math.min(1, fade + 0.15);
        g.lineWidth = 3.2;
        g.stroke();
      }
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';

      for (const f of s.flies) {
        const appear = Math.min(1, f.age * 3 + (s.grace ? 1 : 0.05));
        g.globalAlpha = f.gold && f.life < 2.5 && Math.sin(time * 14) < 0 ? 0.45 : appear;
        drawFirefly(g, f.gold ? goldFly : fly, f.x, f.y, time, f.phase, f.gold, calm);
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

      // the spark
      if (!s.over) {
        const blink = s.invuln > 0 && Math.sin(time * 26) < -0.2;
        g.globalAlpha = blink ? 0.3 : 1;
        g.globalCompositeOperation = 'lighter';
        g.drawImage(sparkSprite(skin.glow), s.head.x - 22, s.head.y - 22, 44, 44);
        g.drawImage(white, s.head.x - 9, s.head.y - 9, 18, 18);
        g.globalCompositeOperation = 'source-over';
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
