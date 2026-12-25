import { useEffect, useRef, useState } from 'react'
import 'plyr/dist/plyr.css'
import { driveEmbedUrl, driveMediaUrls, drivePosterUrl, youtubeEmbedUrl, validVideoDimensions } from '../lib/drive'

const PROXY_BASE = (import.meta.env.VITE_VIDEO_PROXY_URL ?? '').replace(/\/$/, '')
const DRIVE_API_KEY = import.meta.env.VITE_GOOGLE_DRIVE_API_KEY ?? ''

/**
 * Product video in every shape the source can be: a Drive file plays in
 * our own responsive player through the video proxy (worker/), a
 * YouTube id in the nocookie embed. The box follows the stored pixel
 * dimensions, so portrait clips (Shorts) stay portrait.
 *
 * Drive's uc download response carries Content-Disposition: attachment
 * (verified live), which browsers refuse in a media element. The API
 * alt=media endpoint serves inline instead (kinetech direct tier); the
 * proxy hides the key server-side. Without either, the Drive preview
 * iframe is the fallback inside the same box.
 * Files saved before dimensions were stored take their shape from the
 * poster frame's pixels.
 */
export default function ProductVideo({ fileId = '', youtubeId = '', width = 0, height = 0, title = '' }) {
  const poster = drivePosterUrl(fileId)
  const embedSrc = driveEmbedUrl(fileId)
  const ytSrc = youtubeEmbedUrl(youtubeId)
  const nativeSrc = PROXY_BASE ? `${PROXY_BASE}/${fileId}` : driveMediaUrls(fileId, DRIVE_API_KEY)[0]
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
  }

  // Own the <video> node imperatively so Plyr reparenting it never fights
  // React reconciliation (removeChild crash). When Drive refuses media
  // (e.g. 403 automated queries / ORB), fall back to the preview iframe.
  useEffect(() => {
    setUseIframe(false)
    const host = mountRef.current
    if (ytSrc || !nativeSrc || !host) return undefined

    let cancelled = false
    let player = null
    const video = document.createElement('video')
    video.src = nativeSrc
    if (poster) video.poster = poster
    video.playsInline = true
    video.preload = 'metadata'

    const onError = () => {
      if (cancelled) return
      try { video.pause() } catch {}
      setUseIframe(true)
    }
    video.addEventListener('error', onError)
    host.replaceChildren(video)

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
      try { player?.destroy() } catch {}
      try {
        video.pause()
        video.removeAttribute('src')
        video.load()
      } catch {}
      host.replaceChildren()
    }
  }, [ytSrc, nativeSrc, poster])

  useEffect(() => {
    setProbed({ width: 0, height: 0 })
    if (stored || !poster) return undefined
    const img = new Image()
    img.onload = () => setProbed({ width: img.naturalWidth || 0, height: img.naturalHeight || 0 })
    img.src = poster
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
          referrerPolicy="no-referrer"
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
          referrerPolicy="no-referrer"
        />
      )}
    </div>
  )
}
