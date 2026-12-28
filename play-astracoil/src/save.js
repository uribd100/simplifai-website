// Save data is untrusted input: anything can be in localStorage.
export const SAVE_KEY = 'astracoil.v1';
export const OLD_SAVE_KEY = 'glowlasso.v1'; // the dropped working name: read once so a best score is not lost
const LIMIT = 1e9;

const count = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(Math.floor(v), LIMIT) : 0);

export function parseSave(raw) {
  let o = null;
  try { if (typeof raw === 'string' && raw.length < 2000) o = JSON.parse(raw); } catch { /* ignore */ }
  if (!o || typeof o !== 'object' || Array.isArray(o)) o = {};
  return { best: count(o.best), caught: count(o.caught), muted: o.muted === true };
}

export function loadSave(store) {
  try { return parseSave(store.getItem(SAVE_KEY) ?? store.getItem(OLD_SAVE_KEY)); } catch { return parseSave(null); }
}

export function writeSave(store, data) {
  try { store.setItem(SAVE_KEY, JSON.stringify(data)); return true; } catch { return false; }
}
