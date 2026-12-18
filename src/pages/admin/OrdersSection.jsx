import { useMemo, useState } from 'react'
import { STATUS_LABELS } from '../../components/Ticket'

const FILTERS = [{ id: 'all', label: 'الكل' }, ...Object.entries(STATUS_LABELS).map(([id, label]) => ({ id, label }))]

function formatDate(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo',
  }).format(date)
}

export default function OrdersSection({ orders, onStatusChange }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')

  const counts = useMemo(() => {
    const map = { all: orders.length }
    for (const o of orders) map[o.status] = (map[o.status] || 0) + 1
    return map
  }, [orders])

  const visible = orders.filter((o) => {
    if (filter !== 'all' && o.status !== filter) return false
    const q = query.trim()
    if (!q) return true
    return o.code.includes(q) || o.phone.includes(q) || o.customer_name.includes(q)
  })

  return (
    <section className="admin-card">
      <h2>الطلبات</h2>
      <div className="admin-filters">
        <input className="admin-search" type="search" placeholder="ابحث برقم الطلب أو رقم الهاتف أو الاسم"
          value={query} onChange={(e) => setQuery(e.target.value)} aria-label="بحث في الطلبات" />
        {FILTERS.filter((f) => f.id === 'all' || counts[f.id]).map((f) => (
          <button key={f.id} type="button" className={filter === f.id ? 'admin-chip active' : 'admin-chip'}
            onClick={() => setFilter(f.id)}>
            {f.label} ({counts[f.id] || 0})
          </button>
        ))}
      </div>

      {visible.length === 0 && <p className="page-sub" style={{ marginTop: 14 }}>لا توجد طلبات مطابقة.</p>}

      <div className="admin-orders">
        {visible.map((o) => (
          <div className="admin-order" key={o.code}>
            <div>
              <strong dir="ltr">{o.code}</strong>
              <span> · {formatDate(o.created_at)} · {o.customer_name} ·{' '}
                <a dir="ltr" href={`tel:${o.phone}`}>{o.phone}</a></span>
              <span className="admin-order-sub">{o.governorate} — {o.address}</span>
              <span className="admin-order-sub">{o.product_name_snapshot} · {o.offer_label} × {o.qty} — {o.total} {o.currency}</span>
            </div>
            <select aria-label={`حالة الطلب ${o.code}`} value={o.status}
              onChange={(e) => onStatusChange(o, e.target.value)}>
              {Object.entries(STATUS_LABELS).map(([id, label]) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
          </div>
        ))}
      </div>
    </section>
  )
}
