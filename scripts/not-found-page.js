// Shared 404 HTML template used by scripts/serve.js and scripts/build-pages.js.
// No inline styles or scripts, so strict CSP holds.
export const notFoundPage = '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex">' +
  '<title>Page not found · Medretica</title><link rel="icon" href="/web/favicon.svg?v=medretica-2" type="image/svg+xml">' +
  '<link rel="stylesheet" href="/web/styles.css"><link rel="stylesheet" href="/web/navigation.css"><link rel="stylesheet" href="/web/public-policies.css"><link rel="stylesheet" href="/web/ui-foundation.css"></head>' +
  '<body class="policy-document not-found-page"><header class="policy-header"><a class="policy-brand" href="/" aria-label="Medretica Home"><span class="mlos-brand-mark" aria-hidden="true"></span><span class="policy-brand-copy">Medretica</span></a></header>' +
  '<main id="main" class="policy-main"><h1>Page not found</h1><p class="policy-lede">This address does not match a Medretica page. It may have been mistyped or moved.</p>' +
  '<p><a href="/">Go to Home</a> · <a href="/web/library.html?view=questions">Search questions</a> · <a href="/web/help.html">Help</a></p></main></body></html>';
