const DEFAULT_ORIGIN = 'https://medical-learning-os-preview.onrender.com';

function originUrlFor(request, env = {}) {
  const incoming = new URL(request.url);
  const origin = new URL(env.ORIGIN_BASE_URL || DEFAULT_ORIGIN);

  if (origin.protocol !== 'https:') {
    throw new Error('origin_must_use_https');
  }

  if (origin.host === incoming.host) {
    throw new Error('origin_must_not_point_to_edge');
  }

  origin.pathname = incoming.pathname;
  origin.search = incoming.search;
  origin.hash = '';
  return origin;
}

function edgeHealth(env = {}, method = 'GET') {
  const origin = new URL(env.ORIGIN_BASE_URL || DEFAULT_ORIGIN);
  const body = method === 'HEAD' ? null : JSON.stringify({
    ok: true,
    service: 'medical-learning-os-edge',
    origin: origin.host
  });
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-MLOS-Edge': 'cloudflare'
    }
  });
}

const ERROR_CSP = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

function unavailableResponse(reason = 'origin-unreachable') {
  return new Response(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Medical Learning OS · Temporarily unavailable</title>
  <style>
    body{font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;margin:0;min-height:100vh;display:grid;place-items:center;background:#f7faf8;color:#13251d}
    main{max-width:34rem;padding:2rem}
    h1{font-size:1.8rem;margin:0 0 .75rem}
    p{line-height:1.6;color:#526158}
  </style>
</head>
<body><main><h1>Medical Learning OS is temporarily unavailable.</h1><p>The edge gateway is online, but the application origin could not be reached. Please retry shortly.</p></main></body>
</html>`, {
    status: 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': ERROR_CSP,
      'X-Content-Type-Options': 'nosniff',
      'X-MLOS-Edge': 'cloudflare',
      'X-MLOS-Edge-Reason': reason
    }
  });
}

function isProxiedHttps(request) {
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  if (forwardedProto === 'https') return true;
  const cfVisitor = request.headers.get('cf-visitor');
  if (cfVisitor) {
    try {
      if (JSON.parse(cfVisitor)?.scheme === 'https') return true;
    } catch { /* Ignore malformed proxy header. */ }
  }
  return false;
}

export default {
  async fetch(request, env) {
    const incoming = new URL(request.url);
    const isLocalHost = ['localhost', '127.0.0.1', '[::1]'].includes(incoming.hostname);

    if (incoming.protocol === 'http:' && !isLocalHost && !isProxiedHttps(request)) {
      incoming.protocol = 'https:';
      return new Response(null, {
        status: 308,
        headers: {
          Location: incoming.href,
          'X-MLOS-Edge': 'cloudflare'
        }
      });
    }

    if ((request.method === 'GET' || request.method === 'HEAD') && incoming.pathname === '/__edge-health') {
      return edgeHealth(env, request.method);
    }

    let upstreamUrl;
    try {
      upstreamUrl = originUrlFor(request, env);
    } catch (error) {
      // A deploy-time misconfiguration, not an outage: log it and say so in a header.
      console.error('edge_origin_config_error', error?.message);
      return unavailableResponse('origin-config');
    }

    try {
      const upstreamRequest = new Request(upstreamUrl, request);
      const response = await fetch(upstreamRequest);
      const headers = new Headers(response.headers);
      headers.set('X-MLOS-Edge', 'cloudflare');
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers
      });
    } catch {
      return unavailableResponse();
    }
  }
};
