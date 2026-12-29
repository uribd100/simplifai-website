import { createGame, step, resize as resizeGame, revive, clamp, SKINS } from './logic.js';
import { loadSave, writeSave } from './save.js';
import { createPortal, MIDGAME_MIN_GAP } from './portal.js';
import { createAudio } from './audio.js';
import { createRenderer } from './render.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
const params = new URLSearchParams(location.search);
const DT = 1 / 120;

function localStore() {
  try { window.localStorage.getItem('x'); return window.localStorage; } catch { return null; }
}

async function boot() {
  const portal = await createPortal(window);
  const memory = new Map();
  const store = portal.store || localStore() || { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) };
  const save = loadSave(store);
  const audio = createAudio();
  let portalMuted = portal.muted();
  const applyMute = () => audio.setMuted(save.muted || portalMuted);
  applyMute();
  portal.onMute((m) => { portalMuted = m; applyMute(); });
  const renderer = createRenderer(canvas);
  const persist = () => writeSave(store, save);

  let view = { w: 0, h: 0, scale: 1 };
  let game = null, target = null, paused = false, playing = false, adBusy = false;
  let time = 0, acc = 0, lastNow = null, overAt = 0, lowTick = 0, lastAdAt = performance.now(), lastOfferAt = -1e9;
  let hudCache = '', bestAtStart = save.best;
  const stats = { frames: [], work: [] };

  // where the moon hangs: just under the score bar, in world units
  const hudBottom = () => ($('hud').getBoundingClientRect().bottom + 3) / view.scale;

  function layout() {
    const cssW = Math.max(1, window.innerWidth), cssH = Math.max(1, window.innerHeight);
    const scale = Math.min(cssW, cssH) / 420;
    view = { w: cssW / scale, h: cssH / scale, scale };
    renderer.resize(cssW, cssH, scale, Math.min(2, window.devicePixelRatio || 1));
    if (game) { resizeGame(game, view.w, view.h); game.hud = hudBottom(); target = null; }
  }

  const skinIndex = () => SKINS.reduce((best, s, i) => (save.caught >= s.at ? i : best), 0);

  function newGame() {
    const seed = params.has('seed') ? Number(params.get('seed')) : (Math.random() * 2 ** 32) >>> 0;
    game = createGame({ seed, w: view.w, h: view.h, tutorial: save.caught === 0, hud: hudBottom() });
    target = null;
    acc = 0;
    bestAtStart = save.best;
    renderer.clear();
    $('over').hidden = true;
    playing = false;
    hud();
  }

  // gameplayStart / gameplayStop must alternate
  let heldStop = false, focusLoss = false;
  function setPlaying(v) {
    if (v === playing) return;
    playing = v;
    // the portal asks not to send gameplayStop when the player only switches focus:
    // that stop is held back, and so is the start that would have matched it
    if (v) { if (heldStop) heldStop = false; else portal.gameplayStart(); }
    else if (focusLoss) heldStop = true; else portal.gameplayStop();
  }

  function setPaused(v) {
    if (game.over) return;
    paused = v;
    $('pause').hidden = !v;
    if (v) setPlaying(false);
    lastNow = null;
  }

  function hud() {
    const key = `${game.score}|${game.hearts}|${save.best}`;
    $('light').style.transform = `scaleX(${clamp(game.light / 100, 0, 1)})`;
    $('light').classList.toggle('low', game.light < 28);
    if (key === hudCache) return;
    hudCache = key;
    $('score').textContent = game.score;
    $('best').textContent = Math.max(save.best, game.score);
    [...$('hearts').children].forEach((el, i) => el.classList.toggle('gone', i >= game.hearts));
  }

  function handle(events) {
    const calm = motion.matches;
    for (const e of events) {
      if (e.type === 'catch') {
        const gold = e.golds > 0;
        renderer.flash(e.poly, gold ? '#ffb43a' : '#ffe766');
        for (const f of e.flies) renderer.burst(f.x, f.y, f.gold ? 'gold' : 'fly', 10, 150, calm);
        renderer.text(e.x, e.y, `+${e.points}`, 18 + Math.min(22, e.n * 4), gold ? '#ffcf6b' : '#fff3a8');
        if (e.n >= 3) renderer.text(e.x, e.y + 34, `\u00d7${e.n}`, 20 + e.n * 2, '#ffffff');
        renderer.shake(e.n >= 3 ? e.n * 2 : 0, calm);
        audio.catch(e.n, gold);
        save.caught += e.n;
        if (e.n >= 5) portal.happytime();
      } else if (e.type === 'hurt') {
        renderer.burst(e.x, e.y, 'red', 26, 220, calm);
        renderer.shake(12, calm);
        audio.hurt();
        if (navigator.vibrate && navigator.userActivation?.hasBeenActive && !calm) navigator.vibrate(60);
      } else if (e.type === 'wish') {
        renderer.wish(e.flies.map((f) => f.hue), e.flies);
        for (const f of e.flies) renderer.burst(f.x, f.y, 'gold', 14, 210, calm);
        renderer.text(game.w / 2, game.hud + 92, `+${e.points}`, 40, '#7dff8a', 2);
        renderer.shake(8, calm);
        audio.wish();
        portal.happytime();
      } else if (e.type === 'turned') {
        renderer.turned(e.x, e.y);
        renderer.burst(e.x, e.y, 'gold', 30, 200, calm);
        audio.turned();
      } else if (e.type === 'ask') {
        renderer.ask();
        audio.ask();
      } else if (e.type === 'stung') renderer.flash(e.poly, '#ff3b5c');
      else if (e.type === 'empty') renderer.flash(e.poly, '#7f9cff');
      else if (e.type === 'cut') { renderer.burst(e.x, e.y, 'white', 5, 90, calm); audio.cut(); }
      else if (e.type === 'swarm') audio.swarm();
      else if (e.type === 'over') gameOver();
    }
  }

  function gameOver() {
    setPlaying(false);
    audio.over();
    const isBest = game.score > bestAtStart && game.score > 0;
    save.best = Math.max(save.best, game.score);
    persist();
    if (isBest) { audio.best(); portal.happytime(); }
    overAt = performance.now();
    $('finalScore').textContent = game.score;
    $('finalBest').textContent = save.best;
    $('over').classList.toggle('record', isBest);
    $('why').innerHTML = game.cause === 'dark' ? $('icon-dark').innerHTML : $('icon-thorn').innerHTML;
    $('why').setAttribute('aria-label', game.cause === 'dark' ? 'Out of light' : 'Out of hearts');
    $('skins').replaceChildren(...SKINS.map((s) => {
      const d = document.createElement('span');
      const open = save.caught >= s.at;
      d.className = open ? 'skin open' : 'skin';
      d.style.setProperty('--c', s.glow);
      if (!open) d.textContent = s.at;
      return d;
    }));
    $('total').textContent = save.caught;
    // rewarded continue: once per run, not on short runs, not too often
    const offer = portal.ads && !game.usedContinue && game.t > 30 && performance.now() - lastOfferAt > 90000;
    if (offer) lastOfferAt = performance.now();
    $('continue').hidden = !offer;
    $('over').hidden = false;
  }

  function runAd(type, done) {
    adBusy = true;
    $('blocker').hidden = false;
    let ended = false;
    const finish = (ok) => {
      if (ended) return;
      ended = true;
      adBusy = false;
      audio.setAdMuted(false);
      $('blocker').hidden = true;
      lastNow = null;
      done(ok);
    };
    portal.requestAd(type, {
      started: () => audio.setAdMuted(true),
      finished: () => { lastAdAt = performance.now(); finish(true); },
      error: () => finish(false),
    });
  }

  function restart() {
    if (adBusy || !game.over || performance.now() - overAt < 450) return;
    const due = portal.ads && !game.usedContinue && (performance.now() - lastAdAt) / 1000 >= MIDGAME_MIN_GAP;
    if (due) runAd('midgame', newGame); else newGame();
  }

  function continueRun() {
    if (adBusy || !game.over) return;
    runAd('rewarded', (ok) => {
      $('continue').hidden = true;
      if (ok && revive(game)) { $('over').hidden = true; target = null; setPaused(true); }
    });
  }

  // ---- input ----
  const toWorld = (e) => ({ x: e.clientX / view.scale, y: e.clientY / view.scale });
  const TOUCH_LIFT = 30; // world units above the fingertip; fades out near the bottom edge so the whole field stays reachable
  const underFinger = (e) => {
    const p = toWorld(e), lift = TOUCH_LIFT * clamp((game.h - p.y) / 90, 0, 1);
    return { x: clamp(p.x, 4, game.w - 4), y: clamp(p.y - lift, 4, game.h - 4) };
  };
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
    if (paused) setPaused(false);
    if (e.pointerType === 'mouse') { target = toWorld(e); return; }
    if (drag) return;
    // touch: the dragon goes where the finger is, lifted a little so the fingertip does not cover it
    drag = { id: e.pointerId };
    target = underFinger(e);
    canvas.setPointerCapture?.(e.pointerId);
  });
  window.addEventListener('pointermove', (e) => {
    if (paused || game.over) return;
    const p = toWorld(e);
    if (e.pointerType === 'mouse') { target = p; return; }
    if (!drag || e.pointerId !== drag.id) return;
    target = underFinger(e);
  });
  const release = (e) => { if (drag && e.pointerId === drag.id) drag = null; };
  window.addEventListener('pointerup', (e) => { release(e); audio.unlock(); });
  window.addEventListener('pointercancel', release);

  const keys = new Set();
  window.addEventListener('keydown', (e) => {
    if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
    audio.unlock();
    if (game.over) { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); restart(); } return; }
    if (paused) { setPaused(false); return; }
    if (e.key.startsWith('Arrow')) keys.add(e.key);
    if (e.key === 'm') toggleMute();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key));
  window.addEventListener('contextmenu', (e) => e.preventDefault());

  function toggleMute() {
    save.muted = !save.muted;
    applyMute();
    persist();
    $('mute').classList.toggle('muted', save.muted);
    $('mute').setAttribute('aria-pressed', String(save.muted));
  }
  $('mute').addEventListener('click', () => { audio.unlock(); toggleMute(); $('mute').blur(); });
  $('mute').classList.toggle('muted', save.muted);
  $('again').addEventListener('click', (e) => { e.stopPropagation(); restart(); });
  $('over').addEventListener('click', (e) => { if (e.target === $('over') || e.target.closest('.card') && !e.target.closest('button')) restart(); });
  $('continue').addEventListener('click', (e) => { e.stopPropagation(); continueRun(); });
  $('pause').addEventListener('click', () => { audio.unlock(); setPaused(false); });

  const away = () => { if (!game.over && (playing || game.moved > 0)) { focusLoss = true; setPaused(true); focusLoss = false; } keys.clear(); drag = null; persist(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });
  window.addEventListener('blur', away);
  window.addEventListener('resize', layout);

  // ---- loop ----
  function frame(now) {
    requestAnimationFrame(frame);
    const began = performance.now();
    const raw = lastNow === null ? 0 : (now - lastNow) / 1000;
    lastNow = now;
    const dt = Math.min(0.05, Math.max(0, raw));
    if (raw > 0 && stats.frames.length < 20000) stats.frames.push(raw * 1000);
    if (!paused && !adBusy) {
      time += dt;
      if (keys.size && !game.over) {
        const ax = keys.has('ArrowRight') - keys.has('ArrowLeft'), ay = keys.has('ArrowDown') - keys.has('ArrowUp');
        target = { x: game.head.x + ax * 26, y: game.head.y + ay * 26 };
      }
      if (!game.over && game.moved > 0) setPlaying(true);
      acc += dt;
      // nothing moves or drains until the player touches, points or presses a key
      while (acc >= DT) { if (target) handle(step(game, DT, target)); acc -= DT; }
      if (!game.over && game.light < 28 && !game.grace) {
        lowTick -= dt;
        if (lowTick <= 0) { audio.low(); lowTick = 0.7; }
      }
    }
    hud();
    renderer.draw(game, { skin: SKINS[skinIndex()], time, dt: paused ? 0 : dt, calm: motion.matches, tutorial: game.grace && game.loops === 0 });
    if (stats.work.length < 20000) stats.work.push(performance.now() - began);
  }

  layout();
  newGame();
  requestAnimationFrame(frame);
  if (params.has('test')) window.__glow = { get game() { return game; }, get view() { return view; }, stats, portal, save, get paused() { return paused; } };
}

boot();
