import { useEffect, useRef, useState } from 'react'
import { driveMediaUrls, drivePosterUrl, youtubeEmbedUrl, validVideoDimensions } from '../lib/drive'

/**
 * Product video in every shape the source can be: a Drive file plays in
 * our own responsive player (never Drive's iframe page), a YouTube id in
 * the nocookie embed. The box follows the stored pixel dimensions, so
 * portrait clips (Shorts) stay portrait and landscape stays 16:9-ish.
 * Files saved before dimensions were stored fall back to the poster
 * frame's pixels, which are the video's own dimensions. Unknown shape
 * falls back to 16:9.
 */
export default function ProductVideo({ fileId = '', youtubeId = '', width = 0, height = 0, title = '' }) {
  const mediaUrls = driveMediaUrls(fileId)
  const poster = drivePosterUrl(fileId)
  const ytSrc = youtubeEmbedUrl(youtubeId)
  const videoRef = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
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

  useEffect(() => {
    setFailed(false)
    setPlaying(false)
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

  if (!mediaUrls.length) return null

  function togglePlay() {
    const video = videoRef.current
    if (!video) return
    if (video.paused) void video.play().catch(() => {})
    else video.pause()
  }

  return (
    <div className="product-video" style={boxStyle}>
      <video
        key={mediaUrls[0]}
        ref={videoRef}
        src={mediaUrls[0]}
        poster={poster || undefined}
        controls
        playsInline
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => setFailed(true)}
      />
      {!playing && !failed && (
        <button type="button" className="video-play-overlay" onClick={togglePlay} aria-label="تشغيل الفيديو">
          <span className="video-play-triangle" />
        </button>
      )}
      {failed && <p className="video-failed">تعذّر تشغيل الفيديو حالياً. حاول لاحقاً.</p>}
    </div>
  )
}
