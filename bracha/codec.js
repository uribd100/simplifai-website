// Greeting data lives only in the link's fragment (#...). A fragment is never sent to a server.
// Format: "<version>.<base64url>" where version 1 = deflate-raw JSON, 0 = plain JSON.
import "./p256.js";
const P256 = globalThis.P256;
export const THEMES = ["birthday", "mazaltov", "thanks"];
export const LIMITS = { to: 40, from: 40, msg: 600, rawBytes: 4096, fragment: 6000 };

const enc = new TextEncoder();
const dec = new TextDecoder("utf-8", { fatal: true });

function toB64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(str) {
  if (!/^[A-Za-z0-9_-]*$/.test(str)) throw new Error("bad characters");
  const s = atob(str.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
async function pipe(bytes, stream, cap) {
  const w = stream.writable.getWriter();
  w.write(bytes).catch(() => {});
  w.close().catch(() => {});
  const r = stream.readable.getReader();
  const chunks = [];
  let n = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    n += value.length;
    if (cap && n > cap) { await r.cancel(); throw new Error("too large"); }
    chunks.push(value);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

// Collapse control characters; keep line breaks in the message only.
function clean(s, max, multiline) {
  if (typeof s !== "string") return null;
  let t = s.replace(/\r\n?/g, "\n").replace(multiline ? /[\u0000-\u0009\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, " ");
  t = t.replace(/[\u202A-\u202E\u2066-\u2069]/g, "");     // no bidi overrides hidden in a name or message
  if (multiline) t = t.replace(/\n{3,}/g, "\n\n");
  t = t.trim();
  return [...t].length > max ? null : t;
}

export function normalise(g) {
  if (!g || typeof g !== "object" || Array.isArray(g)) return null;
  if (!THEMES.includes(g.t)) return null;
  const to = clean(g.to, LIMITS.to, false), from = clean(g.from, LIMITS.from, false), msg = clean(g.msg, LIMITS.msg, true);
  if (to === null || from === null || msg === null) return null;
  if (!to || !msg) return null;                              // a greeting needs a recipient and a message
  const out = { t: g.t, to, from, msg };
  if (g.s !== undefined) {                                   // the signing day, present only in a signed greeting
    if (!Number.isSafeInteger(g.s) || g.s < 1 || g.s > 1000000) return null;
    out.s = g.s;
  }
  return out;
}

export async function encode(g) {
  const n = normalise(g);
  if (!n) return null;
  const raw = enc.encode(JSON.stringify(n));
  if (raw.length > LIMITS.rawBytes) return null;
  if (typeof CompressionStream === "function") {
    try { return "1." + toB64url(await pipe(raw, new CompressionStream("deflate-raw"))); } catch { /* fall through */ }
  }
  return "0." + toB64url(raw);
}

export async function decode(fragment) {
  try {
    if (typeof fragment !== "string") return null;
    const f = fragment.replace(/^#/, "");
    if (!f || f.length > LIMITS.fragment) return null;
    const dot = f.indexOf(".");
    if (dot !== 1) return null;
    const ver = f[0], body = fromB64url(f.slice(2));
    let raw;
    if (ver === "0") raw = body;
    else if (ver === "1") {
      if (typeof DecompressionStream !== "function") return null;
      raw = await pipe(body, new DecompressionStream("deflate-raw"), LIMITS.rawBytes);
    } else return null;
    if (raw.length > LIMITS.rawBytes) return null;
    return normalise(JSON.parse(dec.decode(raw)));
  } catch {
    return null;
  }
}

// ---- The pass and the signed link.
// The pass a buyer gets by mail: "<seed>.<certificate payload>.<shop signature>".
//   seed: 32 random bytes. The buyer's P-256 key is derived from it (p256.js). It never appears in a link.
//   certificate = "<payload>.<shop signature>", payload {"t":"<transaction id>","e":<last day of the pass>,"k":"<compressed public key>"},
//   signed by the shop with RSASSA-PKCS1-v1_5 / SHA-256 (delivery/bracha.gs.txt). Days are counted since 1970.
// A sent link: "#<greeting>~<certificate>~<signature>", the signature being the buyer's ECDSA P-256 / SHA-256 over the
// greeting part, which holds the signing day "s". Whoever copies the tail can only re-send that very greeting.
export const DRAFT_KEY = "gp-draft";
export const PASS_KEY = "gp-pass";
export const LINK_DAYS = 365;

export function splitSigned(hash) {
  const f = typeof hash === "string" ? hash.replace(/^#/, "") : "";
  const parts = f.split("~");
  return parts.length === 3 ? { frag: parts[0], cert: parts[1], sig: parts[2] } : { frag: parts[0], cert: "", sig: "" };
}

// A code copied from a mail arrives with line breaks, spaces and invisible direction marks.
export function cleanPass(text) {
  const t = String(text ?? "").replace(/[\s\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "");
  return /^[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{60,300}\.[A-Za-z0-9_-]{300,700}$/.test(t) ? t : "";
}

export const today = (now = Date.now()) => Math.floor(now / 86400000);

export function dayText(day) {
  const d = new Date(day * 86400000);
  return [d.getUTCDate(), d.getUTCMonth() + 1, d.getUTCFullYear()].map((n) => String(n).padStart(2, "0")).join(".");
}

const RSA = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
const EC = { name: "ECDSA", namedCurve: "P-256" };
const ECSIGN = { name: "ECDSA", hash: "SHA-256" };
const coord = (v) => toB64url(Uint8Array.from(P256.bytes32(v)));

// The certificate's content when the shop really signed it, otherwise null.
export async function readCert(cert, publicJwk) {
  try {
    if (!publicJwk || typeof cert !== "string" || cert.length > 1200) return null;
    const parts = cert.split(".");
    if (parts.length !== 2) return null;
    const payload = fromB64url(parts[0]);
    const key = await crypto.subtle.importKey("jwk", publicJwk, RSA, false, ["verify"]);
    if (!(await crypto.subtle.verify(RSA, key, fromB64url(parts[1]), payload))) return null;
    const c = JSON.parse(dec.decode(payload));
    if (!c || typeof c.t !== "string" || !c.t || !Number.isSafeInteger(c.e) || typeof c.k !== "string" || c.k.length !== 44) return null;
    return c;
  } catch {
    return null;
  }
}

// The writer's side: {ok, expired, expires, cert, key}. "key" signs and cannot be read back out of the browser.
export async function readPass(pass, publicJwk, day = today()) {
  const no = { ok: false, expired: false, expires: null };
  try {
    if (typeof pass !== "string" || pass.length > 2000) return no;
    const [seed, payload, shopSig, extra] = pass.split(".");
    if (!shopSig || extra !== undefined) return no;
    const cert = payload + "." + shopSig, c = await readCert(cert, publicJwk);
    if (!c) return no;
    const d = P256.scalarFromSeed(fromB64url(seed)), point = P256.publicPoint(d);
    if (toB64url(Uint8Array.from(P256.compress(point))) !== c.k) return no;        // the seed of another pass
    if (day > c.e) return { ok: false, expired: true, expires: c.e };
    const jwk = { kty: "EC", crv: "P-256", d: coord(d), x: coord(point.x), y: coord(point.y) };
    const key = await crypto.subtle.importKey("jwk", jwk, EC, false, ["sign"]);
    return { ok: true, expired: false, expires: c.e, cert, key };
  } catch {
    return no;
  }
}

// "<greeting with today's date>~<certificate>~<signature>", or null without a valid pass.
export async function signGreeting(g, info, day = today()) {
  if (!info?.ok || day > info.expires) return null;
  const frag = await encode({ ...g, s: day });
  if (!frag) return null;
  const sig = new Uint8Array(await crypto.subtle.sign(ECSIGN, info.key, enc.encode(frag)));
  return frag + "~" + info.cert + "~" + toB64url(sig);
}

async function signedByBuyer(frag, sig, k) {
  try {
    const point = P256.decompress(fromB64url(k));
    if (!point || sig.length !== 86) return false;
    const key = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: coord(point.x), y: coord(point.y) }, EC, false, ["verify"]);
    return await crypto.subtle.verify(ECSIGN, key, fromB64url(sig), enc.encode(frag));
  } catch {
    return false;
  }
}

// What the recipient page shows for a link: broken | demo | active | preview | locked.
export async function access(hash, { draft = "", publicKey = null, demos = [], day = today() } = {}) {
  const { frag, cert, sig } = splitSigned(hash);
  const g = await decode(frag);
  if (!g) return { state: "broken", g: null };                 // no half-shown greeting from a damaged link
  const words = JSON.stringify({ ...g, s: undefined });
  if (demos.some((d) => JSON.stringify(normalise(d)) === words)) return { state: "demo", g };
  const c = await readCert(cert, publicKey);
  // signed while the pass was valid, and no more than a year ago; the pass itself may have ended since
  if (c && g.s !== undefined && g.s <= c.e && day <= g.s + LINK_DAYS && await signedByBuyer(frag, sig, c.k)) return { state: "active", g };
  if (draft && draft === frag) return { state: "preview", g };  // the writer may look before paying, on the same device
  return { state: "locked", g: null };
}
