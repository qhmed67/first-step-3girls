import { MAX_IMAGES } from '../../lib/defaultConfig'
import { imageUrl } from '../../lib/api'
import { computeShipping } from '../../lib/delivery'

/**
 * Product tab mirrors the storefront page: a live preview (hero + details
 * columns + checkout mock) on top, editors arranged in the same two-column
 * layout the customer sees. Buying inputs are preview-only here; they are
 * never editable controls.
 */
export default function ProductSection({ cfg, bind, setCfg, onSave, busy, onUpload, onRemoveImage, filePickers }) {
  const offers = cfg.offers ?? []
  const previewOffer = offers[0]
  const previewShipping = previewOffer ? computeShipping(cfg, '', previewOffer) : 0
  const oldTotal = previewOffer && cfg.old_price ? Number(cfg.old_price) * (previewOffer.qty || 1) : 0
  const discount = previewOffer && oldTotal > previewOffer.price
    ? Math.round((1 - previewOffer.price / oldTotal) * 100) : 0

  function setContent(i, value) {
    setCfg((c) => ({ ...c, contents: (c.contents ?? []).map((s, j) => (j === i ? value : s)) }))
  }
  function setFact(i, key, value) {
    setCfg((c) => ({ ...c, facts: (c.facts ?? []).map((f, j) => (j === i ? { ...f, [key]: value } : f)) }))
  }

  return (
    <form className="admin-card" onSubmit={onSave}>
      <h2>معاينة المنتج كما يظهر للعميل</h2>
      <div className="preview-hero">
        <div>
          <div className="photo-frame" style={{ aspectRatio: '4/3' }}>
            {cfg.images?.[0]
              ? <img src={imageUrl(cfg.images[0])} alt="" />
              : <div className="preview-photo-empty">لا توجد صورة بعد — ارفع واحدة من الأسفل</div>}
            {discount > 0 && <span className="photo-badge">خصم {discount}%</span>}
          </div>
          {cfg.images?.length > 1 && (
            <div className="thumbs">
              {cfg.images.map((p, i) => (
                <span key={`${p}-${i}`} className={i === 0 ? 'thumb active' : 'thumb'}>
                  <img src={imageUrl(p)} alt="" />
                </span>
              ))}
            </div>
          )}
        </div>
        <div>
          {cfg.kicker && <p className="kicker">{cfg.kicker}</p>}
          <h3 className="product-name">{cfg.product_name || 'اسم المنتج'}</h3>
          {cfg.bio && <p className="summary">{cfg.bio}</p>}
          <div className="price-row">
            <span className="sale-price">{previewOffer?.price ?? cfg.price} {cfg.currency}</span>
            {discount > 0 && <span className="old-price">{oldTotal} {cfg.currency}</span>}
            {discount > 0 && <span className="discount-pill">وفّر {discount}%</span>}
          </div>
          <button type="button" className="cta-btn" disabled>اضغط هنا للشراء</button>
          <p className="cod-note">معاينة فقط — التعديل في الحقول بالأسفل</p>
        </div>
      </div>

      <div className="preview-checkout" aria-hidden="true">
        <div className="checkout-card">
          <h3 className="section-head">اختر العرض</h3>
          <div className="offers">
            {offers.map((o, i) => (
              <div key={o.id ?? i} className={i === 0 ? 'offer-card selected' : 'offer-card'}>
                <span className="offer-radio" aria-hidden="true" />
                <span className="offer-main">
                  <strong>{o.label} <span className="offer-inline-price">ب {o.price} {cfg.currency}</span></strong>
                  {o.details && <small>{o.details}</small>}
                  {o.badge && <span className="offer-badge">{o.badge}</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
        <div className="checkout-card">
          <h3 className="section-head">يرجى ادخال معلوماتك لإكمال <b>الطلب</b></h3>
          <div className="field"><input disabled placeholder="اسمك بالكامل" /></div>
          <div className="field"><input disabled placeholder="رقم الهاتف" /></div>
          <div className="field"><input disabled placeholder="المحافظة" /></div>
          <div className="field"><textarea disabled rows="2" placeholder="العنوان بالتفصيل" /></div>
          <dl className="invoice">
            <div className="invoice-row"><dt>إجمالي المنتجات</dt><dd>{previewOffer?.price ?? 0} {cfg.currency}</dd></div>
            <div className="invoice-row"><dt>تكلفة الشحن</dt><dd>{previewShipping === null ? 'يُحدد عند تأكيد الطلب' : previewShipping === 0 ? 'مجاني' : `${previewShipping} ${cfg.currency}`}</dd></div>
            <div className="invoice-row total"><dt>الإجمالي</dt><dd>{(previewOffer?.price ?? 0) + (previewShipping ?? 0)} {cfg.currency}</dd></div>
          </dl>
          <button type="button" className="cta-btn" disabled>اضغط هنا للشراء</button>
          <p className="cod-note">حقول الشراء للمعاينة فقط — لا تُعدَّل من هنا</p>
        </div>
      </div>

      <h2>تعديل المنتج</h2>
      <div className="field"><label htmlFor="f-brand">اسم البراند</label>
        <input id="f-brand" dir="ltr" value={cfg.brand} onChange={bind('brand')} /></div>
      <div className="field"><label htmlFor="f-tagline">سطر البراند الصغير (يظهر في الهيدر)</label>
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

      <h2>تفاصيل المنتج — كما تظهر للعميل</h2>
      <div className="details-editors">
        <div className="edit-col">
          <div className="field">
            <label htmlFor="f-contents-title">عنوان عمود المحتويات</label>
            <input id="f-contents-title" value={cfg.contents_title ?? ''} onChange={bind('contents_title')} />
          </div>
          {(cfg.contents ?? []).map((line, i) => (
            <div className="edit-row" key={`c-${i}`}>
              <div className="field" style={{ flex: 1, marginTop: 0 }}>
                <input value={line} onChange={(e) => setContent(i, e.target.value)} aria-label={`سطر المحتوى ${i + 1}`} />
              </div>
              <button type="button" className="mini-btn"
                onClick={() => setCfg((c) => ({ ...c, contents: c.contents.filter((_, j) => j !== i) }))}>حذف</button>
            </div>
          ))}
          <button type="button" className="cta-btn secondary"
            onClick={() => setCfg((c) => ({ ...c, contents: [...(c.contents ?? []), ''] }))}>
            + سطر محتوى
          </button>
        </div>

        <div className="edit-col">
          <div className="field">
            <label htmlFor="f-facts-title">عنوان عمود الشحن والدفع</label>
            <input id="f-facts-title" value={cfg.facts_title ?? ''} onChange={bind('facts_title')} />
          </div>
          {(cfg.facts ?? []).map((f, i) => (
            <div className="edit-row" key={`f-${i}`}>
              <div className="field" style={{ flex: 1, marginTop: 0 }}>
                <input value={f.label} onChange={(e) => setFact(i, 'label', e.target.value)} aria-label="عنوان السطر" />
              </div>
              <div className="field" style={{ flex: 1, marginTop: 0 }}>
                <input value={f.value} onChange={(e) => setFact(i, 'value', e.target.value)} aria-label="قيمة السطر" />
              </div>
              <button type="button" className="mini-btn"
                onClick={() => setCfg((c) => ({ ...c, facts: c.facts.filter((_, j) => j !== i) }))}>حذف</button>
            </div>
          ))}
          <button type="button" className="cta-btn secondary"
            onClick={() => setCfg((c) => ({ ...c, facts: [...(c.facts ?? []), { label: '', value: '' }] }))}>
            + سطر شحن ودفع
          </button>
        </div>
      </div>

      <button type="submit" className="cta-btn admin-save" disabled={busy}>
        {busy ? 'جاري الحفظ…' : 'حفظ التعديلات على الموقع'}
      </button>
    </form>
  )
}
