/**
 * Light, reversible-by-default image prep for admin uploads.
 *
 * Philosophy: touch the photo as little as possible.
 * - Downscale only above MAX_EDGE px (phone photos stay full size).
 * - Re-encode as JPEG quality 0.9 when that yields a smaller file.
 * - If the re-encode is NOT smaller (already-compressed webp/avif,
 *   small pngs), return the original bytes untouched.
 * Animated formats (gif) and non-raster sources are never touched.
 */

const MAX_EDGE = 2048
const QUALITY = 0.9

export function needsPrep(file) {
  return typeof file === 'object' && file && /^image\/(jpe?g|png|webp|avif)$/.test(file.type)
}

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

/**
 * Returns the file to upload: the original, or a lightly-prepped JPEG.
 * Never throws: any failure falls back to the original bytes.
 */
export async function lightCompress(file) {
  if (!needsPrep(file)) return file
  let bitmap
  try {
    bitmap = await loadBitmap(file)
  } catch {
    return file
  }
  try {
    const w = bitmap.width || 0
    const h = bitmap.height || 0
    if (!w || !h) return file
    const scale = Math.min(1, MAX_EDGE / Math.max(w, h))
    const cw = Math.max(1, Math.round(w * scale))
    const ch = Math.max(1, Math.round(h * scale))
    const canvas = document.createElement('canvas')
    canvas.width = cw
    canvas.height = ch
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.drawImage(bitmap, 0, 0, cw, ch)
    if (typeof bitmap.close === 'function') bitmap.close()
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY))
    // Only swap when the re-encode actually saves bytes.
    if (!blob || blob.size >= file.size) return file
    const base = file.name.replace(/\.[^.]*$/, '') || 'photo'
    return new File([blob], `${base}.jpg`, { type: 'image/jpeg' })
  } catch {
    return file
  }
}