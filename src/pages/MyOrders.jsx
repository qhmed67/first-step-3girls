import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { fetchMyOrders, fetchConfig, hasBackend, imageUrl } from '../lib/api'
import Ticket, { STATUS_LABELS } from '../components/Ticket'

function formatDate(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo',
  }).format(date)
}

export default function MyOrders() {
  const [orders, setOrders] = useState(null)
  const [config, setConfig] = useState(null)
  const [error, setError] = useState('')
  const [expandedCode, setExpandedCode] = useState(null)

  useEffect(() => {
    if (!hasBackend()) { setError('backend'); return }
    fetchMyOrders()
      .then(setOrders)
      .catch(() => setError('load'))
    fetchConfig().then(setConfig).catch(() => {})
  }, [])

  return (
    <>
      <header className="header">
        <div className="header-inner">
          <Link to="/" aria-label="Monly"><img src={config?.logo_url ? imageUrl(config.logo_url) : '/logo.webp'} alt="Monly" className="brand-logo-img" /></Link>
          <span className="header-note">طلباتي من هذا الجهاز</span>
        </div>
      </header>

      <main className="container narrow">
        <h1 className="page-title">طلباتي</h1>
        <p className="page-sub">اضغط على أي طلب لعرض تذكرته تحتها.</p>

        {orders === null && !error && <p className="page-sub">جاري التحميل…</p>}
        {error === 'backend' && <p className="form-error">الطلبات غير مفعلة حاليًا.</p>}
        {error === 'load' && <p className="form-error">تعذر تحميل طلباتك. حاول مجددًا.</p>}
        {orders?.length === 0 && (
          <div className="empty-box">
            <p>لا توجد طلبات على هذا الجهاز بعد.</p>
            <Link className="cta-btn" to="/">تصفح المنتج واطلب</Link>
          </div>
        )}

        <div className="myorders-list">
          {(orders ?? []).map((order) => {
            const open = expandedCode === order.code
            return (
              <div className="myorder-item" key={order.code}>
                <button type="button" className="myorder-card" aria-expanded={open}
                  onClick={() => setExpandedCode(open ? null : order.code)}>
                  <span className="myorder-card-top">
                    <span className="order-row-code" dir="ltr">{order.code}</span>
                    <span className={`status-badge st-${order.status}`}>{STATUS_LABELS[order.status] || order.status}</span>
                  </span>
                  <span className="myorder-card-product">{order.product_name_snapshot} · {order.offer_label} × {order.qty}</span>
                  <span className="myorder-card-meta">
                    <span>{formatDate(order.created_at)}</span>
                    <span><b>{order.total} {order.currency || 'ج.م'}</b> · {open ? 'إخفاء التذكرة ▲' : 'عرض التذكرة ▼'}</span>
                  </span>
                </button>
                {open && (
                  <div className="ticket-zone myorder-ticket">
                    <Ticket order={order} logoUrl={config?.logo_url ? imageUrl(config.logo_url) : ''} whatsappNumber={config?.whatsapp_number ?? ''} />
                    <p className="ticket-save-hint">خد لقطة شاشة (Screenshot) للتذكرة واحتفظ بيها في معرض صور موبايلك عشان تراجعها وقت الاستلام.</p>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </main>
    </>
  )
}
