// The copy buttons on the ready-made greeting pages. Nothing is sent anywhere.
const status = document.getElementById("copystatus");

for (const button of document.querySelectorAll("[data-copy]")) {
  let timer = 0;
  button.addEventListener("click", async () => {
    const el = document.getElementById(button.getAttribute("data-copy"));
    let done = true;
    try {
      await navigator.clipboard.writeText(el.textContent);
    } catch {                       // blocked: leave the text selected, to copy by hand
      done = false;
      const range = document.createRange();
      range.selectNodeContents(el);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }
    button.textContent = done ? "הועתק" : "הטקסט מסומן";
    status.textContent = done ? "הברכה הועתקה." : "ההעתקה האוטומטית נחסמה. הטקסט מסומן ואפשר להעתיק ידנית.";
    clearTimeout(timer);
    timer = setTimeout(() => { button.textContent = "העתקה"; }, 2500);
  });
}
