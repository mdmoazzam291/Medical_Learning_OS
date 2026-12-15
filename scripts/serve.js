import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { handleAdminMcpHttp, protectedResourceMetadata } from '../src/server/admin-mcp.js';
import { publicFileSet } from './public-surface.js';

const root = new URL('../', import.meta.url);
const types = { xml: 'application/xml', txt: 'text/plain', html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', png: 'image/png', json: 'application/json', woff2: 'font/woff2' };

const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};

const pageCsp = "default-src 'self'; script-src 'self' https://js.sentry-cdn.com https://browser.sentry-cdn.com https://static.cloudflareinsights.com; style-src 'self'; img-src 'self' blob: https://iyapppmeieqhflnzslao.supabase.co; connect-src 'self' https://iyapppmeieqhflnzslao.supabase.co https://api.medretica.com https://o4512152153751552.ingest.us.sentry.io https://cloudflareinsights.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";

// Unknown addresses get a page, not a bare body: with nosniff and no Content-Type the
// browser downloaded "Not found" as a file. No inline styles or scripts, so pageCsp holds.
const notFoundPage = '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex">' +
  '<title>Page not found · Medretica</title><link rel="icon" href="/web/favicon.svg?v=medretica-2" type="image/svg+xml">' +
  '<link rel="stylesheet" href="/web/styles.css"><link rel="stylesheet" href="/web/navigation.css"><link rel="stylesheet" href="/web/public-policies.css"><link rel="stylesheet" href="/web/ui-foundation.css"></head>' +
  '<body class="policy-document not-found-page"><header class="policy-header"><a class="policy-brand" href="/" aria-label="Medretica Home"><span class="mlos-brand-mark" aria-hidden="true"></span><span class="policy-brand-copy">Medretica</span></a></header>' +
  '<main id="main" class="policy-main"><h1>Page not found</h1><p class="policy-lede">This address does not match a Medretica page. It may have been mistyped or moved.</p>' +
  '<p><a href="/">Go to Home</a> · <a href="/web/library.html?view=questions">Search questions</a> · <a href="/web/help.html">Help</a></p></main></body></html>';

const server = createServer(async (req, res) => {
  Object.entries(securityHeaders).forEach(([key, value]) => res.setHeader(key, value));
  try {
    const pathname = new URL(req.url, 'http://localhost').pathname;

    if (pathname === '/healthz' || pathname === '/readyz') {
      if (!['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(405, { Allow: 'GET, HEAD' });
        return res.end();
      }
      const payload = JSON.stringify({
        status: 'ok',
        service: 'medical-learning-os',
        check: pathname === '/healthz' ? 'health' : 'ready'
      });
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      });
      return res.end(req.method === 'HEAD' ? undefined : payload);
    }

    if (pathname === '/.well-known/oauth-protected-resource') {
      if (!['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(405, { Allow: 'GET, HEAD' });
        return res.end();
      }
      const payload = JSON.stringify(protectedResourceMetadata());
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...securityHeaders
      });
      return res.end(req.method === 'HEAD' ? undefined : payload);
    }

    if (pathname === '/mcp' || pathname === '/mcp-readonly') {
      return handleAdminMcpHttp(req, res, {
        readOnlyMode: pathname === '/mcp-readonly'
      });
    }

    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      return res.end();
    }
    const path = pathname === '/'
      ? 'web/index.html'
      : pathname === '/oauth/consent'
        ? 'web/oauth-consent.html'
        : pathname.slice(1);
    if (!publicFileSet.has(path)) {
      res.writeHead(404, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        ...securityHeaders,
        'Content-Security-Policy': pageCsp
      });
      return res.end(req.method === 'HEAD' ? undefined : notFoundPage);
    }
    const data = await readFile(fileURLToPath(new URL(path, root)));
    res.writeHead(200, {
      'Content-Type': path.endsWith('.woff2') ? types.woff2 : `${types[path.split('.').pop()]}; charset=utf-8`,
      'Cache-Control': 'no-store',
      ...securityHeaders,
      'Content-Security-Policy': pageCsp
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch {
    if (res.headersSent) return res.destroy();
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...securityHeaders });
    res.end('Unable to serve application');
  }
});

server.requestTimeout = 30_000;
server.headersTimeout = 35_000;
server.keepAliveTimeout = 5_000;

const host = process.env.MLOS_HOST || '127.0.0.1';
const port = Number(process.env.PORT || 3000);

server.listen(port, host, () => {
  console.log(`Medical Learning OS: http://${host}:${server.address().port}`);
});

let shuttingDown = false;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
