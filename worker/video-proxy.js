/**
 * Drive video proxy: serves a public Drive file as inline media so the
 * shop's own <video> player can play and seek it. Drive's direct media
 * response carries Content-Disposition: attachment, which browsers
 * refuse to play in a media element.
 *
 * Deploy (Cloudflare Workers dashboard, paste this file as-is):
 *   - Secret/env var GOOGLE_API_KEY: a Google Cloud API key restricted
 *     to the Drive API and to referrers of the shop domains.
 *   - Route/manual deploy gives you https://<name>.<account>.workers.dev
 *     Put that origin into VITE_VIDEO_PROXY_URL in Vercel.
 * Requests: GET|HEAD /<driveFileId>    (Range header forwarded upstream)
 */
const FILE_ID_RE = /^[A-Za-z0-9_-]{10,64}$/

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const id = url.pathname.split('/').filter(Boolean)[0] ?? ''
    if (!FILE_ID_RE.test(id)) return new Response('bad file id', { status: 400 })
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('method not allowed', { status: 405 })
    }
    if (!env.GOOGLE_API_KEY) return new Response('proxy not configured', { status: 503 })

    const range = request.headers.get('range')
    const upstream = await fetch(
      `https://www.googleapis.com/drive/v3/files/${id}?alt=media&key=${env.GOOGLE_API_KEY}&supportsAllDrives=true`,
      { headers: range ? { Range: range } : {}, redirect: 'follow' },
    )
    if (!upstream.ok) return new Response('upstream error', { status: upstream.status })

    const headers = new Headers(upstream.headers)
    headers.delete('content-disposition')
    headers.set('content-disposition', 'inline')
    headers.set('access-control-allow-origin', '*')
    return new Response(request.method === 'HEAD' ? null : upstream.body, {
      status: upstream.status,
      headers,
    })
  },
}
