import { useRef, useState } from 'react'
import { driveMediaUrls, youtubeEmbedUrl, validVideoDimensions } from '../lib/drive'

/**
 * Product video in every shape the source can be: a Drive file plays in
 * our own responsive player (never Drive's iframe page), a YouTube id in
 * the nocookie embed. The box follows the stored pixel dimensions, so
 * portrait clips (Shorts) stay portrait and landscape stays 16:9-ish.
 * Unknown dimensions fall back to 16:9.
 */
export default function ProductVideo({ fileId = '', youtubeId = '', width = 0, height = 0, title = '' }) {
  const mediaUrls = driveMediaUrls(fileId)
  const ytSrc = youtubeEmbedUrl(youtubeId)
  const videoRef = useRef(null)
  const [srcIndex, setSrcIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)

  const hasDims = validVideoDimensions(width, height) && width > 0 && height > 0
  const ratio = hasDims ? width / height : 16 / 9
  const boxStyle = {
    aspectRatio: `${width || 16} / ${height || 9}`,
    width: ratio < 1 ? `min(100%, calc(78vh * ${ratio}))` : '100%',
    marginInline: 'auto',
  }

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
        ref={videoRef}
        src={mediaUrls[Math.min(srcIndex, mediaUrls.length - 1)]}
        controls
        playsInline
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => {
          if (srcIndex < mediaUrls.length - 1) setSrcIndex(srcIndex + 1)
          else setFailed(true)
        }}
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
