// A text picked on a "ready-made greetings" page arrives in the fragment: #draft=<base64url JSON {t,msg}>.
// A fragment is never sent to a server. Anything oversized or malformed gives null.
import { normalise } from "./codec.js";

export const DRAFT_LINK = "#draft=";
// A text taken from the library and not yet shown with «להציג את הברכה»: the fields, kept on the device so a refresh keeps them.
export const TEXT_KEY = "gp-text";
const MAX = 4000;   // 600 Hebrew letters are about 1700 characters here

export function readDraftLink(hash) {
  try {
    if (typeof hash !== "string" || !hash.startsWith(DRAFT_LINK) || hash.length > MAX) return null;
    const b = hash.slice(DRAFT_LINK.length);
    if (!/^[A-Za-z0-9_-]+$/.test(b)) return null;
    const bytes = Uint8Array.from(atob(b.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const d = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    const g = d && normalise({ t: d.t, msg: d.msg, to: "-", from: "" });    // the same cleaning and limits as any greeting
    return g ? { t: g.t, msg: g.msg } : null;
  } catch {
    return null;
  }
}

// What to do with an incoming text, given what is already in the message field.
export function planDraft(current, incoming) {
  const mine = String(current ?? "").replace(/\r\n?/g, "\n").trim();
  return !mine ? "apply" : mine === incoming.msg ? "same" : "ask";
}
