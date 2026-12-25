import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { fetchConfig, imageUrl, createOrder, rememberOrder, hasBackend } from '../lib/api'
import Turnstile from '../components/Turnstile'
import Ticket from '../components/Ticket'
import VideoModal from '../components/VideoModal'
import { GOVERNORATES as GOVS } from '../lib/governorates'
import { computeShipping } from '../lib/delivery'
import { priceDisplay } from '../lib/pricing'
import { sellerWhatsApp } from '../lib/paymentAccounts'

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY

function FieldIcon({ children }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

const ICON = {
  user: (<><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></>),
  phone: (<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />),
  pin: (<><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" /></>),
  home: (<><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="M9 22V12h6v10" /></>),
  chevron: (<path d="m6 9 6 6 6-6" />),
  swap: (<><path d="M17 2l4 4-4 4" /><path d="M3 11v-1a4 4 0 0 1 4-4h14" /><path d="M7 22l-4-4 4-4" /><path d="M21 13v1a4 4 0 0 1-4 4H3" /></>),
  info: (<><circle cx="12" cy="12" r="10" /><path d="M12 16v-4" /><path d="M12 8h.01" /></>),
}

/**
 * Combobox instead of a datalist: a native list stops opening once the value
 * exactly matches an option, which left the user deleting text by keyboard.
 * Here focus or click always reopens the list, typing filters it, and
 * selecting keeps the field editable.
 */
function GovernorateField({ value, onChange, icon, chevron }) {
  const [openList, setOpenList] = useState(false)
  const [query, setQuery] = useState(null)
  const boxRef = useRef(null)
  const term = (query ?? value ?? '').trim()
  const options = term ? GOVS.filter((g) => g.includes(term)) : GOVS
  const showAll = query !== null && options.length === 0

  useEffect(() => {
    if (!openList) return undefined
    const onDown = (e) => { if (!boxRef.current?.contains(e.target)) { setOpenList(false); setQuery(null) } }
    const onKey = (e) => { if (e.key === 'Escape') { setOpenList(false); setQuery(null) } }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey) }
  }, [openList])

  function pick(g) {
    onChange(g)
    setQuery(null)
    setOpenList(false)
  }

  return (
    <div className="field icon-field gov-field" ref={boxRef}>
      <label className="sr-only" htmlFor="government">المحافظة</label>
      <span className="field-icon">{icon}</span>
      <input id="government" autoComplete="off" placeholder="المحافظة" role="combobox"
        aria-expanded={openList} aria-controls="gov-list" aria-autocomplete="list"
        value={value}
        onFocus={() => setOpenList(true)}
        onClick={() => setOpenList(true)}
        onChange={(e) => { onChange(e.target.value); setQuery(e.target.value); setOpenList(true) }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && openList && options.length === 1) { e.preventDefault(); pick(options[0]) }
          if (e.key === 'ArrowDown') setOpenList(true)
        }} />
      <button type="button" className="field-icon-end gov-toggle" tabIndex={-1}
        aria-label="عرض المحافظات" onClick={() => setOpenList((v) => !v)}>{chevron}</button>
      {openList && (
        <ul className="gov-list" id="gov-list" role="listbox" aria-label="المحافظات">
          {(showAll ? GOVS : options).map((g) => (
            <li key={g} role="option" aria-selected={g === value}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(g)}>{g}</button>
            </li>
          ))}
          {options.length === 0 && !showAll && <li className="gov-empty">لا توجد محافظة مطابقة</li>}
        </ul>
      )}
    </div>
  )
}

/** Accepts 01xxxxxxxxx or +20xxxxxxxxxx; always stores the local 01 form. */
function normalizePhone(raw) {
  const v = String(raw || '').replace(/[\s-]/g, '')
  if (/^01[0125]\d{8}$/.test(v)) return v
  const intl = v.match(/^(?:\+?20)(1[0125]\d{8})$/)
  return intl ? `0${intl[1]}` : null
}

export default function ProductPage() {
  const [config, setConfig] = useState(null)
  const [photo, setPhoto] = useState(0)
  const [offerId, setOfferId] = useState(null)
  const [fields, setFields] = useState({ name: '', phone: '', government: '', address: '' })
  const [turnstileToken, setTurnstileToken] = useState(null)
  const [resetKey, setResetKey] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [error, setError] = useState('')
  const [created, setCreated] = useState(null)
  const [videoOpen, setVideoOpen] = useState(false)
  const idempotencyKey = useRef(crypto.randomUUID())

  useEffect(() => {
    fetchConfig().then((cfg) => {
      setConfig(cfg)
      setOfferId(cfg.offers?.[0]?.id ?? null)
    })
  }, [])

  useEffect(() => {
    if (cooldown <= 0) return undefined
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  const offers = config?.offers?.length ? config.offers : []
  const offer = offers.find((o) => o.id === offerId) ?? offers[0]
  // No offers configured: the product's own price is the whole offer.
  const unitPrice = offer ? Number(offer.price) : Number(config?.price ?? 0)
  const images = useMemo(() => (config?.images ?? []).map(imageUrl).filter(Boolean), [config])
  const hasVideo = Boolean(config?.product_video_id || config?.product_youtube_id)
  const { old: oldTotal, percent: discount } = config
    ? priceDisplay(config, offer)
    : { old: null, percent: 0 }
  const shipping = config ? computeShipping(config, fields.government, offer) : 0

  function setField(key, value) {
    setFields((prev) => ({ ...prev, [key]: value }))
  }

  function validate() {
    if (fields.name.trim().length < 2) return 'من فضلك ادخل اسمك بالكامل'
    if (!normalizePhone(fields.phone)) return 'من فضلك ادخل رقم موبايل صحيح بصيغة 01xxxxxxxxx أو +20xxxxxxxxxx'
    if (!fields.government.trim()) return 'من فضلك ادخل المحافظة'
    if (fields.address.trim().length < 5) return 'من فضلك ادخل العنوان بالتفصيل'
    if (SITE_KEY && !turnstileToken) return 'من فضلك أكمل التحقق الشامل أولًا'
    return ''
  }

  async function onSubmit(event) {
    event.preventDefault()
    const problem = validate()
    if (problem) { setError(problem); return }
    if (!hasBackend()) { setError('الطلبات غير مفعلة حاليًا. حاول بعد قليل.'); return }
    setError('')
    setSubmitting(true)
    try {
      const order = await createOrder({
        customer: {
          name: fields.name.trim(),
          phone: normalizePhone(fields.phone),
          governorate: fields.government.trim(),
          address: fields.address.trim(),
        },
        offerId: offer?.id ?? 'base',
        turnstileToken,
        idempotencyKey: idempotencyKey.current,
      })
      setCreated(order)
      rememberOrder(order)
      idempotencyKey.current = crypto.randomUUID()
      setCooldown(30)
      setTurnstileToken(null)
      setResetKey((k) => k + 1)
    } catch (err) {
      if (err.code === 'rate_limited') {
        setError('وصلنا طلبًا منك للتو. يمكن إرسال طلب واحد كل ٣٠ ثانية.')
        setCooldown(30)
      } else if (err.code === 'turnstile_failed') {
        setError('التحقق الشامل لم يكتمل. حاول مرة أخرى.')
        setTurnstileToken(null)
        setResetKey((k) => k + 1)
      } else {
        setError('تعذر إرسال الطلب حاليًا. راجع البيانات وحاول مجددًا.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (!config) {
    return (
      <main className="container">
        <div className="hero">
          <div className="photo-frame skeleton" />
          <div className="buy"><div className="skeleton-lines" /></div>
        </div>
      </main>
    )
  }

  return (
    <>
      <header className="header">
        <div className="header-inner">
          <a href="/" aria-label={config.brand}><img src={config.logo_url ? imageUrl(config.logo_url) : '/logo.webp'} alt={config.brand} className="brand-logo-img" /></a>
          <span className="header-note">{config.tagline}</span>
          <Link className="header-link" to="/my-orders">طلباتي</Link>
        </div>
      </header>

      <main className="container">
        <div className="hero">
          <section className="photo" aria-label="صور المنتج">
            <div className="photo-frame">
              {images.length > 0 && <img key={photo} src={images[photo]} alt={config.product_name} />}
              {discount > 0 && <span className="photo-badge">خصم {discount}%</span>}
            </div>
            {hasVideo && (
              <div className="thumbs">
                {/* Video tile first: with many photos the thumbs wrap, and
                    a tile at the end of a wrapped row is a blind spot. */}
                <button
                  type="button"
                  className="thumb thumb-video"
                  onClick={() => setVideoOpen(true)}
                  aria-label="شاهد الفيديو"
                >
                  <span className="thumb-video-play" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5.5v13l11-6.5z" /></svg>
                  </span>
                  <span className="thumb-video-label">شاهد الفيديو</span>
                </button>
                {images.map((src, i) => (
                  <button
                    key={`${src}-${i}`}
                    type="button"
                    className={i === photo ? 'thumb active' : 'thumb'}
                    onClick={() => setPhoto(i)}
                    aria-label={`صورة ${i + 1}`}
                  >
                    <img src={src} alt="" />
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="buy">
            {config.kicker && <p className="kicker">{config.kicker}</p>}
            <h1 className="product-name">{config.product_name}</h1>
            {config.bio && <p className="summary">{config.bio}</p>}

            <div className="price-row">
              {oldTotal !== null && <del className="old-price">{oldTotal} {config.currency}</del>}
              <span className="sale-price">{unitPrice} {config.currency}</span>
              {discount > 0 && <span className="discount-pill">وفّر {discount}%</span>}
            </div>

            <a href="#checkout" className="cta-btn">اضغط هنا للشراء</a>

            <div className="checkout-stack" id="checkout">
              {created ? (
                <div className="ticket-zone">
                  <Ticket order={created} logoUrl={config.logo_url ? imageUrl(config.logo_url) : ''} whatsappNumber={config.whatsapp_number ?? ''} />
                  <p className="ticket-save-hint">خد لقطة شاشة (Screenshot) للتذكرة واحتفظ بيها في معرض صور موبايلك عشان تراجعها وقت الاستلام.</p>
                  <button
                    type="button"
                    className="cta-btn secondary"
                    onClick={() => setCreated(null)}
                    disabled={cooldown > 0}
                  >
                    {cooldown > 0 ? `هل تريد ان تطلب طلبا جديدا ؟ انتظر ${cooldown} ثانية واطلب` : 'طلب جديد'}
                  </button>
                  <p className="assurance"><Link className="text-link" to="/my-orders">عرض كل طلباتي</Link></p>
                </div>
              ) : (
                <form id="orderForm" onSubmit={onSubmit} noValidate>
                  {offers.length > 0 && (
                    <section className="checkout-card" aria-labelledby="offers-title">
                      <h2 id="offers-title" className="section-head">اختر العرض</h2>
                      <div className="offers" role="radiogroup" aria-label="اختر العرض">
                        {offers.map((o) => {
                          const oShip = computeShipping(config, fields.government, o)
                          return (
                            <button
                              key={o.id}
                              type="button"
                              role="radio"
                              aria-checked={o.id === offer?.id}
                              className={o.id === offer?.id ? 'offer-card selected' : 'offer-card'}
                              onClick={() => setOfferId(o.id)}
                            >
                              <span className="offer-radio" aria-hidden="true" />
                              <span className="offer-main">
                                <strong>
                                  {o.label}{' '}
                                  <span className="offer-inline-price">
                                    ب {o.price} {config.currency}
                                    {oShip === null ? '' : oShip === 0 ? ' + شحن مجاني' : ' + مصاريف الشحن'}
                                  </span>
                                </strong>
                                {o.details && <small>{o.details}</small>}
                                {o.badge && <span className="offer-badge">{o.badge}</span>}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    </section>
                  )}

                  <section className="checkout-card" aria-labelledby="checkout-title">
                    <h2 id="checkout-title" className="section-head">يرجى ادخال معلوماتك لإكمال <b>الطلب</b></h2>

                  <div className="field icon-field">
                    <label className="sr-only" htmlFor="name">الاسم بالكامل</label>
                    <span className="field-icon"><FieldIcon>{ICON.user}</FieldIcon></span>
                    <input id="name" autoComplete="shipping name" placeholder="اسمك بالكامل"
                      value={fields.name} onChange={(e) => setField('name', e.target.value)} />
                  </div>
                  <div className="field icon-field">
                    <label className="sr-only" htmlFor="phone">رقم الهاتف</label>
                    <span className="field-icon"><FieldIcon>{ICON.phone}</FieldIcon></span>
                    <input id="phone" type="tel" inputMode="tel" autoComplete="shipping tel" placeholder="رقم الهاتف"
                      value={fields.phone} onChange={(e) => setField('phone', e.target.value)} />
                  </div>
                  <GovernorateField
                    value={fields.government}
                    onChange={(v) => setField('government', v)}
                    icon={<FieldIcon>{ICON.pin}</FieldIcon>}
                    chevron={<FieldIcon>{ICON.chevron}</FieldIcon>}
                  />
                  <div className="field icon-field">
                    <label className="sr-only" htmlFor="address">العنوان بالتفصيل</label>
                    <span className="field-icon"><FieldIcon>{ICON.home}</FieldIcon></span>
                    <textarea id="address" rows="3" autoComplete="shipping street-address"
                      placeholder="برجاء كتابة العنوان بالتفصيل (المحافظة - المركز - العنوان مع علامة مميزة)"
                      value={fields.address} onChange={(e) => setField('address', e.target.value)} />
                  </div>

                  <Turnstile siteKey={SITE_KEY} onToken={setTurnstileToken} resetKey={resetKey} />

                  {error && <p className="form-error" role="alert">{error}</p>}

                  <dl className="invoice">
                    <div className="invoice-row"><dt>إجمالي المنتجات</dt><dd>{unitPrice} {config.currency}</dd></div>
                    <div className="invoice-row">
                      <dt>تكلفة الشحن</dt>
                      <dd>{shipping === null ? 'يُحدد عند تأكيد الطلب' : shipping === 0 ? 'مجاني' : `${shipping} ${config.currency}`}</dd>
                    </div>
                    <div className="invoice-row total">
                      <dt>الإجمالي</dt>
                      <dd>{unitPrice + (shipping ?? 0)} {config.currency}{shipping === null ? ' + الشحن' : ''}</dd>
                    </div>
                  </dl>

                  <button type="submit" className="cta-btn" disabled={submitting || cooldown > 0}>
                    {submitting ? 'جاري إرسال الطلب…' : cooldown > 0 ? `انتظر ${cooldown} ثانية` : 'اضغط هنا للشراء'}
                  </button>
                  <p className="cod-note">يمكن إرسال طلب واحد كل ٣٠ ثانية.</p>
                  </section>
                </form>
              )}
            </div>
          </section>
        </div>

        {(config.contents?.length > 0 || config.facts?.length > 0) && (
          <section className="details">
            {config.contents?.length > 0 && (
              <div className="details-block">
                <h2>{config.contents_title || 'محتويات العرض'}</h2>
                <ul className="contents-list">
                  {config.contents.map((line, i) => <li key={i}>{line}</li>)}
                </ul>
              </div>
            )}
            {config.facts?.length > 0 && (
              <div className="details-block">
                <h2>{config.facts_title || 'الشحن والدفع'}</h2>
                <dl className="facts">
                  {config.facts.map((f, i) => (
                    <div key={i}><dt>{f.label}</dt><dd>{f.value}</dd></div>
                  ))}
                </dl>
                <a href="#checkout" className="text-link">اطلب عرضك الآن</a>
              </div>
            )}
          </section>
        )}
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <a href="/" aria-label={config.brand}><img src={config.logo_url ? imageUrl(config.logo_url) : '/logo.webp'} alt={config.brand} className="brand-logo-img" /></a>
          <p>{config.footer_note}</p>
          <a className="text-link" href={sellerWhatsApp(undefined, config.whatsapp_number)} target="_blank" rel="noreferrer">مساعدة؟ تواصل مع البائع على واتساب</a>
          <p className="legal-links">
            <Link to="/privacy">سياسة الخصوصية</Link>
            <span aria-hidden="true">·</span>
            <Link to="/terms">شروط الاستخدام</Link>
          </p>
        </div>
      </footer>

      <VideoModal
        open={videoOpen}
        onClose={() => setVideoOpen(false)}
        fileId={config.product_video_id}
        youtubeId={config.product_youtube_id}
        width={config.product_video_width}
        height={config.product_video_height}
        title={config.product_name}
      />

      <div className="sticky-bar">
        <div className="sticky-price">
          <b>{unitPrice} {config.currency}</b>
          {oldTotal !== null && <del>{oldTotal} {config.currency}</del>}
        </div>
        <a href="#checkout" className="cta-btn sticky-cta">اضغط هنا للشراء</a>
      </div>
    </>
  )
}
