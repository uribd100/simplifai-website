// Thin portal adapter. Without the CrazyGames SDK every call is a no-op and the game runs standalone.
// The SDK script is NOT bundled: see the commented <script> line in index.html.

// false for Basic Launch (ads are not available there, and a rewarded button must never do nothing).
export const ADS_ENABLED = false;
export const MIDGAME_MIN_GAP = 180; // seconds; "the usual midgame ad request interval is 3 minutes"

const noop = {
  name: 'none', ads: false, store: null,
  gameplayStart() {}, gameplayStop() {}, happytime() {},
  muted() { return false; }, onMute() {},
  requestAd(_type, cb) { cb.error(); },
};

export async function createPortal(win, { adsEnabled = ADS_ENABLED, timeout = 2500 } = {}) {
  const sdk = win.CrazyGames && win.CrazyGames.SDK;
  if (!sdk) return noop;
  try {
    await Promise.race([sdk.init(), new Promise((_, no) => setTimeout(() => no(new Error('sdk timeout')), timeout))]);
    if (sdk.environment === 'disabled') return noop;
  } catch { return noop; }
  const safe = (fn) => () => { try { fn(); } catch { /* portal errors never break the game */ } };
  return {
    name: 'crazygames',
    ads: adsEnabled,
    store: sdk.data || null,
    gameplayStart: safe(() => sdk.game.gameplayStart()),
    gameplayStop: safe(() => sdk.game.gameplayStop()),
    happytime: safe(() => sdk.game.happytime()),
    // the portal's own mute switch: the game must go silent when it is on
    muted() { try { return !!(sdk.game.settings && sdk.game.settings.muteAudio); } catch { return false; } },
    onMute(cb) { try { sdk.game.addSettingsChangeListener((st) => cb(!!(st && st.muteAudio))); } catch { /* older SDK */ } },
    requestAd(type, cb) {
      if (!adsEnabled) { cb.error(); return; }
      try {
        sdk.ad.requestAd(type, { adStarted: () => cb.started(), adFinished: () => cb.finished(), adError: () => cb.error() });
      } catch { cb.error(); }
    },
  };
}
