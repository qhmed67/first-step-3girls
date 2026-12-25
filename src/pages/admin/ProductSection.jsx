import { useState } from 'react'
import { MAX_IMAGES } from '../../lib/defaultConfig'
import { imageUrl } from '../../lib/api'
import { computeShipping } from '../../lib/delivery'
import { priceDisplay } from '../../lib/pricing'
import ProductVideo from '../../components/ProductVideo'

/**
 * The product tab IS the storefront page, mirrored. Every editable block
 * carries its own تعديل button; clicking it opens that block's editor
 * inline underneath. Buying inputs stay preview-only (disabled), exactly
 * like the customer page but not editable controls.
 */
export default function ProductSection({ cfg, bind, setCfg, onSave, busy, onUpload, onRemoveImage, filePickers, onUploadLogo, onRemoveLogo, onUploadVideo, onAddYouTube, onRemoveVideo, videoBusy, videoProgress, driveConfigured }) {
  const [open, setOpen] = useState(null)
  const [youtubeUrl, setYoutubeUrl] = useState('')
  const [ytOrientation, setYtOrientation] = useState('landscape')
  const [photo, setPhoto] = useState(0)
  const toggle = (id) => setOpen((cur) => (cur === id ? null : id))
  const activePhoto = Math.min(photo, Math.max(0, (cfg.images?.length ?? 1) - 1))
  const offers = cfg.offers ?? []
  const previewOffer = offers[0]
  const previewShipping = previewOffer ? computeShipping(cfg, '', previewOffer) : 0
  const { current: shownPrice, old: shownOld, percent: discount } = priceDisplay(cfg, previewOffer)

  function EditButton({ id }) {
    return (
      <button type="button" className="edit-btn" aria-expanded={open === id} onClick={() => toggle(id)}>
        {open === id ? 'إغلاق ✕' : '✎ تعديل'}
      </button>
    )
  }

  function setContent(i, value) {
    setCfg((c) => ({ ...c, contents: (c.contents ?? []).map((s, j) => (j === i ? value : s)) }))
  }
  function setFact(i, key, value) {
    setCfg((c) => ({ ...c, facts: (c.facts ?? []).map((f, j) => (j === i ? { ...f, [key]: value } : f)) }))
  }
  function setOffer(i, key, value) {
    setCfg((c) => ({ ...c, offers: c.offers.map((o, j) => (j === i ? { ...o, [key]: value } : o)) }))
  }

  return (
    <form className="admin-card" onSubmit={onSave}>
      <h2>المنتج كما يظهر للعميل — اضغط «تعديل» بجانب أي جزء لتغييره</h2>

      {/* Brand bar */}
      <div className="mirror-block">
        <EditButton id="brand" />
        <div className="mirror-brandbar">
          <img src={cfg.logo_url ? imageUrl(cfg.logo_url) : '/logo.webp'} alt={cfg.brand} className="brand-logo-img" />
          <span>{cfg.tagline}</span>
        </div>
        {open === 'brand' && (
          <div className="edit-panel">
            <div className="field"><label htmlFor="f-tagline">سطر البراند الصغير (يظهر في الهيدر)</label>
              <input id="f-tagline" value={cfg.tagline} onChange={bind('tagline')} /></div>
            <div className="field">
              <label>اللوجو</label>
              <div className="logo-editor">
                <img src={cfg.logo_url ? imageUrl(cfg.logo_url) : '/logo.webp'} alt="" className="logo-preview" />
                <label className="mini-btn logo-upload">
                  تغيير اللوجو
                  <input type="file" accept="image/*" hidden
                    onChange={(e) => { onUploadLogo(e.target.files[0]); e.target.value = '' }} />
                </label>
                {cfg.logo_url && (
                  <button type="button" className="mini-btn"
                    onClick={() => { onRemoveLogo(); }}>رجوع للوجو الافتراضي</button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="mirror-hero-grid">
        {/* Photo */}
        <div className="mirror-block">
          <EditButton id="photos" />
          <div className="photo-frame">
            {cfg.images?.[activePhoto]
              ? <img src={imageUrl(cfg.images[activePhoto])} alt={cfg.product_name || ''} />
              : <div className="preview-photo-empty">لا توجد صورة بعد — اضغط تعديل للرفع</div>}
            {discount > 0 && <span className="photo-badge">خصم {discount}%</span>}
          </div>
          {cfg.images?.length > 1 && (
            <div className="thumbs">
              {cfg.images.map((p, i) => (
                <button key={`${p}-${i}`} type="button"
                  className={i === activePhoto ? 'thumb active' : 'thumb'}
                  aria-label={`عرض الصورة ${i + 1}`} aria-pressed={i === activePhoto}
                  onClick={() => setPhoto(i)}>
                  <img src={imageUrl(p)} alt="" />
                </button>
              ))}
            </div>
          )}
          {open === 'photos' && (
            <div className="edit-panel">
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
              <p className="cod-note">الحد الأقصى {MAX_IMAGES} صور · 20 ميجا للصورة. المحذوف يُحذف من التخزين بعد الحفظ.</p>
              <div className="video-editor">
                <div className="video-editor-head">
                  <strong>فيديو المنتج</strong>
                  {(cfg.product_video_id || cfg.product_youtube_id) && (
                    <span className="video-linked-pill">فيديو مربوط ✓</span>
                  )}
                </div>

                <div className="video-actions">
                  <label className="cta-btn secondary video-upload-btn">
                    {videoBusy
                      ? `جارٍ الرفع... ${videoProgress}%`
                      : (cfg.product_video_id || cfg.product_youtube_id) ? 'استبدال الفيديو' : 'رفع فيديو من الجهاز'}
                    <input type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.m4v,.mov,.webm" hidden
                      disabled={!driveConfigured || videoBusy}
                      onChange={(e) => { onUploadVideo(e.target.files[0]); e.target.value = '' }} />
                  </label>
                  {(cfg.product_video_id || cfg.product_youtube_id) && (
                    <button type="button" className="mini-btn video-remove-btn" onClick={onRemoveVideo} disabled={videoBusy}>إزالة الفيديو</button>
                  )}
                </div>

                {videoBusy && (
                  <>
                    <progress className="video-progress" value={videoProgress} max={100} aria-label="تقدّم رفع الفيديو" />
                    <p className="cod-note" role="status">جارٍ الرفع إلى Google Drive... {videoProgress}% — لا تقفل الصفحة حتى يكتمل.</p>
                  </>
                )}

                <details className="video-yt">
                  <summary>أو أضف فيديو من يوتيوب</summary>
                  <div className="field"><label htmlFor="f-yt-url">رابط الفيديو أو معرفه</label>
                    <input id="f-yt-url" dir="ltr" value={youtubeUrl} placeholder="https://www.youtube.com/watch?v=..."
                      onChange={(e) => setYoutubeUrl(e.target.value)} />
                  </div>
                  <div className="video-editor-row">
                    <div className="seg-control" role="radiogroup" aria-label="شكل الفيديو">
                      <button type="button" role="radio" aria-checked={ytOrientation === 'landscape'}
                        className={ytOrientation === 'landscape' ? 'seg active' : 'seg'}
                        onClick={() => setYtOrientation('landscape')}>أفقي 16:9</button>
                      <button type="button" role="radio" aria-checked={ytOrientation === 'portrait'}
                        className={ytOrientation === 'portrait' ? 'seg active' : 'seg'}
                        onClick={() => setYtOrientation('portrait')}>عمودي 9:16</button>
                    </div>
                    <button type="button" className="cta-btn secondary video-yt-add" disabled={!youtubeUrl.trim()}
                      onClick={() => onAddYouTube(youtubeUrl, ytOrientation)}>إضافة</button>
                  </div>
                </details>

                <p className="cod-note">{driveConfigured
                  ? 'أبعاد فيديو الـ Drive تُقاس تلقائيًا عند الرفع.'
                  : 'Drive غير مربوط بعد: أضف VITE_GOOGLE_DRIVE_CLIENT_ID في إعدادات الاستضافة ثم أعد النشر.'}</p>
              </div>
            </div>
          )}
          <ProductVideo fileId={cfg.product_video_id} youtubeId={cfg.product_youtube_id} width={cfg.product_video_width} height={cfg.product_video_height} title={cfg.product_name} />
        </div>

        <div>
          {/* Title + bio */}
          <div className="mirror-block">
            <EditButton id="title" />
            {cfg.kicker && <p className="kicker">{cfg.kicker}</p>}
            <h3 className="product-name">{cfg.product_name || 'اسم المنتج'}</h3>
            {cfg.bio && <p className="summary">{cfg.bio}</p>}
            {open === 'title' && (
              <div className="edit-panel">
                <div className="field"><label htmlFor="f-kicker">نص صغير فوق الاسم</label>
                  <input id="f-kicker" value={cfg.kicker ?? ''} onChange={bind('kicker')} /></div>
                <div className="field"><label htmlFor="f-name">اسم المنتج</label>
                  <input id="f-name" value={cfg.product_name} onChange={bind('product_name')} /></div>
                <div className="field"><label htmlFor="f-bio">نبذة المنتج (bio)</label>
                  <textarea id="f-bio" rows="3" value={cfg.bio ?? ''} onChange={bind('bio')} /></div>
              </div>
            )}
          </div>

          {/* Price */}
          <div className="mirror-block">
            <EditButton id="price" />
            <div className="price-row" style={{ marginBottom: 0 }}>
              {shownOld !== null && <del className="old-price">{shownOld} {cfg.currency}</del>}
              <span className="sale-price">{shownPrice} {cfg.currency}</span>
              {discount > 0 && <span className="discount-pill">وفّر {discount}%</span>}
            </div>
            {open === 'price' && (
              <div className="edit-panel">
                <div className="field-row">
                  <div className="field"><label htmlFor="f-old">السعر الأساسي (قبل الخصم)</label>
                    <input id="f-old" type="number" min="0" value={cfg.old_price ?? ''} onChange={bind('old_price')} /></div>
                  <div className="field"><label htmlFor="f-price">السعر بعد الخصم</label>
                    <input id="f-price" type="number" min="0" value={cfg.price} onChange={bind('price')} /></div>
                </div>
                <p className="cod-note" style={{ textAlign: 'right' }}>
                  السعر الأساسي هو السعر قبل الخصم ويظهر مشطوبًا للعميل، والسعر بعد الخصم هو اللي العميل يدفعه ولازم يكون أصغر منه.
                  سيب السعر الأساسي فاضي لو مفيش خصم. ولو فيه عروض، كل عرض له سعره من بلوك «اختر العرض» ويُقارن بنفس النسبة.
                </p>
              </div>
            )}
          </div>

          <button type="button" className="cta-btn" style={{ marginTop: 14 }} disabled>اضغط هنا للشراء</button>
          <p className="cod-note">معاينة فقط — التعديل بأزرار «تعديل» بجانب كل جزء</p>

      {/* Checkout preview: offers editable, buying inputs preview-only */}
      <div className="mirror-block">
        <EditButton id="offers" />
        <div className="checkout-card" style={{ boxShadow: 'none' }}>
          <h3 className="section-head">اختر العرض</h3>
          <div className="offers">
            {offers.length === 0 && (
              <p className="cod-note" style={{ textAlign: 'right' }}>
                لا توجد عروض — الزائر يرى سعر المنتج الأساسي ({cfg.price} {cfg.currency}) والشحن حسب المحافظة.
              </p>
            )}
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
          {open === 'offers' && (
            <div className="edit-panel">
              {offers.map((o, i) => (
                <div className="admin-offer" key={o.id ?? i}>
                  <div className="field"><label>اسم العرض</label>
                    <input value={o.label} onChange={(e) => setOffer(i, 'label', e.target.value)} /></div>
                  <div className="field"><label>تفاصيل العرض</label>
                    <input value={o.details ?? ''} onChange={(e) => setOffer(i, 'details', e.target.value)} /></div>
                  <div className="field-row">
                    <div className="field"><label>السعر</label>
                      <input type="number" min="0" value={o.price} onChange={(e) => setOffer(i, 'price', e.target.value)} /></div>
                    <div className="field check-field"><label>الشحن</label>
                      <label className="check-label">
                        <input type="checkbox" checked={!!o.free_shipping || (o.free_shipping === undefined && Number(o.shipping) === 0)}
                          onChange={(e) => setOffer(i, 'free_shipping', e.target.checked)} />
                        شحن مجاني لهذا العرض
                      </label></div>
                  </div>
                  <button type="button" className="mini-btn"
                    onClick={() => setCfg((c) => ({ ...c, offers: c.offers.filter((_, j) => j !== i) }))}>حذف العرض</button>
                </div>
              ))}
              <button type="button" className="cta-btn secondary"
                onClick={() => setCfg((c) => ({ ...c, offers: [...c.offers, { id: crypto.randomUUID(), label: '', details: '', qty: 1, price: 0, free_shipping: false }] }))}>
                + عرض جديد
              </button>
            </div>
          )}
        </div>

        <div className="checkout-card" style={{ boxShadow: 'none', marginTop: 14 }}>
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
        </div>
      </div>

      {/* Details: two columns exactly like the customer page */}
      <div className="details-editors">
        <div className="mirror-block">
          <EditButton id="contents" />
          <div className="details-block">
            <h2>{cfg.contents_title || 'محتويات المنتج'}</h2>
            <ul className="contents-list">
              {(cfg.contents ?? []).map((line, i) => <li key={i}>{line}</li>)}
            </ul>
          </div>
          {open === 'contents' && (
            <div className="edit-panel">
              <div className="field"><label htmlFor="f-contents-title">عنوان العمود</label>
                <input id="f-contents-title" value={cfg.contents_title ?? ''} onChange={bind('contents_title')} /></div>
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
                onClick={() => setCfg((c) => ({ ...c, contents: [...(c.contents ?? []), ''] }))}>+ سطر محتوى</button>
            </div>
          )}
        </div>

        <div className="mirror-block">
          <EditButton id="facts" />
          <div className="details-block">
            <h2>{cfg.facts_title || 'الشحن والدفع'}</h2>
            <dl className="facts">
              {(cfg.facts ?? []).map((f, i) => (
                <div key={i}><dt>{f.label}</dt><dd>{f.value}</dd></div>
              ))}
            </dl>
          </div>
          {open === 'facts' && (
            <div className="edit-panel">
              <div className="field"><label htmlFor="f-facts-title">عنوان العمود</label>
                <input id="f-facts-title" value={cfg.facts_title ?? ''} onChange={bind('facts_title')} /></div>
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
                onClick={() => setCfg((c) => ({ ...c, facts: [...(c.facts ?? []), { label: '', value: '' }] }))}>+ سطر جديد</button>
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="mirror-block">
        <EditButton id="footer" />
        <div className="mirror-footer">
          <img src="/logo.webp" alt="Monly" className="brand-logo-img" />
          <p>{cfg.footer_note}</p>
        </div>
        {open === 'footer' && (
          <div className="edit-panel">
            <div className="field"><label htmlFor="f-footer">نص الفوتر</label>
              <input id="f-footer" value={cfg.footer_note ?? ''} onChange={bind('footer_note')} /></div>
          </div>
        )}
      </div>

      <button type="submit" className="cta-btn admin-save" disabled={busy}>
        {busy ? 'جاري الحفظ…' : 'حفظ التعديلات على الموقع'}
      </button>
    </form>
  )
}
