import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { fetchConfig, imageUrl, createOrder, rememberOrder, hasBackend } from '../lib/api'
import Turnstile from '../components/Turnstile'
import Ticket from '../components/Ticket'

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY
const GOVS = ['القاهرة','الجيزة','الإسكندرية','الدقهلية','البحر الأحمر','البحيرة','الفيوم','الغربية','الإسماعيلية','المنوفية','المنيا','القليوبية','الوادي الجديد','السويس','أسوان','أسيوط','بني سويف','بورسعيد','دمياط','الشرقية','جنوب سيناء','كفر الشيخ','مطروح','قنا','شمال سيناء','سوهاج','الأقصر']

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
  const images = useMemo(() => (config?.images ?? []).map(imageUrl).filter(Boolean), [config])
  const oldTotal = offer && config?.old_price ? config.old_price * (offer.qty || 1) : 0
  const discount = offer && oldTotal > offer.price ? Math.round((1 - offer.price / oldTotal) * 100) : 0

  function setField(key, value) {
    setFields((prev) => ({ ...prev, [key]: value }))
  }

  function validate() {
    if (fields.name.trim().length < 2) return 'من فضلك ادخل اسمك بالكامل'
    if (!/^01[0125]\d{8}$/.test(fields.phone.replace(/[\s-]/g, ''))) return 'من فضلك ادخل رقم موبايل مصري صحيح من ١١ رقمًا'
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
          phone: fields.phone.replace(/[\s-]/g, ''),
          governorate: fields.government.trim(),
          address: fields.address.trim(),
        },
        offerId: offer.id,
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
          <img src="/logo.webp" alt={config.brand} className="brand-logo-img" />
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
            {images.length > 1 && (
              <div className="thumbs">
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
              <span className="sale-price">{offer?.price} {config.currency}</span>
              {discount > 0 && <span className="old-price">{oldTotal} {config.currency}</span>}
              {discount > 0 && <span className="discount-pill">وفّر {discount}%</span>}
            </div>

            <a href="#checkout" className="cta-btn">اطلب العرض</a>
            <p className="assurance">الدفع عند الاستلام · التوصيل خلال ٣ إلى ٥ أيام</p>

            <div className="checkout" id="checkout">
              {created ? (
                <div className="ticket-zone">
                  <Ticket order={created} paymentAccounts={config.payment_accounts ?? []} whatsappNumber={config.whatsapp_number ?? ''} />
                  <button
                    type="button"
                    className="cta-btn secondary"
                    onClick={() => setCreated(null)}
                    disabled={cooldown > 0}
                  >
                    {cooldown > 0 ? `طلب جديد بعد ${cooldown} ثانية` : 'طلب جديد'}
                  </button>
                  <p className="assurance"><Link className="text-link" to="/my-orders">عرض كل طلباتي</Link></p>
                </div>
              ) : (
                <form id="orderForm" onSubmit={onSubmit} noValidate>
                  <h2 className="checkout-title">بيانات الطلب</h2>

                  <fieldset className="offers-field">
                    <legend>اختر العرض</legend>
                    <div className="offers" role="radiogroup" aria-label="اختر العرض">
                      {offers.map((o) => (
                        <button
                          key={o.id}
                          type="button"
                          role="radio"
                          aria-checked={o.id === offer?.id}
                          className={o.id === offer?.id ? 'offer selected' : 'offer'}
                          onClick={() => setOfferId(o.id)}
                        >
                          <span className="offer-radio" aria-hidden="true" />
                          <span className="offer-text">
                            <strong>{o.label}</strong>
                            {o.details && <small>{o.details}</small>}
                          </span>
                          <span className="offer-price">{o.price} {config.currency}</span>
                        </button>
                      ))}
                    </div>
                  </fieldset>

                  <div className="field">
                    <label htmlFor="name">الاسم بالكامل</label>
                    <input id="name" autoComplete="shipping name" placeholder="اسمك كما سيظهر على الطلب"
                      value={fields.name} onChange={(e) => setField('name', e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="phone">رقم الهاتف</label>
                    <input id="phone" type="tel" inputMode="tel" autoComplete="shipping tel" placeholder="01xxxxxxxxx"
                      value={fields.phone} onChange={(e) => setField('phone', e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="government">المحافظة</label>
                    <input id="government" autoComplete="shipping address-level1" list="govs" placeholder="مثال: القاهرة"
                      value={fields.government} onChange={(e) => setField('government', e.target.value)} />
                    <datalist id="govs">{GOVS.map((g) => <option key={g} value={g} />)}</datalist>
                  </div>
                  <div className="field">
                    <label htmlFor="address">العنوان بالتفصيل</label>
                    <input id="address" autoComplete="shipping street-address" placeholder="الشارع ورقم المبنى وعلامة مميزة"
                      value={fields.address} onChange={(e) => setField('address', e.target.value)} />
                  </div>

                  <Turnstile siteKey={SITE_KEY} onToken={setTurnstileToken} resetKey={resetKey} />

                  {error && <p className="form-error" role="alert">{error}</p>}

                  <dl className="invoice">
                    <div className="invoice-row"><dt>إجمالي المنتجات</dt><dd>{offer?.price} {config.currency}</dd></div>
                    <div className="invoice-row">
                      <dt>الشحن</dt>
                      <dd>{offer?.shipping === 0 ? 'مجاني' : `${offer?.shipping} ${config.currency}`}</dd>
                    </div>
                    <div className="invoice-row total">
                      <dt>الإجمالي عند الاستلام</dt>
                      <dd>{offer ? offer.price + offer.shipping : 0} {config.currency}</dd>
                    </div>
                  </dl>

                  <button type="submit" className="cta-btn" disabled={submitting || cooldown > 0}>
                    {submitting ? 'جاري إرسال الطلب…' : cooldown > 0 ? `انتظر ${cooldown} ثانية` : 'تأكيد الطلب'}
                  </button>
                  <p className="cod-note">هنتصل بك لتأكيد الطلب قبل الشحن. الدفع نقدًا عند الاستلام.</p>
                  <p className="cod-note">يمكن إرسال طلب واحد كل ٣٠ ثانية.</p>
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
          <img src="/logo.webp" alt={config.brand} className="brand-logo-img" />
          <p>{config.footer_note}</p>
        </div>
      </footer>

      <div className="sticky-bar">
        <div className="sticky-price">
          <b>{offer?.price} {config.currency}</b>
          {discount > 0 && <del>{oldTotal} {config.currency}</del>}
        </div>
        <a href="#checkout" className="cta-btn sticky-cta">اطلب العرض</a>
      </div>
    </>
  )
}
