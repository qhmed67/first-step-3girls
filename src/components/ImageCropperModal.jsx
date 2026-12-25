import { useEffect, useRef, useState } from 'react'
import { lightCompress, needsPrep } from '../lib/imagePrep'

/**
 * Photo crop dialog shown when the admin picks an image.
 * Nothing is touched until the admin confirms: pan/zoom inside a frame
 * with a chosen aspect, then an explicit «رفع الصورة» click. The preview
 * box mirrors the chosen aspect, so what you see is exactly what uploads.
 */

const ASPECTS = [
  { id: 'original', label: 'الصورة كاملة' },
  { id: 'square', label: 'مربع 1:1', value: 1 },
  { id: 'portrait', label: 'طولي 3:4', value: 3 / 4 },
  { id: 'landscape', label: 'عرضي 4:3', value: 4 / 3 },
]

const MAX_W = 420
const MAX_H = 300
const MIN_SCALE = 0.05
const MAX_SCALE = 8

function loadBitmap(file) {
  if (typeof createImageBitmap === 'function') return createImageBitmap(file)
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => { URL.revokeObjectURL(url); resolve(img) }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode failed')) }
    img.src = url
  })
}

/** Largest box of the given aspect (or the image aspect) that fits MAX_W x MAX_H. */
function boxFor(imgW, imgH, aspect) {
  const target = aspect ?? imgW / imgH
  let w = MAX_W
  let h = w / target
  if (h > MAX_H) { h = MAX_H; w = h * target }
  return { w: Math.round(w), h: Math.round(h) }
}

export default function ImageCropperModal({ open, file, onCancel, onConfirm }) {
  const [img, setImg] = useState(null) // { bitmap, w, h, url }
  const [error, setError] = useState('')
  const [aspectId, setAspectId] = useState('original')
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [confirming, setConfirming] = useState(false)
  const drag = useRef(null)
  const pinch = useRef(null)
  const pointers = useRef(new Map())

  const aspect = ASPECTS.find((a) => a.id === aspectId)?.value ?? null
  const box = img ? boxFor(img.w, img.h, aspect) : { w: MAX_W, h: MAX_H }

  useEffect(() => {
    if (!open || !file) return undefined
    let alive = true
    setImg(null); setError(''); setConfirming(false)
    setAspectId('original'); setOffset({ x: 0, y: 0 }); setScale(1)
    loadBitmap(file).then((bitmap) => {
      if (!alive) { if (typeof bitmap.close === 'function') bitmap.close(); return }
      const w = bitmap.width || 0
      const h = bitmap.height || 0
      if (!w || !h) { setError('تعذر قراءة أبعاد الصورة'); return }
      setImg({ bitmap, w, h, url: URL.createObjectURL(file) })
    }).catch(() => { if (alive) setError('تعذر فتح الصورة') })
    return () => { alive = false }
  }, [open, file])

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

  // On aspect change, refit the image to the new box and re-center.
  useEffect(() => {
    if (!img) return
    const b = boxFor(img.w, img.h, aspect)
    setScale(Math.min(b.w / img.w, b.h / img.h))
    setOffset({ x: 0, y: 0 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aspectId])

  if (!open || !file) return null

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

  const zoomBy = (factor, cx, cy) => {
    setScale((s) => {
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, s * factor))
      const k = next / s
      const px = cx ?? 0
      const py = cy ?? 0
      setOffset((o) => clampOffset({ x: px + (o.x - px) * k, y: py + (o.y - py) * k }, next))
      return next
    })
  }

  const onPointerDown = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 1) {
      drag.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y }
    } else if (pointers.current.size === 2) {
      drag.current = null
      const [a, b] = [...pointers.current.values()]
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale }
    }
  }

  const onPointerMove = (e) => {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      if (pinch.current.dist > 0) {
        const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, pinch.current.scale * (dist / pinch.current.dist)))
        setScale(next)
        setOffset((o) => clampOffset(o, next))
      }
      return
    }
    if (!drag.current) return
    setOffset(clampOffset({
      x: drag.current.ox + (e.clientX - drag.current.x),
      y: drag.current.oy + (e.clientY - drag.current.y),
    }, scale))
  }

  const onPointerUp = (e) => {
    pointers.current.delete(e.pointerId)
    if (pointers.current.size < 2) pinch.current = null
    if (pointers.current.size === 0) drag.current = null
  }

  const onWheel = (e) => {
    e.preventDefault()
    const rect = e.currentTarget.getBoundingClientRect()
    const cx = e.clientX - rect.left - rect.width / 2
    const cy = e.clientY - rect.top - rect.height / 2
    zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12, cx, cy)
  }

  async function confirm() {
    if (!img || confirming) return
    setConfirming(true)
    try {
      // Crop region in natural image pixels.
      const dw = img.w * scale
      const dh = img.h * scale
      const srcX = Math.max(0, (box.w - dw) / 2 - offset.x) / scale
      const srcY = Math.max(0, (box.h - dh) / 2 - offset.y) / scale
      let srcW = Math.min(img.w, box.w / scale)
      let srcH = Math.min(img.h, box.h / scale)
      // Never sample outside the image.
      if (srcX + srcW > img.w) srcW = img.w - srcX
      if (srcY + srcH > img.h) srcH = img.h - srcY

      const cropped = Math.round(srcW) < img.w - 1 || Math.round(srcH) < img.h - 1
      let out = null
      if (cropped || aspect) {
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(srcW))
        canvas.height = Math.max(1, Math.round(srcH))
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('canvas')
        ctx.drawImage(img.bitmap, srcX, srcY, srcW, srcH, 0, 0, canvas.width, canvas.height)
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
        if (!blob) throw new Error('encode')
        const base = file.name.replace(/\.[^.]*$/, '') || 'photo'
        out = new File([blob], `${base}.jpg`, { type: 'image/jpeg' })
      }

      // Cropped output always goes through the light prep; an untouched
      // confirmation of the full image may skip the canvas entirely.
      if (out && needsPrep(out)) out = await lightCompress(out)
      onConfirm(out ?? file)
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
        <h3 className="crop-title">قص الصورة</h3>
        <p className="crop-hint">اسحب الصورة لتحريكها، واستخدم أزرار التكبير أو عجلة الفأرة. لن تتغير الصورة إلا عندما تضغط «رفع الصورة».</p>

        <div className="crop-stage">
          <div
            className="crop-viewport"
            style={{ width: box.w, height: box.h }}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove}
            onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onWheel={onWheel}
            role="application" aria-label="منطقة القص — اسحب للتحريك"
          >
            {img && (
              <img
                src={img.url} alt="" draggable={false}
                style={{
                  width: img.w * scale, height: img.h * scale,
                  transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                }}
              />
            )}
            {!img && !error && <span className="crop-loading">جارٍ التحميل…</span>}
            {error && <span className="crop-loading">{error}</span>}
          </div>
          <div className="crop-grid" style={{ width: box.w, height: box.h }} aria-hidden="true" />
        </div>

        <div className="crop-controls">
          <div className="seg-control" role="radiogroup" aria-label="نسبة القص">
            {ASPECTS.map((a) => (
              <button key={a.id} type="button" role="radio" aria-checked={aspectId === a.id}
                className={aspectId === a.id ? 'seg active' : 'seg'}
                disabled={confirming}
                onClick={() => setAspectId(a.id)}>{a.label}</button>
            ))}
          </div>
          <div className="crop-zoom">
            <button type="button" className="mini-btn" aria-label="تصغير" disabled={confirming} onClick={() => zoomBy(1 / 1.25)}>−</button>
            <span className="crop-zoom-value" dir="ltr">{Math.round(scale * 100)}%</span>
            <button type="button" className="mini-btn" aria-label="تكبير" disabled={confirming} onClick={() => zoomBy(1.25)}>+</button>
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