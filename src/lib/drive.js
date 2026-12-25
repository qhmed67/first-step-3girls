/**
 * Google Drive product-video uploads, from the admin browser only.
 *
 * No OAuth secret ever lives here: the admin grants a short-lived token
 * through Google Identity Services for the drive.file scope (files this
 * app creates, nothing else). The token stays in memory, never in storage.
 * Bytes go browser -> Drive with a resumable session, never via a server.
 */
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024
// email scope only lets us show which account signed the token, so the
// admin can confirm the destination account. It is not an allowlist gate:
// the admin dashboard session is the gate, the Drive account is the
// admin's free choice in the Google popup.
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file email'
const FILES_URL = 'https://www.googleapis.com/drive/v3/files'
// Resumable sessions start at the upload endpoint; the plain files
// endpoint treats the same POST as a metadata-only create (200, no session).
const UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files'
const UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024

const EXT_FAMILY = { mp4: 'mp4', m4v: 'mp4', mov: 'mov', webm: 'webm' }
const TYPE_FAMILY = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' }
const DRIVE_ID_RE = /^[A-Za-z0-9_-]{10,64}$/

/** Only ids this app issued can go back into an embed URL or the config row. */
export function validDriveFileId(id) {
  return typeof id === 'string' && DRIVE_ID_RE.test(id)
}

/** Pixel dimensions stored on the config row: 0 means unknown (16:9 default). */
export function validVideoDimensions(width, height) {
  const dim = (v) => Number.isInteger(v) && v >= 0 && v <= 7680
  return dim(width) && dim(height)
}

/** Drive names are display text, never paths: separators and controls go. */
export function sanitizeDriveName(value, fallback = '') {
  const cleaned = String(value ?? '')
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/[/\\]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .trim()
  const cut = [...cleaned].slice(0, 80).join('').trim()
  return cut || fallback
}

function escapeQueryValue(value) {
  return value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")
}

/**
 * Video only, checked three ways: size cap, extension/type family must
 * agree, and the container signature must match. A renamed image fails
 * the signature check even with a forged video MIME type.
 */
export async function validateVideoFile(file) {
  if (!file || !file.size) return { ok: false, reason: 'empty' }
  if (file.size > MAX_VIDEO_BYTES) return { ok: false, reason: 'too_large' }
  const ext = (file.name.split('.').pop() || '').toLowerCase()
  const extFamily = EXT_FAMILY[ext]
  const typeFamily = TYPE_FAMILY[file.type] || (file.type ? null : extFamily)
  if (!extFamily || !typeFamily || extFamily !== typeFamily) return { ok: false, reason: 'not_video' }

  const head = new Uint8Array(await file.slice(0, 65536).arrayBuffer())
  const ascii = (from, to) => String.fromCharCode(...head.slice(from, to))
  // ftyp is not always the first box (a free/mdat box can precede it), so
  // walk real box headers instead of trusting fixed offsets or payload text.
  const hasFtypBox = () => {
    let offset = 0
    for (let i = 0; i < 16 && offset + 8 <= head.length; i++) {
      if (ascii(offset + 4, offset + 8) === 'ftyp') return true
      const size = ((head[offset] << 24) | (head[offset + 1] << 16) | (head[offset + 2] << 8) | head[offset + 3]) >>> 0
      if (size < 8) return false
      offset += size
    }
    return false
  }
  const signatureOk = extFamily === 'webm'
    ? head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3
    : hasFtypBox()
  if (!signatureOk) return { ok: false, reason: 'bad_signature' }
  return { ok: true }
}

function loadGisScript() {
  if (globalThis.google?.accounts?.oauth2) return Promise.resolve()
  const existing = document.getElementById('google-identity-script')
  if (existing) {
    return new Promise((resolve, reject) => {
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error('drive_script_failed')), { once: true })
    })
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.id = 'google-identity-script'
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.defer = true
    script.addEventListener('load', () => resolve(), { once: true })
    script.addEventListener('error', () => reject(new Error('drive_script_failed')), { once: true })
    document.head.appendChild(script)
  })
}

async function requestDriveToken(clientId) {
  await loadGisScript()
  return new Promise((resolve, reject) => {
    const client = globalThis.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      callback: (resp) => {
        if (resp?.access_token) resolve(resp.access_token)
        else reject(new Error(resp?.error || 'drive_token_failed'))
      },
      error_callback: (err) => reject(new Error(err?.type || 'drive_token_failed')),
    })
    client.requestAccessToken({ prompt: '' })
  })
}

/** Load the GIS script ahead of time, so the popup can open instantly. */
export function preloadGoogleIdentity() {
  loadGisScript().catch(() => {})
}

/**
 * Start the token request synchronously inside the file-picker handler.
 * Browsers only allow the Google popup during (or right after) a user
 * gesture, so awaiting file validation first makes Chrome block it
 * (popup_closed). Callers keep the promise and hand it to the upload.
 */
export function startDriveTokenRequest(clientId) {
  return requestDriveToken(clientId)
}

async function googleError(res, prefix) {
  let detail = ''
  try {
    const body = await res.clone().json()
    detail = body?.error?.errors?.[0]?.reason || body?.error?.status || ''
  } catch { detail = '' }
  return new Error(`${prefix}_${res.status}${detail ? `_${detail}` : ''}`)
}

async function ensureFolder(token, name, parentId, fetchImpl) {
  const auth = { Authorization: `Bearer ${token}` }
  const searchParent = parentId ?? 'root'
  const q = `name = '${escapeQueryValue(name)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false and '${searchParent}' in parents`
  const listUrl = `${FILES_URL}?spaces=drive&q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=1`
  const listRes = await fetchImpl(listUrl, { headers: auth, signal: AbortSignal.timeout(60000) })
  if (!listRes.ok) throw await googleError(listRes, 'drive_list_failed')
  const found = (await listRes.json())?.files?.find((f) => validDriveFileId(f.id))
  if (found) return found.id

  const createRes = await fetchImpl(`${FILES_URL}?fields=id,name`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {}),
    }),
    signal: AbortSignal.timeout(60000),
  })
  if (!createRes.ok) throw await googleError(createRes, 'drive_create_folder_failed')
  const created = await createRes.json()
  if (!validDriveFileId(created?.id)) throw new Error('drive_create_folder_bad_id')
  return created.id
}

async function resumeOffset(sessionUrl, size, fetchImpl) {
  const res = await fetchImpl(sessionUrl, {
    method: 'PUT',
    headers: { 'Content-Range': `bytes */${size}` },
    body: '',
    signal: AbortSignal.timeout(60000),
  })
  if (res.status === 200 || res.status === 201) {
    const created = await res.json().catch(() => null)
    return validDriveFileId(created?.id) ? { done: created.id } : {}
  }
  const range = /bytes=0-(\d+)/.exec(res.headers.get('range') ?? '')
  return range ? { offset: Number(range[1]) + 1 } : {}
}

async function uploadResumable(token, file, folderId, onProgress, fetchImpl) {
  const auth = { Authorization: `Bearer ${token}` }
  const startRes = await fetchImpl(`${UPLOAD_URL}?uploadType=resumable&fields=id,name,mimeType`, {
    method: 'POST',
    headers: {
      ...auth,
      'Content-Type': 'application/json',
      'X-Upload-Content-Type': file.type || 'application/octet-stream',
      'X-Upload-Content-Length': String(file.size),
    },
    body: JSON.stringify({ name: sanitizeDriveName(file.name, 'video'), parents: [folderId] }),
    signal: AbortSignal.timeout(60000),
  })
  if (!startRes.ok) throw await googleError(startRes, 'drive_upload_start_failed')
  const sessionUrl = startRes.headers.get('location')
  if (!sessionUrl) throw new Error('drive_upload_no_session')
  // The session URL is a capability: only ever PUT bytes to Google hosts.
  let sessionHost = ''
  try { sessionHost = new URL(sessionUrl).hostname } catch { sessionHost = '' }
  if (sessionHost !== 'www.googleapis.com' && sessionHost !== 'upload.googleapis.com') {
    throw new Error('drive_upload_bad_session')
  }

  let offset = 0
  let failures = 0
  while (offset < file.size) {
    const end = Math.min(offset + UPLOAD_CHUNK_BYTES, file.size) - 1
    let res
    try {
      res = await fetchImpl(sessionUrl, {
        method: 'PUT',
        headers: { 'Content-Range': `bytes ${offset}-${end}/${file.size}` },
        body: file.slice(offset, end + 1),
        signal: AbortSignal.timeout(600000),
      })
    } catch (err) {
      // Network drop mid-chunk: ask the session where it stopped, then resume.
      failures++
      if (failures > 3) throw err
      const resumed = await resumeOffset(sessionUrl, file.size, fetchImpl).catch(() => ({}))
      if (resumed.done) { onProgress?.(1); return resumed.done }
      if (typeof resumed.offset === 'number') offset = resumed.offset
      continue
    }
    if (res.status === 308) {
      failures = 0
      const range = /bytes=0-(\d+)/.exec(res.headers.get('range') ?? '')
      offset = range ? Number(range[1]) + 1 : end + 1
      onProgress?.(Math.min(1, offset / file.size))
      continue
    }
    if (res.status === 200 || res.status === 201) {
      const created = await res.json()
      if (!validDriveFileId(created?.id)) throw new Error('drive_upload_bad_id')
      onProgress?.(1)
      return created.id
    }
    if (res.status >= 500 && failures < 3) {
      failures++
      const resumed = await resumeOffset(sessionUrl, file.size, fetchImpl).catch(() => ({}))
      if (resumed.done) { onProgress?.(1); return resumed.done }
      if (typeof resumed.offset === 'number') offset = resumed.offset
      continue
    }
    throw await googleError(res, 'drive_upload_failed')
  }
  throw new Error('drive_upload_incomplete')
}

/**
 * Site folder -> product folder -> video. Without a product name the
 * second folder is the video base name plus the upload date, so the
 * owner can still find which product it belongs to in Drive.
 * The file is shared anyone-with-link reader: storefront visitors are
 * not signed in to Google, so an unshared file would never play.
 */
async function tokenAccountEmail(token, fetchImpl) {
  const res = await fetchImpl('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) return ''
  const info = await res.json().catch(() => null)
  return String(info?.email ?? '').trim()
}

export async function uploadProductVideo(file, { clientId, tokenPromise, siteName, productName, onProgress, fetchImpl } = {}) {
  // Re-check here, not only in the dashboard, so no caller can skip it.
  const verdict = await validateVideoFile(file)
  if (!verdict.ok) throw new Error(`invalid_video_${verdict.reason}`)
  const doFetch = fetchImpl ?? ((...args) => globalThis.fetch(...args))
  const dimensions = await probeVideoDimensions(file)
  const token = tokenPromise ? await tokenPromise : await requestDriveToken(clientId)
  const auth = { Authorization: `Bearer ${token}` }
  const accountEmail = await tokenAccountEmail(token, doFetch).catch(() => '')

  const siteFolderId = await ensureFolder(token, sanitizeDriveName(siteName) || 'Monly', null, doFetch)
  const productFolderName = sanitizeDriveName(productName) || sanitizeDriveName(
    `${String(file.name).replace(/\.[^.]*$/, '')}-${new Date().toISOString().slice(0, 10)}`,
    'video',
  )
  const productFolderId = await ensureFolder(token, productFolderName, siteFolderId, doFetch)
  const id = await uploadResumable(token, file, productFolderId, onProgress, doFetch)

  let shared = false
  try {
    const shareRes = await doFetch(`${FILES_URL}/${id}/permissions`, {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'reader', type: 'anyone' }),
    })
    shared = shareRes.status === 200 || shareRes.status === 201
  } catch { shared = false }
  return { id, shared, accountEmail, width: dimensions.width, height: dimensions.height }
}

/**
 * Direct media URLs for our own player (never the Drive iframe page),
 * in priority order. First is the same-origin /api/video proxy
 * (api/video/[id].js): it strips the Content-Disposition: attachment
 * Drive sends, which no browser plays in a <video> element, and hides
 * the API key server-side. Second is the browser-keyed Drive API media
 * endpoint, kept only as a last resort: it answers 403 "automated
 * queries" for browser traffic, which Chrome blocks with ORB. The lh3
 * address for a video file serves a JPEG poster frame instead, so it
 * is poster-only.
 */
export function driveMediaUrls(id, apiKey) {
  if (!validDriveFileId(id)) return []
  const urls = [`/api/video/${id}`]
  const key = String(apiKey ?? '').trim()
  if (key) {
    urls.push(`https://www.googleapis.com/drive/v3/files/${id}?alt=media&key=${encodeURIComponent(key)}&supportsAllDrives=true`)
  }
  return urls
}

/** Drive's own preview player URL; only a fallback when no proxy is set. */
export function driveEmbedUrl(id) {
  return validDriveFileId(id) ? `https://drive.google.com/file/d/${id}/preview` : ''
}

/** First-frame poster for a Drive video; its pixels carry the video shape. */
export function drivePosterUrl(id) {
  return validDriveFileId(id) ? `https://lh3.googleusercontent.com/d/${id}` : ''
}

/** Read real pixel dimensions from the local file before uploading. */
export async function probeVideoDimensions(file) {
  if (typeof document === 'undefined' || !file) return { width: 0, height: 0 }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    const done = (width, height) => { URL.revokeObjectURL(url); resolve({ width, height }) }
    const timer = setTimeout(() => done(0, 0), 10000)
    video.preload = 'metadata'
    video.muted = true
    video.onloadedmetadata = () => { clearTimeout(timer); done(video.videoWidth || 0, video.videoHeight || 0) }
    video.onerror = () => { clearTimeout(timer); done(0, 0) }
    video.src = url
  })
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/

export function validYouTubeId(id) {
  return typeof id === 'string' && YOUTUBE_ID_RE.test(id)
}

/** Accept watch/shorts/embed/live/youtu.be links or a bare 11-char id. */
export function parseYouTubeId(input) {
  const raw = String(input ?? '').trim()
  if (validYouTubeId(raw)) return raw
  let url
  try { url = new URL(raw) } catch { return '' }
  const host = url.hostname.replace(/^www\.|^m\./, '')
  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0] ?? ''
    return validYouTubeId(id) ? id : ''
  }
  if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') return ''
  const parts = url.pathname.split('/').filter(Boolean)
  if (parts[0] === 'watch') {
    const id = url.searchParams.get('v') ?? ''
    return validYouTubeId(id) ? id : ''
  }
  if (['shorts', 'embed', 'live', 'v'].includes(parts[0])) {
    const id = parts[1] ?? ''
    return validYouTubeId(id) ? id : ''
  }
  return ''
}

export function youtubeEmbedUrl(id) {
  return validYouTubeId(id) ? `https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1` : ''
}
