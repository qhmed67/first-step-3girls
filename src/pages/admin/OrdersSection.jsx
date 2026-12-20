import { useEffect, useMemo, useState } from 'react'
import { getSupabase } from '../../lib/supabase'
import Ticket, { STATUS_LABELS } from '../../components/Ticket'

/**
 * Orders screen matching the reference store system: KPI filter cards,
 * search, CSV export (per-order product snapshot), a detail panel per
 * ticket with WhatsApp actions, forward-only status actions with an
 * optional note, and the status timeline from order_events.
 */
const STATUSES = Object.keys(STATUS_LABELS)
const KPI_LABELS = { new: 'جديدة', confirmed: 'تم التأكيد', shipped: 'مع التوصيل', delivered: 'تم التسليم', cancelled: 'ملغي' }

const NEXT_ACTIONS = {
  new: [
    { to: 'confirmed', label: 'تأكيد الطلب' },
    { to: 'cancelled', label: 'إلغاء الطلب' },
  ],
  confirmed: [
    { to: 'shipped', label: 'تم الشحن' },
    { to: 'cancelled', label: 'إلغاء الطلب' },
  ],
  shipped: [{ to: 'delivered', label: 'تم التسليم' }],
  delivered: [],
  cancelled: [],
}

function formatDate(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo',
  }).format(date)
}

function money(order, value) {
  return `${value} ${order.currency || 'ج.م'}`
}

function whatsappUrl(phone, message) {
  let digits = String(phone || '').replace(/\D/g, '')
  if (digits.startsWith('0')) digits = `20${digits.slice(1)}`
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
}

function orderDetailsMessage(order) {
  const amount = order.shipping === null || order.shipping === undefined
    ? `${order.subtotal} ${order.currency || 'ج.م'} + الشحن عند التأكيد`
    : `${order.total} ${order.currency || 'ج.م'}`
  const offerPart = order.offer_label ? ` (${order.offer_label} × ${order.qty})` : ''
  return `مرحباً ${order.customer_name}، بخصوص طلبك ${order.code} من Monly — ${order.product_name_snapshot}${offerPart} بمبلغ ${amount}. نأكد الطلب والعنوان.`
}

function orderStatusMessage(order) {
  const amount = order.shipping === null || order.shipping === undefined
    ? `${order.subtotal} ${order.currency || 'ج.م'} + الشحن عند التأكيد`
    : `${order.total} ${order.currency || 'ج.م'}`
  const head = `مرحباً ${order.customer_name}، تحديث طلبك ${order.code} (${order.product_name_snapshot}) بمبلغ ${amount}: `
  switch (order.status) {
    case 'confirmed': return `${head}تم تأكيد الطلب، وهنجهزه ونبلغك بالشحن.`
    case 'shipped': return `${head}طلبك في الطريق إليك الآن.`
    case 'delivered': return `${head}تم تسليم طلبك. شكراً لثقتك فينا.`
    case 'cancelled': return `${head}تم إلغاء الطلب. لو فيه استفسار كلمنا.`
    default: return `${head}استلمنا الطلب وهنأكده معاك في أقرب وقت.`
  }
}

function StatusBadge({ status }) {
  return <span className={`status-badge st-${status}`}>{STATUS_LABELS[status]}</span>
}

function OrderDetail({ order, onClose, onStatusChange }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')
  const [events, setEvents] = useState([])
  const [ticketOpen, setTicketOpen] = useState(false)

  useEffect(() => {
    const supabase = getSupabase()
    if (!supabase) return undefined
    let alive = true
    supabase.from('order_events').select('*').eq('order_id', order.id)
      .order('at', { ascending: false })
      .then(({ data }) => { if (alive) setEvents(data ?? []) })
    return () => { alive = false }
  }, [order.id, order.status])

  const actions = NEXT_ACTIONS[order.status] ?? []
  const waDetails = whatsappUrl(order.phone, orderDetailsMessage(order))
  const waStatus = whatsappUrl(order.phone, orderStatusMessage(order))

  async function change(to) {
    setBusy(to)
    setError('')
    const ok = await onStatusChange(order, to, note)
    setBusy(null)
    if (ok) setNote('')
    else setError('مش قادر أعدّل الطلب. جرّب تاني.')
  }

  return (
    <div className="order-detail">
      <div className="order-detail-inner">
        <div className="detail-head">
          <div>
            <p className="order-row-code" dir="ltr">{order.code}</p>
            <p className="orders-sub">{formatDate(order.created_at)}</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <StatusBadge status={order.status} />
            <button type="button" className="detail-close" onClick={onClose} aria-label="إغلاق">×</button>
          </div>
        </div>

        <div className="detail-body">
          <section>
            <h3>العميل</h3>
            <p style={{ fontWeight: 700 }}>{order.customer_name}</p>
            <p dir="ltr" style={{ textAlign: 'right', color: 'var(--secondary)' }}>{order.phone}</p>
            <p style={{ color: 'var(--secondary)' }}>{order.governorate}</p>
            <p className="detail-address">{order.address || 'مفيش عنوان مسجل.'}</p>
            <div className="order-actions-row">
              <a className="wa-action" href={waStatus} target="_blank" rel="noreferrer">إرسال حالة الطلب واتساب</a>
              <a className="plain-action" href={waDetails} target="_blank" rel="noreferrer">إرسال تفاصيل المنتج</a>
              <a className="plain-action" href={`tel:${order.phone}`}>اتصال</a>
            </div>
          </section>

          <section>
            <h3>المنتج</h3>
            <div className="ticket-item-row">
              <span className="ticket-item-name">{order.product_name_snapshot}</span>
              <span className="ticket-item-qty" dir="ltr">×{order.qty}</span>
            </div>
            <div className="ticket-item-row ticket-item-sub">
              {order.offer_label ? <span>{order.offer_label}</span> : <span />}
              <span>{money(order, order.subtotal)}</span>
            </div>
            <dl className="ticket-money" style={{ marginTop: 8 }}>
              <div><dt>المنتجات</dt><dd>{money(order, order.subtotal)}</dd></div>
              <div><dt>التوصيل</dt><dd>{order.shipping === null || order.shipping === undefined ? 'يتأكد عبر الهاتف' : order.shipping === 0 ? 'مجاني' : money(order, order.shipping)}</dd></div>
              <div><dt>المبلغ عند الاستلام</dt><dd>{money(order, order.total)}</dd></div>
            </dl>
          </section>

          <section>
            <button type="button" className="ticket-fold-head" aria-expanded={ticketOpen}
              onClick={() => setTicketOpen((v) => !v)}>
              <span>التذكرة — كما تظهر للعميل</span>
              <span>{ticketOpen ? 'إخفاء ▲' : 'عرض ▼'}</span>
            </button>
            {ticketOpen && (
              <div className="ticket-zone" style={{ padding: '14px 6px', marginTop: 8 }}>
                <Ticket order={order} />
              </div>
            )}
          </section>

          {actions.length > 0 && (
            <section>
              <h3>تغيير الحالة</h3>
              <div className="field" style={{ marginTop: 0 }}>
                <input value={note} onChange={(e) => setNote(e.target.value)}
                  placeholder="ملاحظة اختيارية على التغيير" aria-label="ملاحظة على التغيير" />
              </div>
              <div className="status-actions" style={{ marginTop: 10 }}>
                {actions.map((a) => (
                  <button key={a.to} type="button"
                    className={a.to === 'cancelled' ? 'status-action-btn danger' : 'status-action-btn'}
                    disabled={busy !== null} onClick={() => change(a.to)}>
                    {busy === a.to ? '…' : a.label}
                  </button>
                ))}
              </div>
              {error && <p className="form-error" role="alert">{error}</p>}
            </section>
          )}

          {events.length > 0 && (
            <section>
              <h3>سجل الحالة</h3>
              <ol className="event-list">
                {events.map((ev) => (
                  <li key={ev.id}>
                    <b>{STATUS_LABELS[ev.to_status] || ev.to_status}</b> · {ev.actor} · {formatDate(ev.at)}
                    {ev.note && <span style={{ display: 'block', color: 'var(--muted)' }}>{ev.note}</span>}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}

export default function OrdersSection({ orders, onStatusChange, onRefresh, onDeleteAll }) {
  const [statusFilter, setStatusFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState(null)

  const counts = useMemo(() => {
    const map = { all: orders.length }
    for (const o of orders) map[o.status] = (map[o.status] || 0) + 1
    return map
  }, [orders])

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase()
    return orders.filter((order) => {
      if (statusFilter !== 'all' && order.status !== statusFilter) return false
      if (!term) return true
      return [order.code, order.customer_name, order.phone, order.address, order.governorate, order.product_name_snapshot]
        .join(' ').toLowerCase().includes(term)
    })
  }, [orders, search, statusFilter])

  const selected = orders.find((o) => o.id === selectedId) ?? null

  function exportCsv() {
    const header = ['code', 'status', 'name', 'phone', 'governorate', 'address', 'product_name', 'offer', 'qty', 'subtotal', 'shipping', 'total', 'currency', 'created_at']
    // Customer-typed fields can start with = + - @ and run as formulas in
    // Excel; prefix them so a CSV opened by the owner stays inert data.
    const escape = (value) => {
      let text = String(value ?? '')
      if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
      return `"${text.replaceAll('"', '""')}"`
    }
    const rows = filtered.map((order) => [
      order.code,
      STATUS_LABELS[order.status] || order.status,
      order.customer_name,
      order.phone,
      order.governorate,
      order.address,
      order.product_name_snapshot,
      order.offer_label,
      order.qty,
      order.subtotal,
      order.shipping === null || order.shipping === undefined ? 'pending phone confirmation' : order.shipping,
      order.total,
      order.currency || 'ج.م',
      order.created_at,
    ].map(escape).join(','))
    const blob = new Blob(['\uFEFF' + [header.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `monly-orders-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <section>
      <div className="orders-head">
        <div>
          <h2>الطلبات</h2>
          <p className="orders-sub">{filtered.length} من {orders.length} طلب · بيتم التحديث كل 20 ثانية</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="export-btn" onClick={() => onRefresh?.()}>تحديث</button>
          <button type="button" className="export-btn" onClick={exportCsv} disabled={filtered.length === 0}>تصدير CSV</button>
          <button type="button" className="danger-btn" onClick={onDeleteAll} disabled={orders.length === 0}>
            حذف كل الطلبات
          </button>
        </div>
      </div>

      <div className="orders-kpis">
        {STATUSES.map((status) => (
          <button key={status} type="button"
            className={statusFilter === status ? 'order-kpi active' : 'order-kpi'}
            onClick={() => setStatusFilter(statusFilter === status ? 'all' : status)}>
            <b>{counts[status] ?? 0}</b>
            <span>{KPI_LABELS[status]}</span>
          </button>
        ))}
      </div>

      <div className="admin-filters">
        <input className="admin-search" type="search" value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحث بالكود، الاسم، الموبايل، المنتج، أو العنوان" aria-label="بحث في الطلبات" />
        <select className="admin-search" style={{ flex: '0 0 180px' }} value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)} aria-label="فلترة بالحالة">
          <option value="all">كل الحالات</option>
          {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
        </select>
      </div>

      <div className="orders-grid">
        <div>
          {filtered.length === 0 ? (
            <p className="page-sub" style={{ border: '1px solid var(--border)', background: '#fff', padding: 24, textAlign: 'center' }}>
              مفيش طلبات مطابقة.
            </p>
          ) : (
            <ul className="order-list">
              {filtered.map((order) => (
                <li key={order.id}>
                  <button type="button"
                    className={selectedId === order.id ? 'order-row selected' : 'order-row'}
                    onClick={() => setSelectedId(order.id)}>
                    <span className="order-row-top">
                      <span className="order-row-code" dir="ltr">{order.code}</span>
                      <StatusBadge status={order.status} />
                    </span>
                    <span style={{ display: 'block', marginTop: 4, fontWeight: 700 }}>{order.customer_name}</span>
                    <span dir="ltr" style={{ display: 'block', textAlign: 'right', fontSize: 12, color: 'var(--secondary)' }}>{order.phone}</span>
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {order.governorate} — {order.address}
                    </span>
                    <span style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginTop: 4 }}>
                      <b>{money(order, order.total)}</b>
                      <span style={{ color: 'var(--muted)' }}>{formatDate(order.created_at)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {selected ? (
          <OrderDetail key={selected.id} order={selected}
            onClose={() => setSelectedId(null)} onStatusChange={onStatusChange} />
        ) : (
          <div className="orders-sub" style={{ border: '1px dashed var(--border)', padding: 40, textAlign: 'center', background: '#fff' }}>
            اختار طلب من القائمة عشان تشوف التفاصيل وتغيّر حالته.
          </div>
        )}
      </div>
    </section>
  )
}
