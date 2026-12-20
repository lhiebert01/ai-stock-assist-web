/*
 * Zero-to-One Challenge referral code (WO-PIGENAI-ZERO-TO-ONE-001 §3).
 *
 * On any page load with ?ref=CODE (4 to 12 letters/digits), store CODE upper-cased in a
 * first-party cookie `z1_ref` for 30 days. The cookie holds the code only. The checkout
 * endpoint (api/create-checkout-session.ts) reads it and puts challenge_ref on the Stripe
 * Checkout Session. When the code is first seen, report one fire-and-forget visit to
 * pigenai.com. Anything else (no ref, invalid ref, any error) does nothing at all.
 *
 * Loaded with `defer` by index.html (SPA) and every static blog page (scripts/build-blog.mjs).
 */
(function () {
  try {
    var raw = new URLSearchParams(window.location.search).get('ref');
    if (!raw || !/^[A-Za-z0-9]{4,12}$/.test(raw)) return;
    var code = raw.toUpperCase();
    var found = /(?:^|;\s*)z1_ref=([^;]*)/.exec(document.cookie);
    var current = found ? found[1] : null;
    document.cookie =
      'z1_ref=' + code + '; Max-Age=2592000; Path=/; SameSite=Lax' +
      (window.location.protocol === 'https:' ? '; Secure' : '');
    if (current === code) return;
    var url = 'https://pigenai.com/api/challenge/visit';
    var body = JSON.stringify({ code: code, app: 'aistockassist' });
    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon(url, new Blob([body], { type: 'text/plain' }));
      } else {
        fetch(url, { method: 'POST', mode: 'no-cors', keepalive: true, body: body }).catch(function () {});
      }
    } catch (e) {
      /* the visit report is best-effort only */
    }
  } catch (e) {
    /* never affect the page */
  }
})();
