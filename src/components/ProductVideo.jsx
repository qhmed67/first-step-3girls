import { useEffect, useRef, useState } from 'react'
import 'plyr/dist/plyr.css'
import { driveEmbedUrl, driveMediaUrls, youtubeEmbedUrl, validVideoDimensions } from '../lib/drive'

const DRIVE_API_KEY = import.meta.env.VITE_GOOGLE_DRIVE_API_KEY ?? ''
// Same-origin media proxy (api/video/[id].js). The lh3 poster frame is
// unreliable in Chrome (ORB can block it), so the player uses the proxy
// for both the video and its poster frame.
const PROXY_BASE = '/api/video'

/**
 * Product video in every shape the source can be: a Drive file plays in
 * our own responsive player through the same-origin /api/video proxy
 * (api/video/[id].js on Vercel, which strips Drive's attachment
 * disposition and hides the API key), a YouTube id in the nocookie
 * embed. The box follows the stored pixel dimensions, so portrait
 * clips (Shorts) stay portrait.
 *
 * Source order: the same-origin proxy, then the browser-keyed Drive
 * API media URL when no proxy is deployed. When Drive refuses media
 * entirely (403 / ORB), the Drive preview iframe is the fallback in
 * the same box.
 * Files saved before dimensions were stored take their shape from the
 * poster frame's pixels.
 */
export default function ProductVideo({ fileId = '', youtubeId = '', width = 0, height = 0, title = '', fit = 'contain', preload = 'metadata' }) {
  // Same-origin poster from the proxy (the lh3 address is ORB-blocked
  // in Chrome sometimes), so the box still follows the video shape.
  const poster = fileId ? `${PROXY_BASE}/${fileId}` : ''
  const embedSrc = driveEmbedUrl(fileId)
  const ytSrc = youtubeEmbedUrl(youtubeId)
  const nativeSrc = driveMediaUrls(fileId, DRIVE_API_KEY)[0] ?? ''
  const mountRef = useRef(null)
  const [useIframe, setUseIframe] = useState(false)
  const [probed, setProbed] = useState({ width: 0, height: 0 })

  const stored = validVideoDimensions(width, height) && width > 0 && height > 0
  const effWidth = stored ? width : probed.width
  const effHeight = stored ? height : probed.height
  const hasDims = effWidth > 0 && effHeight > 0
  const ratio = hasDims ? effWidth / effHeight : 16 / 9
  const boxStyle = {
    aspectRatio: `${effWidth || 16} / ${effHeight || 9}`,
    width: ratio < 1 ? `min(100%, calc(78vh * ${ratio}))` : '100%',
    marginInline: 'auto',
    // Inside the modal the box fills the viewport height instead of the
    // 78vh page heuristic, so tall clips stay big without page scroll.
    ...(fit === 'cover' ? { width: 'auto', height: 'min(88vh, 100%)', maxWidth: '100%' } : {}),
  }

  // Own the <video> node imperatively so Plyr reparenting it never fights
  // React reconciliation (removeChild crash). Source order: the
  // same-origin /api/video proxy first, then the browser-keyed Drive API
  // media URL. When every source fails (403 / ORB), fall back to the
  // preview iframe.
  useEffect(() => {
    setUseIframe(false)
    const host = mountRef.current
    if (ytSrc || !nativeSrc || !host) return undefined

    let cancelled = false
    let player = null
    const sources = driveMediaUrls(fileId, DRIVE_API_KEY)
    const video = document.createElement('video')
    // The <video> poster is a JPEG frame, so ask the proxy for the image
    // variant (?poster=1); the bare path serves video bytes.
    if (poster) video.poster = `${poster}?poster=1`
    video.playsInline = true
    // 'auto' inside the modal: opening the overlay is already the user's
    // chosen moment to watch, so bytes stream while they look at the
    // poster instead of waiting for the play press.
    video.preload = preload
    // Set src after listeners: a cached error must not fire first.
    video.src = sources[0]

    const onError = () => {
      if (cancelled) return
      // One retry on the next source before giving up on the player.
      const idx = sources.indexOf(video.src)
      const next = idx >= 0 ? sources[idx + 1] : undefined
      if (next) {
        try { video.pause() } catch {}
        video.src = next
        video.load()
        return
      }
      try { video.pause() } catch {}
      setUseIframe(true)
    }
    video.addEventListener('error', onError)
    // Plyr has no buffering indicator: the progress bar is the only
    // signal without this. Drive streaming has a visible stall between
    // play and first byte, so show a centered spinner while the video
    // is waiting on data.
    const spinner = document.createElement('div')
    spinner.className = 'video-spinner'
    spinner.setAttribute('role', 'status')
    spinner.setAttribute('aria-label', 'جاري التحميل')
    const showSpinner = () => { spinner.style.display = 'flex' }
    const hideSpinner = () => { spinner.style.display = 'none' }
    video.addEventListener('waiting', showSpinner)
    video.addEventListener('stalled', showSpinner)
    video.addEventListener('playing', hideSpinner)
    video.addEventListener('canplay', hideSpinner)
    video.addEventListener('pause', hideSpinner)
    video.addEventListener('ended', hideSpinner)
    host.replaceChildren(video, spinner)

    import('plyr').then(({ default: Plyr }) => {
      if (cancelled || !host.contains(video)) return
      player = new Plyr(video, {
        iconUrl: '/plyr.svg',
        controls: ['play-large', 'play', 'progress', 'current-time', 'duration', 'mute', 'volume', 'fullscreen'],
      })
    }).catch(() => {})

    return () => {
      cancelled = true
      video.removeEventListener('error', onError)
      video.removeEventListener('waiting', showSpinner)
      video.removeEventListener('stalled', showSpinner)
      video.removeEventListener('playing', hideSpinner)
      video.removeEventListener('canplay', hideSpinner)
      video.removeEventListener('pause', hideSpinner)
      video.removeEventListener('ended', hideSpinner)
      try { player?.destroy() } catch {}
      try {
        video.pause()
        video.removeAttribute('src')
        video.load()
      } catch {}
      host.replaceChildren()
    }
  }, [fileId, ytSrc, nativeSrc, poster, preload])

  useEffect(() => {
    setProbed({ width: 0, height: 0 })
    if (stored || !poster) return undefined
    const img = new Image()
    img.onload = () => setProbed({ width: img.naturalWidth || 0, height: img.naturalHeight || 0 })
    img.src = `${poster}?poster=1`
    return () => { img.onload = null }
  }, [poster, stored])

  if (ytSrc) {
    return (
      <div className="product-video" style={boxStyle}>
        <iframe
          src={ytSrc}
          title={title || 'فيديو المنتج'}
          loading="lazy"
          allowFullScreen
          allow="encrypted-media; picture-in-picture"
          // no-referrer makes YouTube's player reject the embed with
          // Error 153 ("Video player configuration error"): it requires a
          // referrer. Send the site origin only.
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    )
  }

  if (!embedSrc) return null

  const showIframe = !nativeSrc || useIframe

  return (
    <div className="product-video" style={boxStyle}>
      {nativeSrc && (
        <div
          ref={mountRef}
          className="product-video-host"
          style={showIframe ? { display: 'none' } : undefined}
        />
      )}
      {showIframe && (
        <iframe
          src={embedSrc}
          title={title || 'فيديو المنتج'}
          loading="lazy"
          allowFullScreen
          allow="encrypted-media; picture-in-picture"
          // See the YouTube branch: a referrer is required for playback.
          referrerPolicy="strict-origin-when-cross-origin"
        />
      )}
    </div>
  )
}
