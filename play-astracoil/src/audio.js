// All sound is generated with WebAudio. No files.
export function createAudio() {
  let ctx = null, master = null, muted = false, adMuted = false;
  const apply = () => { if (master) master.gain.value = muted || adMuted ? 0 : 0.5; };

  function unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain();
      master.connect(ctx.destination);
      apply();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function tone(freq, dur, { type = 'sine', gain = 0.2, delay = 0, to = null } = {}) {
    if (!ctx || muted || adMuted || ctx.state !== 'running') return;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(master);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5, 1568, 1760];
  return {
    unlock,
    setMuted(v) { muted = v; apply(); },
    setAdMuted(v) { adMuted = v; apply(); },
    catch(n, gold) {
      for (let i = 0; i < Math.min(n, 8); i++) tone(SCALE[Math.min(i + 1, 9)], 0.22, { delay: i * 0.055, gain: 0.16, type: 'triangle' });
      if (gold) tone(2093, 0.5, { delay: 0.1, gain: 0.1 });
      if (n >= 4) tone(130, 0.3, { gain: 0.25, to: 65 });
    },
    hurt() { tone(220, 0.35, { type: 'sawtooth', gain: 0.18, to: 55 }); },
    cut() { tone(700, 0.08, { type: 'square', gain: 0.05, to: 200 }); },
    wish() { [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(f, 0.45, { delay: 0.12 + i * 0.075, gain: 0.15, type: 'triangle' })); tone(196, 0.6, { delay: 0.12, gain: 0.2 }); },
    ask() { tone(880, 0.25, { gain: 0.07 }); tone(1175, 0.35, { delay: 0.12, gain: 0.07 }); },
    turned() { tone(440, 0.35, { gain: 0.16, type: 'triangle', to: 1760 }); },
    swarm() { [659, 988, 1319].forEach((f, i) => tone(f, 0.3, { delay: i * 0.08, gain: 0.07 })); },
    low() { tone(330, 0.12, { gain: 0.1 }); },
    over() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.35, { delay: i * 0.13, gain: 0.15, type: 'triangle' })); },
    best() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, { delay: 0.6 + i * 0.1, gain: 0.13 })); },
  };
}
