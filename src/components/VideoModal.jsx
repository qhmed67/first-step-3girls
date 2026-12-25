import { useEffect } from 'react'
import ProductVideo from './ProductVideo'

/**
 * Fullscreen video overlay opened from the "شاهد الفيديو" tile.
 * Locks page scrolling (position: fixed keeps iOS Safari honest),
 * closes on Escape, backdrop click, or the visible ✕ button, and
 * unmounts the player on close so playback stops immediately.
 */
export default function VideoModal({ open, onClose, fileId, youtubeId, width, height, title }) {
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="video-modal" role="dialog" aria-modal="true" aria-label={title || 'فيديو المنتج'}>
      <div className="video-modal-backdrop" onClick={onClose} />
      <div className="video-modal-body">
        <button type="button" className="video-modal-close" onClick={onClose} aria-label="إغلاق الفيديو">✕</button>
        <ProductVideo fileId={fileId} youtubeId={youtubeId} width={width} height={height} title={title} fit="cover" preload="auto" />
      </div>
    </div>
  )
}