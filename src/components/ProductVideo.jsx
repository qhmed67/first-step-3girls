import { useEffect, useRef, useState } from 'react'
import 'plyr/dist/plyr.css'
import { driveEmbedUrl, drivePosterUrl, youtubeEmbedUrl, validVideoDimensions } from '../lib/drive'

const PROXY_BASE = (import.meta.env.VITE_VIDEO_PROXY_URL ?? '').replace(/\/$/, '')

/**
 * Product video in every shape the source can be: a Drive file plays in
 * our own responsive player through the video proxy (worker/), a
 * YouTube id in the nocookie embed. The box follows the stored pixel
 * dimensions, so portrait clips (Shorts) stay portrait.
 *
 * Drive's direct media response carries Content-Disposition: attachment
 * (verified live), which browsers refuse in a media element, so without
 * a proxy the Drive preview iframe is the fallback inside the same box.
 * Files saved before dimensions were stored take their shape from the
 * poster frame's pixels.
 */
export default function ProductVideo({ fileId = '', youtubeId = '', width = 0, height = 0, title = '' }) {
  const poster = drivePosterUrl(fileId)
  const embedSrc = driveEmbedUrl(fileId)
  const ytSrc = youtubeEmbedUrl(youtubeId)
  const videoRef = useRef(null)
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

  // Plyr skins the native element: one consistent control set on every
  // device. Lazy-loaded so pages without a Drive video never pay for it.
  useEffect(() => {
    if (ytSrc || useIframe || !PROXY_BASE) return undefined
    let player = null
    let cancelled = false
    import('plyr').then(({ default: Plyr }) => {
      if (cancelled || !videoRef.current) return
      player = new Plyr(videoRef.current, {
        controls: ['play', 'progress', 'current-time', 'duration', 'mute', 'volume', 'fullscreen'],
      })
    }).catch(() => {})
    return () => { cancelled = true; player?.destroy() }
  }, [ytSrc, useIframe, fileId])

  useEffect(() => {
    setUseIframe(false)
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

  if (!PROXY_BASE || useIframe) {
    return (
      <div className="product-video" style={boxStyle}>
        <iframe
          src={embedSrc}
          title={title || 'فيديو المنتج'}
          loading="lazy"
          allowFullScreen
          allow="encrypted-media; picture-in-picture"
          referrerPolicy="no-referrer"
        />
      </div>
    )
  }

  return (
    <div className="product-video" style={boxStyle}>
      <video
        key={`${PROXY_BASE}/${fileId}`}
        ref={videoRef}
        src={`${PROXY_BASE}/${fileId}`}
        poster={poster || undefined}
        playsInline
        preload="metadata"
        onError={() => setUseIframe(true)}
      />
    </div>
  )
}
