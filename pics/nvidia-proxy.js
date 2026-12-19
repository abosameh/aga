GO TO  Workers & Pages > Create Worker NAME IT AHAHOSPITAL > paste this" 
// Then in ocr.html settings: Provider = NVIDIA, CORS Proxy = https://<your-worker>.workers.dev/?url=
const ALLOWED_HOSTS = new Set([
  'integrate.api.nvidia.com',
  'api.openai.com',
  'generativelanguage.googleapis.com'
]);

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Goog-Api-Key'
};

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }
    const target = new URL(request.url).searchParams.get('url');
    if (!target) {
      return Response.json({ error: 'Usage: ?url=<encoded target URL>' }, { headers: CORS });
    }
    let url;
    try {
      url = new URL(target);
    } catch (_) {
      return Response.json({ error: 'Invalid url parameter' }, { status: 400, headers: CORS });
    }
    if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.hostname)) {
      return Response.json({ error: 'Host not allowed: ' + url.hostname }, { status: 403, headers: CORS });
    }
    const headers = new Headers(request.headers);
    headers.delete('host');
    headers.delete('origin');
    const init = { method: request.method, headers, redirect: 'follow' };
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      init.body = await request.arrayBuffer();
    }
    const upstream = await fetch(url.toString(), init);
    const respHeaders = new Headers(upstream.headers);
    Object.entries(CORS).forEach(([k, v]) => respHeaders.set(k, v));
    return new Response(upstream.body, { status: upstream.status, headers: respHeaders });
  }
};
" -----> Deploy.
