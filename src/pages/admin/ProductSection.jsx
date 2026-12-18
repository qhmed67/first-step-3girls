import { MAX_IMAGES } from '../../lib/defaultConfig'
import { imageUrl } from '../../lib/api'

export default function ProductSection({ cfg, bind, setCfg, onSave, busy, onUpload, onRemoveImage, filePickers }) {
  return (
    <form className="admin-card" onSubmit={onSave}>
      <h2>بلوكات المنتج</h2>
      <div className="field"><label htmlFor="f-brand">اسم البراند</label>
        <input id="f-brand" dir="ltr" value={cfg.brand} onChange={bind('brand')} /></div>
      <div className="field"><label htmlFor="f-tagline">سطر البراند الصغير</label>
        <input id="f-tagline" value={cfg.tagline} onChange={bind('tagline')} /></div>
      <div className="field"><label htmlFor="f-kicker">نص صغير فوق الاسم</label>
        <input id="f-kicker" value={cfg.kicker ?? ''} onChange={bind('kicker')} /></div>
      <div className="field"><label htmlFor="f-name">اسم المنتج</label>
        <input id="f-name" value={cfg.product_name} onChange={bind('product_name')} /></div>
      <div className="field"><label htmlFor="f-bio">نبذة المنتج (bio)</label>
        <textarea id="f-bio" rows="3" value={cfg.bio ?? ''} onChange={bind('bio')} /></div>
      <div className="field-row">
        <div className="field"><label htmlFor="f-price">السعر الأساسي</label>
          <input id="f-price" type="number" min="0" value={cfg.price} onChange={bind('price')} /></div>
        <div className="field"><label htmlFor="f-old">السعر قبل الخصم</label>
          <input id="f-old" type="number" min="0" value={cfg.old_price ?? ''} onChange={bind('old_price')} /></div>
        <div className="field"><label htmlFor="f-cur">العملة</label>
          <input id="f-cur" value={cfg.currency} onChange={bind('currency')} /></div>
      </div>
      <div className="field"><label htmlFor="f-contents">محتويات المنتج (كل سطر عنصر)</label>
        <textarea id="f-contents" rows="6" value={(cfg.contents ?? []).join('\n')}
          onChange={(e) => setCfg((c) => ({ ...c, contents: e.target.value.split('\n') }))} /></div>
      <div className="field"><label htmlFor="f-footer">نص الفوتر</label>
        <input id="f-footer" value={cfg.footer_note ?? ''} onChange={bind('footer_note')} /></div>

      <h2>صور المنتج (الحد الأقصى {MAX_IMAGES} صور · 20 ميجا للصورة)</h2>
      <div className="admin-images">
        {cfg.images.map((path, i) => (
          <figure key={`${path}-${i}`} className="admin-image">
            <img src={imageUrl(path)} alt="" />
            <figcaption>
              <button type="button" onClick={() => filePickers.current[i]?.click()}>استبدال</button>
              <button type="button" onClick={() => onRemoveImage(i)}>حذف</button>
            </figcaption>
            <input
              ref={(el) => { filePickers.current[i] = el }}
              type="file" accept="image/*" hidden
              onChange={(e) => { onUpload(e.target.files[0], i); e.target.value = '' }}
            />
          </figure>
        ))}
        {cfg.images.length < MAX_IMAGES && (
          <label className="admin-image-add">
            + إضافة صورة ({cfg.images.length}/{MAX_IMAGES})
            <input type="file" accept="image/*" hidden
              onChange={(e) => { onUpload(e.target.files[0], null); e.target.value = '' }} />
          </label>
        )}
      </div>
      <p className="cod-note">عند استبدال صورة أو حذفها ثم الحفظ، تُحذف الصور القديمة من تخزين Supabase تلقائيًا.</p>

      <button type="submit" className="cta-btn admin-save" disabled={busy}>
        {busy ? 'جاري الحفظ…' : 'حفظ التعديلات على الموقع'}
      </button>
    </form>
  )
}
