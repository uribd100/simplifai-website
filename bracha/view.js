import { access, DRAFT_KEY } from "./codec.js";
import { CONFIG } from "./config.js";
import { fillCard, THEME_TEXT } from "./card.js";

const $ = (id) => document.getElementById(id);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
let shown = 0, timer = 0;

function draftOnThisDevice() {
  try { return localStorage.getItem(DRAFT_KEY) || ""; } catch { return ""; }
}

function reveal() {
  clearTimeout(timer);
  if (!$("card").hidden) return;
  $("closed").hidden = true;
  $("card").hidden = false;
  $("after").hidden = false;
  $("card").focus({ preventScroll: true });
  scrollTo(0, 0);
}

async function show() {
  const mine = ++shown;
  clearTimeout(timer);
  for (const id of ["closed", "card", "after", "broken", "locked", "ribbon", "demo"]) $(id).hidden = true;
  $("seal").classList.remove("opening");
  const { state, g } = await access(location.hash, { draft: draftOnThisDevice(), publicKey: CONFIG.publicKey, demos: CONFIG.demos });
  if (mine !== shown) return;
  if (state === "broken" || state === "locked") { document.body.dataset.theme = "plain"; $(state).hidden = false; return; }
  document.body.dataset.theme = g.t;
  $("seal").dataset.theme = g.t;
  fillCard($("card"), g);
  $("seal-title").textContent = g.to;
  $("seal").querySelector(".env-letter-motif").dataset.name = g.to;
  $("seal-sub").textContent = THEME_TEXT[g.t].seal + (g.from ? " מאת " + g.from : "");
  document.title = THEME_TEXT[g.t].seal;
  $("ribbon").hidden = state !== "preview";
  $("demo").hidden = state !== "demo";
  $("closed").hidden = false;
}

$("seal").addEventListener("click", () => {
  if (calm) return reveal();
  $("seal").classList.add("opening");
  timer = setTimeout(reveal, 2100);        // the length of the CSS opening in styles.css
});
addEventListener("hashchange", show);
show();
