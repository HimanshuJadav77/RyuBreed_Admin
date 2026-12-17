/**
 * Shared Cloudflare Pages Function proxy helper.
 * Forwards /api/*, /auth/*, /health, and /public/* requests to the Express
 * backend configured in Cloudflare Pages env var `ADMIN_BACKEND_URL`,
 * keeping Express 100% intact while serving the React SPA from Pages CDN.
 */
export async function proxyToExpress(context) {
  const { request, env } = context;
  const backendBase = String(env?.ADMIN_BACKEND_URL || '').trim().replace(/\/+$/, '');

  if (!backendBase) {
    return new Response(
      JSON.stringify({
        success: false,
        error:
          'ADMIN_BACKEND_URL is not configured in Cloudflare Pages environment variables.',
      }),
      {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }

  const incomingUrl = new URL(request.url);
  const targetUrl = new URL(incomingUrl.pathname + incomingUrl.search, backendBase);

  const headers = new Headers(request.headers);
  headers.set('x-forwarded-host', incomingUrl.host);
  headers.set('x-forwarded-proto', incomingUrl.protocol.replace(':', ''));
  headers.delete('host');

  const init = {
    method: request.method,
    headers,
    redirect: 'manual',
  };

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = request.body;
  }

  try {
    const upstream = await fetch(targetUrl.toString(), init);
    const respHeaders = new Headers(upstream.headers);

    // Ensure session cookies set by Express bind to the Pages origin
    if (typeof respHeaders.getSetCookie === 'function') {
      const cookies = respHeaders.getSetCookie();
      if (cookies.length > 0) {
        respHeaders.delete('set-cookie');
        for (const c of cookies) {
          respHeaders.append(
            'set-cookie',
            c.replace(/;\s*Domain=[^;]+/gi, '')
          );
        }
      }
    }

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: respHeaders,
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        success: false,
        error: `Upstream Express backend unreachable: ${err?.message || err}`,
      }),
      {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
}
