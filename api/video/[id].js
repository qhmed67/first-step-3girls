/**
 * Same-origin Drive media proxy (Vercel Node function, no framework).
 *
 * Drive refuses direct playback two ways: the API alt=media endpoint
 * answers 403 "automated queries" for browser-keyed traffic, and the
 * download endpoint serves Content-Disposition: attachment, which no
 * browser plays inside a <video> element. This function fetches the
 * public file from Drive, forwards Range requests (so Plyr can seek)
 * and returns the bytes inline. The Drive API key never reaches the
 * client: it lives here as a server env var.
 */
const FILE_ID_RE = /^[A-Za-z0-9_-]{10,64}$/
const MAX_RANGE_BYTES = 64 * 1024 * 1024

/** Drive's public thumbnail endpoint serves a video frame as JPEG. */
function posterUrl(id) {
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w1080`
}

const MIME_BY_EXT = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
}

function resolveMime(contentType, id) {
  const type = String(contentType || '').split(';')[0].trim().toLowerCase()
  if (type.startsWith('video/') || type === 'application/octet-stream') {
    // Drive sometimes labels attachment downloads generically; keep the
    // concrete type when upstream provides one.
    if (type.startsWith('video/')) return type
    return MIME_BY_EXT.mp4
  }
  if (type.startsWith('audio/')) return type
  // Unknown upstream type: the upload path only accepts mp4/mov/webm,
  // and the id alone cannot prove the codec, so refuse rather than lie.
  void id
  return ''
}

export default async function handler(req, res) {
  const raw = req.query.id
  const id = Array.isArray(raw) ? raw[0] : raw
  if (!FILE_ID_RE.test(String(id ?? ''))) {
    res.status(400).end('bad file id')
    return
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).set('Allow', 'GET, HEAD').end('method not allowed')
    return
  }
  if (req.query.poster !== undefined) {
    let upstream
    try {
      upstream = await fetch(posterUrl(id), { redirect: 'follow' })
    } catch {
      res.status(502).end('upstream unreachable')
      return
    }
    if (!upstream.ok) {
      res.status(upstream.status === 404 ? 404 : 502).end('upstream error')
      return
    }
    const type = String(upstream.headers.get('content-type') || 'image/jpeg').split(';')[0]
    res.status(200)
    res.setHeader('Content-Type', type)
    res.setHeader('Cache-Control', 'public, max-age=86400')
    const length = upstream.headers.get('content-length')
    if (length) res.setHeader('Content-Length', length)
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    const body = Buffer.from(await upstream.arrayBuffer())
    res.end(body)
    return
  }
  const apiKey = process.env.DRIVE_API_KEY ?? process.env.GOOGLE_API_KEY ?? ''

  const headers = {}
  const range = req.headers.range
  if (range) headers.range = String(range)

  let upstream = null
  if (apiKey) {
    try {
      upstream = await fetch(
        `https://www.googleapis.com/drive/v3/files/${id}?alt=media&key=${encodeURIComponent(apiKey)}&supportsAllDrives=true`,
        { headers, redirect: 'follow' },
      )
    } catch {
      upstream = null
    }
  }
  if (!upstream || !upstream.ok) {
    // No key configured, or the API media endpoint refused (403
    // "automated queries" for keyless traffic): retry through the
    // public download endpoint, which serves the same bytes for public
    // files. Its attachment disposition is exactly what we strip below.
    try {
      upstream = await fetch(
        `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`,
        { headers, redirect: 'follow' },
      )
    } catch {
      res.status(502).end('upstream unreachable')
      return
    }
  }
  if (!upstream.ok) {
    res.status(upstream.status === 404 ? 404 : 502).end('upstream error')
    return
  }

  const mime = resolveMime(upstream.headers.get('content-type'), id)
  if (!mime) {
    res.status(415).end('unsupported media type')
    return
  }

  res.status(upstream.status)
  res.setHeader('Content-Type', mime)
  res.setHeader('Content-Disposition', 'inline')
  res.setHeader('Accept-Ranges', 'bytes')
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
  const length = upstream.headers.get('content-length')
  if (length) res.setHeader('Content-Length', length)
  const contentRange = upstream.headers.get('content-range')
  if (contentRange) res.setHeader('Content-Range', contentRange)
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  if (!upstream.body) {
    res.end()
    return
  }
  const reader = upstream.body.getReader()
  const pump = async () => {
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        res.write(Buffer.from(value))
      }
      res.end()
    } catch {
      res.destroy()
    }
  }
  pump()
}