// One place for everything that changes at launch. With publicKey null the source is not live:
// no pass can be verified. tools/build.py puts the TEST public key (demo/TEST-ONLY.json) into the
// staged copy only, and refuses to stage a payment page together with the test key.
export const CONFIG = {
  price: "15 ₪",
  payUrl: "https://pay.grow.link/OTk3NTQ~7cb8f6e77e11ec8f96576265de73a731-NDUyNDYxNg",        // the fixed Grow payment page; empty = the buy button stays disabled ("בקרוב")
  publicKey: {"kty":"RSA","n":"zh-m6xhr0yX9jm0cfE67ek_BWQWlDI7zWp0Hs9X9QLBbP76L2sHUwkco-nV9zXDSslVA6t3lxdO7Uxl4qJwpRXh3ExhGy3hLNEtXQq4pzHB7kkAkNMB6HkyATrWvMuTz9pkHc9qJU-Z34MkDKiR64fQzx8J9qsWIOkLIidufsFg6UXhXMnMn-uX3JIztcUl1dXAyYfgCFCkZgiV8dcg-Cpsrh0Xo2zd1RqIjyp18VxEV1WZVHU9h5Duj7wDFD0LDOIwA0GDvlQv4cRHuJCSZqmcD3u6DM3KHe5snc9MCNoBae8hNMNk8IC0blpKsmZb_SI0_Fr9LDtIA11vLpVjelQ","e":"AQAB"},   // RSA-2048 public key as JWK; printed by tools/make_key.mjs
  // The three sample greetings on the landing page. They open for anyone without a pass, so no pass
  // ever appears in a public link. Only these exact texts are open.
  demos: [
    { t: "birthday", to: "נועה", from: "סבתא רחל", msg: "מזל טוב ליום ההולדת!\nשתהיה שנה של בריאות, צחוק והרבה סיבות לחגוג.\nאיזה כיף שנולדת." },
    { t: "mazaltov", to: "משפחת לוי", from: "השכנים מקומה 3", msg: "מזל טוב! איזו בשורה משמחת.\nשיהיה בשעה טובה, ורק נחת ואושר בבית." },
    { t: "thanks", to: "מיכל", from: "כיתה ב׳ 2", msg: "תודה על שנה של סבלנות, חיוך בכל בוקר ואוזן קשבת.\nזה ממש לא מובן מאליו." },
  ],
};
