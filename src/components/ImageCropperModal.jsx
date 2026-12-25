import { useEffect, useRef, useState } from 'react'
import { lightCompress, needsPrep } from '../lib/imagePrep'

/**
 * Photo crop dialog shown when the admin picks an image.
 * One static frame in the storefront's 4:5 ratio: the image sits behind
 * it, the admin drags the image (not the frame) to choose what shows,
 * and only «رفع الصورة» sends anything. No zoom, no options.
 */

// The storefront photo frame is aspect-ratio 4/5; crop to the same shape.
const FRAME_ASPECT = 4 / 5
const MAX_W = 360
const MAX_H = 450

/**
 * Decode through an <img> element so the browser applies EXIF orientation.
 * Phone photos carry an orientation flag; sampling a raw bitmap reads the
 * un-rotated pixels and crops a different region than the preview shows.
 */
function loadDecoded(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const el = new Image()
    el.onload = () => resolve({ el, url })
    el.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode failed')) }
    el.src = url
  })
}

/** Largest box at the fixed ratio that fits the preview area. */
function frameBox() {
  let w = MAX_W
  let h = w / FRAME_ASPECT
  if (h > MAX_H) { h = MAX_H; w = h * FRAME_ASPECT }
  return { w: Math.round(w), h: Math.round(h) }
}

/** Image drawn just covering the frame — never bigger, never smaller. */
function fitScale(imgW, imgH, box) {
  return Math.max(box.w / imgW, box.h / imgH)
}

export default function ImageCropperModal({ open, file, onCancel, onConfirm }) {
  const [img, setImg] = useState(null) // { el, w, h, url, scale }
  const [error, setError] = useState('')
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [confirming, setConfirming] = useState(false)
  const drag = useRef(null)

  const box = frameBox()

  useEffect(() => {
    if (!open || !file) return undefined
    let alive = true
    setImg(null); setError(''); setConfirming(false)
    setOffset({ x: 0, y: 0 })
    loadDecoded(file).then(({ el, url }) => {
      if (!alive) return
      const w = el.naturalWidth || 0
      const h = el.naturalHeight || 0
      if (!w || !h) { setError('تعذر قراءة أبعاد الصورة'); return }
      // Scale is set in the same update as the image: no oversized first paint.
      setImg({ el, w, h, url, scale: fitScale(w, h, box) })
    }).catch(() => { if (alive) setError('تعذر فتح الصورة') })
    return () => { alive = false }
  }, [open, file]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => { if (e.key === 'Escape' && !confirming) onCancel() }
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [open, onCancel, confirming])

  if (!open || !file) return null

  // The image must always cover the frame: clamp the pan so no edge shows.
  const clampOffset = (o, s) => {
    if (!img) return { x: 0, y: 0 }
    const dw = img.w * s
    const dh = img.h * s
    const maxX = Math.max(0, (dw - box.w) / 2)
    const maxY = Math.max(0, (dh - box.h) / 2)
    return {
      x: Math.min(maxX, Math.max(-maxX, o.x)),
      y: Math.min(maxY, Math.max(-maxY, o.y)),
    }
  }

  const onPointerDown = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y }
  }

  const onPointerMove = (e) => {
    if (!drag.current || !img) return
    setOffset(clampOffset({
      x: drag.current.ox + (e.clientX - drag.current.x),
      y: drag.current.oy + (e.clientY - drag.current.y),
    }, img.scale))
  }

  const onPointerUp = () => { drag.current = null }

  async function confirm() {
    if (!img || confirming) return
    setConfirming(true)
    try {
      // Crop region in natural image pixels. The preview centers the image
      // at left:50% + translate(-50% + offset), so the frame's left edge
      // maps to ((dw - box.w)/2 - offset.x) / scale. (An earlier version
      // flipped this sign and always cropped from the left/top edge.)
      const dw = img.w * img.scale
      const dh = img.h * img.scale
      let srcX = ((dw - box.w) / 2 - offset.x) / img.scale
      let srcY = ((dh - box.h) / 2 - offset.y) / img.scale
      let srcW = Math.min(img.w, box.w / img.scale)
      let srcH = Math.min(img.h, box.h / img.scale)
      // Safety clamps: offset is already constrained to cover the frame.
      if (srcX < 0) srcX = 0
      if (srcY < 0) srcY = 0
      if (srcX + srcW > img.w) srcW = img.w - srcX
      if (srcY + srcH > img.h) srcH = img.h - srcY

      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(srcW))
      canvas.height = Math.max(1, Math.round(srcH))
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('canvas')
      // Sample the same decoded element the preview shows, so EXIF
      // orientation can't make the crop differ from what was arranged.
      ctx.drawImage(img.el, srcX, srcY, srcW, srcH, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
      if (!blob) throw new Error('encode')
      const base = file.name.replace(/\.[^.]*$/, '') || 'photo'
      let out = new File([blob], `${base}.jpg`, { type: 'image/jpeg' })
      if (needsPrep(out)) out = await lightCompress(out)
      onConfirm(out)
    } catch {
      setError('تعذر تجهيز الصورة')
      setConfirming(false)
    }
  }

  return (
    <div className="crop-modal" role="dialog" aria-modal="true" aria-label="قص الصورة">
      <div className="crop-modal-backdrop" onClick={() => !confirming && onCancel()} />
      <div className="crop-modal-body">
        <button type="button" className="video-modal-close" onClick={() => !confirming && onCancel()} aria-label="إغلاق المقص" disabled={confirming}>✕</button>
        <h3 className="crop-title">اختر جزء الصورة</h3>
        <p className="crop-hint">حرّك الصورة داخل الإطار لاختيار الجزء الظاهر — الإطار هو شكل الصورة في المتجر.</p>

        <div className="crop-stage">
          <div
            className="crop-viewport"
            style={{ width: box.w, height: box.h }}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove}
            onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
            role="application" aria-label="حرّك الصورة لاختيار الجزء الظاهر"
          >
            {img && (
              <img
                src={img.url} alt="" draggable={false}
                style={{
                  width: img.w * img.scale, height: img.h * img.scale,
                  transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                }}
              />
            )}
            {!img && !error && <span className="crop-loading">جارٍ التحميل…</span>}
            {error && <span className="crop-loading">{error}</span>}
          </div>
        </div>

        <div className="crop-actions">
          <button type="button" className="cta-btn" disabled={!img || confirming} onClick={confirm}>
            {confirming ? 'جارٍ الرفع…' : 'رفع الصورة'}
          </button>
          <button type="button" className="cta-btn secondary" disabled={confirming} onClick={onCancel}>إلغاء</button>
        </div>
      </div>
    </div>
  )
}