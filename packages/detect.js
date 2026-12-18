// detect.js
// Sits on top of tracking.bundle.js (which exposes window.TrackingLib).
// Decides whether the user pasted a tracking NUMBER or a URL, and resolves
// it to a final link. Order matters: tracking-number detection runs FIRST
// (its patterns are strict and anchored), URL detection is the fallback.

(function () {
  const { getTracking } = window.TrackingLib;

  // Fallback tracking URLs for carriers whose dataset entry has a null
  // trackingUrl (e.g. the generic S10 international standard). Keyed by
  // courier code returned by the library.
  const FALLBACK_URLS = {
    // S10 numbers ending in "US" are USPS inbound international; route to USPS.
    usps: 'https://tools.usps.com/go/TrackConfirmAction?tLabels=%s',
  };

  // Is this string a URL? Called ONLY after tracking detection has failed.
  // Deliberately does not require a scheme — users paste "usps.com/track..."
  // Requires a real dot-separated host + 2+ char TLD, then /, ?, # or end,
  // and no whitespace anywhere.
  function looksLikeUrl(s) {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return true; // already has scheme
    return !/\s/.test(s) && /^([a-z0-9-]+\.)+[a-z]{2,}(\/|\?|#|$)/i.test(s);
  }

  function ensureScheme(s) {
    return /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : 'https://' + s;
  }

  // Main entry. Returns one of:
  //   { type: 'tracking', carrier, name, url }
  //   { type: 'url', url }
  //   { type: 'unknown' }
  function resolveInput(raw) {
    const s = (raw || '').trim();
    if (!s) return { type: 'unknown' };

    // 1. Tracking number? (strict patterns + check digits via the library)
    const t = getTracking(s);
    if (t) {
      let urlTemplate = t.trackingUrl;
      if (!urlTemplate && t.courier && FALLBACK_URLS[t.courier.code]) {
        urlTemplate = FALLBACK_URLS[t.courier.code];
      }
      // Some entries (generic S10 not ending in a known country) have no URL.
      const url = urlTemplate
        ? urlTemplate.replace('%s', encodeURIComponent(s))
        : null;
      return {
        type: 'tracking',
        carrier: t.courier ? t.courier.name : t.name,
        name: t.name,
        url, // may be null — caller should handle (treat as unknown link)
        number: s,
      };
    }

    // 2. URL fallback (no scheme required)
    if (looksLikeUrl(s)) {
      return { type: 'url', url: ensureScheme(s) };
    }

    // 3. Neither
    return { type: 'unknown' };
  }

  window.PackageResolver = { resolveInput, looksLikeUrl };
})();
