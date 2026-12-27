// Fills a card element from greeting data. Text goes in through textContent only.
export const THEME_TEXT = {
  birthday: { name: "יום הולדת", kicker: "יום הולדת שמח", seal: "מחכה לך ברכה ליום ההולדת" },
  mazaltov: { name: "מזל טוב", kicker: "מזל טוב", seal: "מחכה לך ברכת מזל טוב" },
  thanks: { name: "תודה", kicker: "תודה מכל הלב", seal: "מחכה לך מכתב תודה" },
};

export function fillCard(card, g, placeholder) {
  const q = (s) => card.querySelector(s);
  const t = THEME_TEXT[g.t] || THEME_TEXT.birthday;
  card.dataset.theme = g.t;
  q(".kicker").textContent = t.kicker;
  const to = q("h2"), msg = q(".msg");
  to.textContent = g.to || (placeholder ? placeholder.to : "");
  to.classList.toggle("empty", !g.to);
  msg.textContent = g.msg || (placeholder ? placeholder.msg : "");
  msg.classList.toggle("empty", !g.msg);
  msg.classList.toggle("long", [...(g.msg || "")].length > 220);
  q(".from").textContent = g.from || "";
}
