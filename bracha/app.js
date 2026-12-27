import { encode, decode, readPass, signGreeting, cleanPass, dayText, LIMITS, DRAFT_KEY, PASS_KEY } from "./codec.js";
import { CONFIG } from "./config.js";
import { fillCard } from "./card.js";
import { applyPay } from "./pay.js";

const $ = (id) => document.getElementById(id);
const form = $("form"), preview = $("preview"), status = $("status"), result = $("result");
const IDEAS = {
  birthday: ["מזל טוב ליום ההולדת!", "שתהיה שנה של בריאות, שמחה והרבה סיבות לחגוג.", "איזה כיף שנולדת."],
  mazaltov: ["מזל טוב! איזו בשורה משמחת.", "שיהיה בשעה טובה ובהרבה שמחה.", "רק נחת ואושר."],
  thanks: ["תודה מכל הלב.", "זה ממש לא מובן מאליו.", "חשוב לי להגיד כמה זה עזר."],
};
const PLACEHOLDER = { to: "השם של מי שמקבל", msg: "הברכה שתכתבו תופיע כאן." };
let current = "", pass = "";
try { pass = localStorage.getItem(PASS_KEY) || ""; } catch { /* kept in memory only */ }

function read() {
  const d = new FormData(form);
  return { t: d.get("t"), to: String(d.get("to") || ""), from: String(d.get("from") || ""), msg: String(d.get("msg") || "") };
}

function render() {
  const g = read();
  document.body.dataset.theme = g.t;
  fillCard(preview, { ...g, to: g.to.trim(), msg: g.msg.trim(), from: g.from.trim() }, PLACEHOLDER);
  const n = [...g.msg.trim()].length, c = $("count");
  c.textContent = n + " מתוך " + LIMITS.msg;
  c.classList.toggle("over", n > LIMITS.msg);
  const box = $("ideas");
  if (box.dataset.t !== g.t) {
    box.dataset.t = g.t;
    box.replaceChildren(...IDEAS[g.t].map((text) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = text;
      b.addEventListener("click", () => {
        const ta = $("msg");
        ta.value = (ta.value.trim() ? ta.value.replace(/\s+$/, "") + "\n" : "") + text;
        ta.focus();
        onEdit();
      });
      return b;
    }));
  }
}

function onEdit() {                 // a link belongs to the text it was made from
  current = "";
  result.hidden = true;
  status.textContent = "";
  status.classList.remove("err");
  render();
}

function fail(text, focusId) {
  status.textContent = text;
  status.classList.add("err");
  if (focusId) $(focusId).focus();
}

function say(id, text, err = false) {
  $(id).textContent = text;
  $(id).classList.toggle("err", err);
}

// The pass panel is always there; the link panel appears when there is both a greeting and a valid pass.
async function renderPass() {
  const info = await readPass(pass, CONFIG.publicKey), frag = current;
  $("getpass").hidden = info.ok;
  $("passok").hidden = !info.ok;
  if (info.ok) say("until", "הגישה פעילה בדפדפן הזה עד " + dayText(info.expires) + ". כל ברכה ששולחים נפתחת במשך 12 חודשים.");
  else if (info.expired) say("passnote", "תוקף הגישה הסתיים ב-" + dayText(info.expires) + ". ברכות שכבר שלחתם נשארות פתוחות. לברכה חדשה רוכשים גישה חדשה.");
  if (!frag) return;
  const g = await decode(frag), signed = info.ok ? await signGreeting(g, info) : null;
  if (frag !== current) return;                        // the text changed while we were signing
  const url = new URL("view.html", location.href);
  url.hash = signed || frag;
  $("open").href = url.href;
  $("share").hidden = !signed;
  if (!signed) $("getpass").open = true;
  $("result-title").textContent = signed ? "הקישור מוכן לשליחה" : "הברכה מוכנה";
  $("open").textContent = signed ? "לראות כמו הנמען" : "לתצוגה מקדימה של המעטפה";
  if (signed) {
    $("link").value = url.href;
    $("wa").href = "https://wa.me/?text=" + encodeURIComponent("יש לך ברכה ממני: " + url.href);
  }
}

// From the button in the mail (#pass=...) or from the pasted code.
async function activate(code) {
  const info = await readPass(code, CONFIG.publicKey);
  if (!info.ok) return info;
  pass = code;
  try { localStorage.setItem(PASS_KEY, pass); } catch { info.unsaved = true; }  // works until the page is closed
  say("passnote", "");
  await renderPass();
  return info;
}

// The pass leaves the address bar before anything else happens.
async function fromMailLink() {
  if (!location.hash.startsWith("#pass=")) return;
  const code = cleanPass(location.hash.slice(6));
  history.replaceState(null, "", location.pathname + location.search);
  const info = await activate(code);
  if (info.ok) {
    let draft = "";
    try { draft = localStorage.getItem(DRAFT_KEY) || ""; } catch { /* storage blocked */ }
    $("nodraft").hidden = !!draft;
    $("activated").hidden = false;
    $("activated").scrollIntoView({ block: "nearest" });
  } else {                     // never an error screen: the field to paste into, and why it is needed
    $("getpass").open = true;
    say("passnote", info.expired ? "תוקף הקוד הזה הסתיים ב-" + dayText(info.expires) + "." : "לא הצלחנו לקרוא את הקוד מהקישור. אפשר להעתיק אותו מהמייל ולהדביק כאן.");
    $("getpass").scrollIntoView({ block: "nearest" });
  }
}

async function finish(g) {
  const frag = await encode(g);
  const back = frag && await decode(frag);                      // prove the link opens before showing it
  if (!back) return fail("לא הצלחנו ליצור קישור מהטקסט הזה. נסו לקצר או להסיר תווים מיוחדים.", "msg");
  try { localStorage.setItem(DRAFT_KEY, frag); } catch { return fail("הדפדפן חוסם שמירה במכשיר, ובלי זה אי אפשר להציג את הברכה. נסו בחלון רגיל, לא בגלישה פרטית."); }
  current = frag;
  status.textContent = "";
  status.classList.remove("err");
  await renderPass();
  result.hidden = false;
  return true;
}

form.addEventListener("input", onEdit);
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  result.hidden = true;
  const g = read();
  if (!g.to.trim()) return fail("חסר שם: למי הברכה?", "to");
  if (!g.msg.trim()) return fail("חסרה הברכה עצמה.", "msg");
  if ([...g.msg.trim()].length > LIMITS.msg) return fail("הברכה ארוכה מדי. אפשר עד " + LIMITS.msg + " תווים.", "msg");
  if (await finish(g)) result.scrollIntoView({ block: "nearest" });
});

$("activate").addEventListener("click", async () => {
  const info = await activate(cleanPass($("code").value));
  if (info.expired) return say("passnote", "תוקף הקוד הזה הסתיים ב-" + dayText(info.expires) + ".", true);
  if (!info.ok) return say("passnote", "הקוד לא זוהה. העתיקו מהמייל את כל הקוד, מההתחלה ועד הסוף.", true);
  $("code").value = "";
  (current ? result : $("passok")).scrollIntoView({ block: "nearest" });
});

$("forget").addEventListener("click", async () => {
  pass = "";
  try { localStorage.removeItem(PASS_KEY); } catch { /* nothing kept */ }
  $("activated").hidden = true;
  say("passnote", "");
  await renderPass();
});

$("copy").addEventListener("click", async () => {
  const el = $("link");
  try { await navigator.clipboard.writeText(el.value); say("copied", "הקישור הועתק."); }
  catch { el.focus(); el.select(); say("copied", "ההעתקה האוטומטית נחסמה. הקישור מסומן: אפשר להעתיק ידנית.", true); }
});

applyPay(document, CONFIG.payUrl);

addEventListener("hashchange", fromMailLink);

(async () => {                      // coming back after paying: the greeting is still there
  await fromMailLink();
  let saved = null;
  try { saved = await decode(localStorage.getItem(DRAFT_KEY) || ""); } catch { /* storage blocked */ }
  if (saved && !$("to").value && !$("msg").value) {
    form.elements.t.value = saved.t;
    $("to").value = saved.to;
    $("from").value = saved.from;
    $("msg").value = saved.msg;
    render();
    await finish(saved);
  } else {
    await renderPass();
  }
})();
render();
