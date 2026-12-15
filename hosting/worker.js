/**
 * Cloudflare Worker entry for NEON DODGE.
 * Serves the static Vite build (dist/) through the ASSETS binding and adds
 * sensible cache headers: hashed assets are immutable, the HTML shell always revalidates.
 */
export default {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request);
    if (request.method !== 'GET' || response.status !== 200) return response;

    const url = new URL(request.url);
    const headers = new Headers(response.headers);
    if (url.pathname.startsWith('/assets/')) {
      headers.set('cache-control', 'public, max-age=31536000, immutable');
    } else if (url.pathname === '/' || url.pathname.endsWith('.html')) {
      headers.set('cache-control', 'public, max-age=0, must-revalidate');
    }
    headers.set('x-content-type-options', 'nosniff');
    headers.set('referrer-policy', 'strict-origin-when-cross-origin');
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
};
