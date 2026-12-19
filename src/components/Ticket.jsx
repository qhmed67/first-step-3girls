import { useState } from 'react'
import { PAYMENT_ACCOUNTS, sellerWhatsApp } from '../lib/paymentAccounts'

export const STATUS_LABELS = {
  new: 'تم الاستلام',
  confirmed: 'تم التأكيد',
  shipped: 'مع التوصيل',
  delivered: 'تم التسليم',
  cancelled: 'ملغي',
}

function formatDate(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('ar-EG', {
    dateStyle: 'medium',
    timeStyle: 'short',
    calendar: 'gregory',
    numberingSystem: 'latn',
    timeZone: 'Africa/Cairo',
  }).format(date)
}

function CopyButton({ value, label }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }
  return (
    <button type="button" className="ticket-copy-btn" onClick={copy} aria-label={`نسخ ${label}`}>
      {copied ? 'تم النسخ' : 'نسخ'}
    </button>
  )
}

/** Deterministic barcode stripes derived from the order code (no library). */
function barcodeStyle(code) {
  const stops = []
  let pos = 0
  const text = (code || 'MO-000000').repeat(3)
  for (const ch of text) {
    const n = ch.charCodeAt(0)
    const bar = (n % 3) + 1
    const gap = ((n >> 2) % 3) + 1
    stops.push(`#4a4436 ${pos}px`, `#4a4436 ${pos + bar}px`, `transparent ${pos + bar}px`, `transparent ${pos + bar + gap}px`)
    pos += bar + gap
  }
  return { backgroundImage: `repeating-linear-gradient(90deg, ${stops.join(', ')})` }
}

function whatsappHref(order) {
  const offerPart = order.offer_label ? ` — ${order.offer_label}` : ''
  const text = `مرحباً مونلي، بخصوص طلبي ${order.code} (${order.product_name_snapshot}${offerPart}) بمبلغ ${order.total} ${order.currency || 'ج.م'}:`
  return sellerWhatsApp(text)
}

export default function Ticket({ order }) {
  const currency = order.currency || 'ج.م'
  const statusLabel = STATUS_LABELS[order.status] || order.status
  const waHref = whatsappHref(order)
  const money = (v) => `${v} ${currency}`

  return (
    <div className="ticket-shadow">
      <article className="ticket-paper" data-print="ticket">
        <header className="ticket-head">
          <div className="ticket-brand">
            <img src="/logo.webp" alt="Monly" className="ticket-logo" />
            <p className="ticket-brand-sub">تذكرة طلب</p>
          </div>
          <div className="ticket-code-box">
            <p className="ticket-label">رقم الطلب</p>
            <p className="ticket-code" dir="ltr">{order.code}</p>
            <p className="ticket-status-text">{statusLabel}</p>
          </div>
        </header>

        <div className="ticket-divider" />

        <div className="ticket-item">
          <div className="ticket-item-row">
            <span className="ticket-item-name">{order.product_name_snapshot}</span>
            <span className="ticket-item-qty" dir="ltr">×{order.qty}</span>
          </div>
          <div className="ticket-item-row ticket-item-sub">
            {order.offer_label ? <span>{order.offer_label}</span> : <span />}
            <span>{money(order.subtotal)}</span>
          </div>
          <div className="ticket-item-row ticket-item-sub">
            <span>{order.customer_name} · {order.governorate}</span>
            <span>{order.address}</span>
          </div>
        </div>

        <div className="ticket-divider" />

        <dl className="ticket-money">
          <div><dt>السعر</dt><dd>{money(order.subtotal)}</dd></div>
          <div>
            <dt>قيمة الشحن</dt>
            <dd>{order.shipping === null || order.shipping === undefined
              ? <span className="ticket-shipping-tbc">سيتم التواصل معك بشأن مصاريف الشحن</span>
              : order.shipping === 0 ? 'مجاني' : money(order.shipping)}</dd>
          </div>
          <div className="ticket-total">
            <dt>الإجمالي</dt>
            <dd>{order.shipping === null || order.shipping === undefined
              ? <span className="ticket-total-note">السعر فقط لحد ما نحدد الشحن</span>
              : money(order.total)}</dd>
          </div>
        </dl>

        <div className="ticket-divider" />

        <section aria-labelledby="ticket-payment">
          <div className="ticket-pay-head">
            <h2 id="ticket-payment">الدفع</h2>
            <span className="ticket-pay-pill">سيتم التواصل معك</span>
          </div>
          <p className="ticket-pay-text">
            {order.shipping === null || order.shipping === undefined ? (
              <>
                ادفع من خلال هذا اللينك السعر المطلوب وخذ سكرين شوت وارسلها لنا ونحن سنتواصل
                معك، أو تواصل معنا وادفع — الخيارات كلها متاحة، المهم راحتك.
              </>
            ) : (
              <>
                ادفع من خلال هذا اللينك السعر المطلوب <b dir="ltr">{money(order.total)}</b> وخذ
                سكرين شوت وارسلها لنا ونحن سنتواصل معك، أو تواصل معنا وادفع — الخيارات كلها
                متاحة، المهم راحتك.
              </>
            )}
          </p>

          {PAYMENT_ACCOUNTS.length > 0 && (
            <div className="ticket-accounts">
              <p className="ticket-accounts-title">
                <span aria-hidden="true" />حسابات التحويل<span aria-hidden="true" />
              </p>
              <ul>
                {PAYMENT_ACCOUNTS.map((method, i) => {
                  const link = method.url && /^https?:\/\//.test(method.url) ? method.url : null
                  return (
                    <li key={`${method.label}-${method.number}-${i}`} className="ticket-account">
                      <div className="ticket-account-head">
                        <p className="ticket-account-label">
                          {method.logo && <img src={method.logo} alt="" className="ticket-account-logo" />}
                          {method.label}
                        </p>
                        {method.holder && <p className="ticket-account-holder">باسم: {method.holder}</p>}
                      </div>
                      <div className="ticket-account-row">
                        <span dir="ltr">{method.number}</span>
                        <CopyButton value={method.number} label={method.label} />
                      </div>
                      {link && (
                        <a className="ticket-account-btn" href={link} target="_blank" rel="noreferrer">
                          افتح {method.label} وادفع ↗
                        </a>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          <div className="ticket-actions">
            <a className="ticket-wa-btn" href={waHref} target="_blank" rel="noreferrer">مساعدة — تواصل مع البائع واتساب ↗</a>
          </div>
        </section>

        <div className="ticket-divider" />
        <div aria-hidden="true" className="ticket-barcode" style={barcodeStyle(order.code)} />
        <div className="ticket-foot">
          <p>{formatDate(order.created_at)}</p>
          <p>سيتم تأكيد الطلب بالتواصل معك</p>
        </div>

        {order.status === 'delivered' && <p className="ticket-stamp stamp-ok">تم التسليم</p>}
        {order.status === 'cancelled' && <p className="ticket-stamp stamp-bad">ملغي</p>}
      </article>
    </div>
  )
}
