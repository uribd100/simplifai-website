// Pure game logic: no DOM, no audio, no time source. Deterministic for a given seed.

export const HUD_TOP = 56;
export const MAX_TRAIL_LEN = 720;
export const TRAIL_LIFE = 2.8;
export const HEAD_SPEED = 1500;
export const MIN_LOOP_AREA = 900;
export const HUES = 5; // star colours; render.js gives each one its own colour and shape

// Every tuning number of the moon's requests and of the thorn-to-gold rule.
export const REQUEST = {
  firstAt: 6, // seconds of play (after the first-run demo) before the moon asks
  gap: 2, // quiet time after a fulfilled request
  score: 200, // bonus on top of the ordinary catch
  scoreStep: 50, // and more for every request already fulfilled ...
  scoreSteps: 6, // ... up to this many
  light: 18, // extra light
  // by number of requests fulfilled: stars per colour
  first: [[2], [3]],
  later: [[3], [2, 1], [2], [3], [2, 1]],
  reach: 150, // the asked stars must be this close to one of them, or the request counts as unmeetable
  minLife: 2.5, // a star about to vanish does not count
  rerollAfter: 3, // seconds unmeetable before the moon changes its mind
  staleAfter: 40, // and a request nobody takes is changed anyway
  sameHue: 0.6, // chance for a star of a group to share the group's colour
  turnAt: 4, // stars looped together with a thorn that turn it into a gold star
  turnLife: 9,
};
export const hueOf = (phase) => Math.floor(Math.abs(phase) * 7.3) % HUES;
export const SKINS = [
  { at: 0, core: '#bff6ff', glow: '#35c8ff' },
  { at: 60, core: '#eaffc2', glow: '#7ddc3a' },
  { at: 200, core: '#ffd9f3', glow: '#ff4fc3' },
  { at: 600, core: '#fff0c2', glow: '#ffab1f' },
  { at: 1500, core: '#ffffff', glow: '#9a7bff' },
];

export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

// Ramps over 3 minutes, then keeps creeping so that no run lasts forever.
export function difficulty(t) {
  const x = clamp(t / 180, 0, 1);
  const k = x * x * (3 - 2 * x) * 0.6 + x * 0.4;
  const over = Math.max(0, t - 180) / 60;
  return {
    drain: lerp(3.6, 8.6, k) + over * 1.4,
    thorns: Math.min(12, Math.floor(lerp(1.2, 6.4, k) + over)),
    thornSpeed: Math.min(130, lerp(22, 68, k) + over * 8),
    flies: Math.round(lerp(11, 9, k)),
    flySpeed: lerp(14, 40, k),
  };
}

export const loopScore = (n, golds = 0) => {
  const m = n + golds * 2;
  return 10 * m * m;
};
export const lightGain = (n, golds = 0) => (n > 0 ? 7 * n + 1.5 * n * (n - 1) + 14 * golds : 0);

export function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function polygonArea(poly) {
  let s = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) s += (poly[j].x + poly[i].x) * (poly[j].y - poly[i].y);
  return Math.abs(s / 2);
}

export function segmentsCross(p1, p2, p3, p4) {
  const d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
  if (Math.abs(d) < 1e-9) return null;
  const t = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d;
  const u = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: p1.x + t * (p2.x - p1.x), y: p1.y + t * (p2.y - p1.y) };
}

export function distToSegment(px, py, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? clamp(((px - a.x) * dx + (py - a.y) * dy) / l2, 0, 1) : 0;
  return Math.hypot(px - a.x - t * dx, py - a.y - t * dy);
}

// Big enough to be a deliberate loop: a jitter on the spot (even many turns of it) is not one.
function isRealLoop(poly, minArea) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of poly) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  return x1 - x0 >= 30 && y1 - y0 >= 30 && polygonArea(poly) >= minArea;
}

// The corner of sky that belongs to the moon and its request: nothing spawns or drifts under it.
export function moonBox(s) {
  return { x0: s.w / 2 - 74, x1: s.w / 2 + 74, y0: s.hud, y1: s.hud + 38 };
}

function keepOut(s, o) {
  const b = moonBox(s), m = 14; // room for the star itself
  if (o.x <= b.x0 - m || o.x >= b.x1 + m || o.y >= b.y1 + m) return false;
  o.y = b.y1 + m;
  return true;
}

export function matches(caught, want) {
  if (caught.length !== want.length || caught.some((f) => f.gold)) return false;
  const got = caught.map((f) => f.hue).sort();
  return [...want].sort().every((h, i) => got[i] === h);
}

const askable = (f) => !f.gold && !(f.life <= REQUEST.minLife);

// Are the asked stars on screen, close enough together to go into one loop?
export function canMeet(flies, want) {
  const need = new Array(HUES).fill(0);
  for (const h of want) need[h]++;
  const list = flies.filter((f) => askable(f) && need[f.hue]);
  return list.some((a) => {
    const have = new Array(HUES).fill(0);
    for (const f of list) if (Math.hypot(f.x - a.x, f.y - a.y) <= REQUEST.reach) have[f.hue]++;
    return need.every((n, h) => have[h] >= n);
  });
}

// A request that can be met right now, or null. `level` is the number fulfilled so far.
export function makeRequest(flies, level, rng) {
  const pool = REQUEST.first[level] ? [REQUEST.first[level]] : REQUEST.later;
  const template = pool[Math.floor(rng() * pool.length)];
  for (const counts of [template, REQUEST.first[0]]) {
    const options = [];
    for (let a = 0; a < HUES; a++) {
      for (let b = 0; b < (counts.length > 1 ? HUES : 1); b++) {
        if (counts.length > 1 && a === b) continue;
        const want = [...Array(counts[0]).fill(a), ...Array(counts[1] || 0).fill(b)].sort();
        if (canMeet(flies, want)) options.push(want);
      }
    }
    if (options.length) return { want: options[Math.floor(rng() * options.length)], age: 0, blocked: 0 };
  }
  return null;
}

// Trail is oldest-first; the last point is the head. Returns the loop polygon or null.
export function findLoop(trail) {
  const n = trail.length;
  if (n < 4) return null;
  const a = trail[n - 2], b = trail[n - 1];
  let back = 0;
  // newest-first, so the tightest loop wins
  for (let i = n - 3; i >= 0; i--) {
    const c = trail[i], d = trail[i + 1];
    back += Math.hypot(trail[i + 2].x - d.x, trail[i + 2].y - d.y);
    if (back < 30) continue;
    const hit = segmentsCross(a, b, c, d);
    if (hit) {
      const poly = [hit, ...trail.slice(i + 1, n - 1)];
      if (isRealLoop(poly, MIN_LOOP_AREA)) return poly;
      continue;
    }
    // forgiving close: passing very near an old part of the trail counts
    if (back > 110 && Math.hypot(b.x - c.x, b.y - c.y) < 15) {
      const poly = trail.slice(i);
      if (isRealLoop(poly, MIN_LOOP_AREA * 2)) return poly;
    }
  }
  return null;
}

export function createGame({ seed = 1, w = 420, h = 760, tutorial = false, hud = 62 } = {}) {
  const s = {
    rng: makeRng(seed), reqRng: makeRng(seed ^ 0x5eed), w, h, hud, request: null, reqTimer: REQUEST.firstAt, moons: 0, t: 0, score: 0, light: 100, hearts: 3, invuln: 0,
    over: false, cause: null, caught: 0, bestLoop: 0, loops: 0,
    head: { x: w / 2, y: h * 0.72 }, trail: [], flies: [], thorns: [],
    nextGold: 14, nextSwarm: 20, flyTimer: 0, thornTimer: 6, grace: tutorial, moved: 0, id: 1,
    usedContinue: false,
  };
  const cy = h * 0.46;
  if (tutorial) {
    for (const [dx, dy] of [[-26, 14], [26, 14], [0, -28]]) s.flies.push(makeFly(s, w / 2 + dx, cy + dy, { still: true }));
    s.head = { x: w / 2, y: cy + 96 };
  } else {
    while (s.flies.length < 9) spawnCluster(s);
  }
  return s;
}

function makeFly(s, x, y, extra = {}) {
  const f = {
    id: s.id++, x: clamp(x, 14, s.w - 14), y: clamp(y, HUD_TOP, s.h - 14),
    dir: s.rng() * Math.PI * 2, phase: s.rng() * 6.28, gold: false, still: false, life: Infinity, age: 0, ...extra,
  };
  if (f.hue === undefined) f.hue = hueOf(f.phase);
  keepOut(s, f);
  return f;
}

function farPoint(s, minDist, margin = 40) {
  let best = null, bd = -1;
  for (let i = 0; i < 12; i++) {
    const p = { x: margin + s.rng() * (s.w - margin * 2), y: HUD_TOP + 20 + s.rng() * (s.h - HUD_TOP - margin - 20) };
    const d = Math.hypot(p.x - s.head.x, p.y - s.head.y);
    if (d >= minDist) return p;
    if (d > bd) { bd = d; best = p; }
  }
  return best;
}

export function spawnCluster(s, size = 1 + Math.floor(s.rng() * 4), spread = 34) {
  const c = farPoint(s, 110);
  const dir = s.rng() * Math.PI * 2;
  // its own random stream, so colours never change where anything spawns
  const shared = Math.floor(s.reqRng() * HUES);
  for (let i = 0; i < size; i++) {
    const extra = s.reqRng() < REQUEST.sameHue ? { hue: shared } : {};
    const a = (i / size) * Math.PI * 2 + s.rng();
    const r = size === 1 ? 0 : spread * (0.55 + s.rng() * 0.45);
    s.flies.push(makeFly(s, c.x + Math.cos(a) * r, c.y + Math.sin(a) * r, { dir: dir + (s.rng() - 0.5) * 0.6, ...extra }));
  }
}

function spawnThorn(s) {
  const p = farPoint(s, 180, 24);
  const a = s.rng() * Math.PI * 2;
  const t = { id: s.id++, x: p.x, y: p.y, vx: Math.cos(a), vy: Math.sin(a), r: 13 + s.rng() * 5, spin: s.rng() * 6.28, warm: 1.2 };
  keepOut(s, t);
  s.thorns.push(t);
}

export function resize(s, w, h) {
  const sx = w / s.w, sy = h / s.h;
  for (const o of [s.head, ...s.flies, ...s.thorns]) { o.x *= sx; o.y *= sy; }
  s.trail.length = 0;
  s.w = w; s.h = h;
}

function hurt(s, events, why) {
  if (s.invuln > 0 || s.over) return;
  s.hearts--;
  s.invuln = 2;
  s.trail.length = 0;
  events.push({ type: 'hurt', why, x: s.head.x, y: s.head.y });
  if (s.hearts <= 0) end(s, events, 'thorns');
}

function end(s, events, cause) {
  s.over = true;
  s.cause = cause;
  s.trail.length = 0;
  events.push({ type: 'over', cause });
}

export function revive(s) {
  if (!s.over || s.usedContinue) return false;
  s.usedContinue = true;
  s.over = false;
  s.cause = null;
  s.hearts = Math.max(1, s.hearts);
  s.light = 100;
  s.invuln = 2.5;
  s.thorns = s.thorns.filter((t) => Math.hypot(t.x - s.head.x, t.y - s.head.y) > 160);
  return true;
}

function closeLoop(s, poly, events) {
  const thorns = s.thorns.filter((t) => t.warm <= 0 && pointInPolygon(t.x, t.y, poly));
  const inside = s.flies.filter((f) => pointInPolygon(f.x, f.y, poly));
  const turns = thorns.length > 0 && inside.length >= REQUEST.turnAt;
  s.trail.length = 0;
  if (thorns.length && !turns && s.invuln <= 0) {
    events.push({ type: 'stung', poly });
    hurt(s, events, 'looped');
    return;
  }
  if (!inside.length) { events.push({ type: 'empty', poly }); return; }
  s.flies = s.flies.filter((f) => !inside.includes(f));
  const golds = inside.filter((f) => f.gold).length;
  const n = inside.length;
  const points = loopScore(n, golds);
  s.score += points;
  s.light = Math.min(100, s.light + lightGain(n, golds));
  s.caught += n;
  s.loops++;
  s.bestLoop = Math.max(s.bestLoop, n);
  s.grace = false;
  const x = inside.reduce((a, f) => a + f.x, 0) / n, y = inside.reduce((a, f) => a + f.y, 0) / n;
  events.push({ type: 'catch', n, golds, points, x, y, poly, flies: inside });
  if (turns) {
    s.thorns = s.thorns.filter((t) => !thorns.includes(t));
    for (const t of thorns) {
      s.flies.push(makeFly(s, t.x, t.y, { gold: true, life: REQUEST.turnLife }));
      events.push({ type: 'turned', x: t.x, y: t.y });
    }
  }
  if (s.request && matches(inside, s.request.want)) {
    const bonus = REQUEST.score + REQUEST.scoreStep * Math.min(s.moons, REQUEST.scoreSteps);
    s.score += bonus;
    s.light = Math.min(100, s.light + REQUEST.light);
    s.moons++;
    s.request = null;
    s.reqTimer = REQUEST.gap;
    events.push({ type: 'wish', points: bonus, x, y, flies: inside });
  }
}

function moonAsks(s, dt, events) {
  const r = s.request;
  if (r) {
    r.age += dt;
    r.blocked = canMeet(s.flies, r.want) ? 0 : r.blocked + dt;
    if (r.blocked <= REQUEST.rerollAfter && r.age <= REQUEST.staleAfter) return;
    s.request = null;
    s.reqTimer = 0;
  }
  s.reqTimer -= dt;
  if (s.reqTimer > 0) return;
  s.request = makeRequest(s.flies, s.moons, s.reqRng);
  if (s.request) events.push({ type: 'ask' });
  else s.reqTimer = 0.5;
}

// One fixed step. `target` is where the player wants the spark to be.
export function step(s, dt, target) {
  const events = [];
  if (s.over) return events;
  s.invuln = Math.max(0, s.invuln - dt);

  // spark movement and trail
  const prev = { x: s.head.x, y: s.head.y };
  if (target) {
    const tx = clamp(target.x, 4, s.w - 4), ty = clamp(target.y, 4, s.h - 4);
    const dx = tx - prev.x, dy = ty - prev.y, d = Math.hypot(dx, dy);
    if (d > 0.01) {
      const m = Math.min(d, HEAD_SPEED * dt, d * Math.min(1, dt * 48));
      s.head.x += (dx / d) * m;
      s.head.y += (dy / d) * m;
      s.moved += m;
    }
  }
  for (const p of s.trail) p.age += dt;
  while (s.trail.length && s.trail[0].age > TRAIL_LIFE) s.trail.shift();
  const last = s.trail[s.trail.length - 1];
  if (!last) s.trail.push({ x: s.head.x, y: s.head.y, age: 0 });
  else if (Math.hypot(s.head.x - last.x, s.head.y - last.y) >= 5) {
    s.trail.push({ x: s.head.x, y: s.head.y, age: 0 });
    let len = 0;
    for (let i = s.trail.length - 1; i > 0; i--) {
      len += Math.hypot(s.trail[i].x - s.trail[i - 1].x, s.trail[i].y - s.trail[i - 1].y);
      if (len > MAX_TRAIL_LEN) { s.trail.splice(0, i); break; }
    }
    const poly = findLoop(s.trail);
    if (poly) closeLoop(s, poly, events);
  }
  if (s.over) return events;

  // the first loop is free: nothing drains or threatens until it is closed (or the player wanders for long)
  if (s.grace && s.moved > 2600) s.grace = false;
  if (s.grace) return events;

  s.t += dt;
  const d = difficulty(s.t);

  for (const f of s.flies) {
    f.age += dt;
    f.life -= dt;
    if (f.still) { if (s.t > 4) f.still = false; continue; }
    f.dir += Math.sin(s.t * 1.3 + f.phase) * dt * 0.9;
    const v = d.flySpeed * (f.gold ? 2 : 1);
    f.x += Math.cos(f.dir) * v * dt;
    f.y += Math.sin(f.dir) * v * dt;
    if (f.x < 14 || f.x > s.w - 14) { f.dir = Math.PI - f.dir; f.x = clamp(f.x, 14, s.w - 14); }
    if (f.y < HUD_TOP || f.y > s.h - 14) { f.dir = -f.dir; f.y = clamp(f.y, HUD_TOP, s.h - 14); }
    if (keepOut(s, f) && Math.sin(f.dir) < 0) f.dir = -f.dir;
  }
  s.flies = s.flies.filter((f) => f.life > 0);

  s.flyTimer -= dt;
  if (s.flyTimer <= 0 && s.flies.length < d.flies) { spawnCluster(s); s.flyTimer = 0.7; }
  if (s.t >= s.nextSwarm) {
    s.nextSwarm = s.t + 18 + s.rng() * 10;
    if (s.flies.length < 22) {
      spawnCluster(s, 6, 46);
      events.push({ type: 'swarm' });
    }
  }
  if (s.t >= s.nextGold) {
    s.nextGold = s.t + 12 + s.rng() * 10;
    const p = farPoint(s, 140);
    s.flies.push(makeFly(s, p.x, p.y, { gold: true, life: 9 }));
  }

  s.thornTimer -= dt;
  if (s.thornTimer <= 0 && s.thorns.length < d.thorns) { spawnThorn(s); s.thornTimer = 2.5; }
  for (const t of s.thorns) {
    t.spin += dt * 0.8;
    if (t.warm > 0) { t.warm -= dt; continue; }
    t.x += t.vx * d.thornSpeed * dt;
    t.y += t.vy * d.thornSpeed * dt;
    if (t.x < t.r || t.x > s.w - t.r) { t.vx *= -1; t.x = clamp(t.x, t.r, s.w - t.r); }
    if (t.y < HUD_TOP - 12 || t.y > s.h - t.r) { t.vy *= -1; t.y = clamp(t.y, HUD_TOP - 12, s.h - t.r); }
    if (keepOut(s, t)) t.vy = Math.abs(t.vy);
    if (Math.hypot(t.x - s.head.x, t.y - s.head.y) < t.r + 4) { hurt(s, events, 'touched'); if (s.over) return events; continue; }
    // a thorn crossing the trail cuts it
    for (let i = s.trail.length - 2; i >= 0; i--) {
      if (distToSegment(t.x, t.y, s.trail[i], s.trail[i + 1]) < t.r * 0.7) {
        s.trail.splice(0, i + 1);
        events.push({ type: 'cut', x: t.x, y: t.y });
        break;
      }
    }
  }

  moonAsks(s, dt, events);

  s.light -= d.drain * dt;
  if (s.light <= 0) { s.light = 0; end(s, events, 'dark'); }
  return events;
}
