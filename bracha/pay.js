// The buy buttons. With no payment page they stay disabled, say "בקרוב" and the draft strip stays.
export function applyPay(doc, payUrl) {
  const live = /^https:\/\//.test(payUrl || "");
  for (const a of doc.querySelectorAll("[data-buy]")) {
    if (live) { a.setAttribute("href", payUrl); a.removeAttribute("aria-disabled"); a.textContent = a.getAttribute("data-buy"); }
    else { a.removeAttribute("href"); a.setAttribute("aria-disabled", "true"); a.textContent = "בקרוב"; }
  }
  for (const s of doc.querySelectorAll("[data-draft]")) s.hidden = live;
}
