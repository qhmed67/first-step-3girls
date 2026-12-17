import { useState } from 'react'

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

export default function Ticket({ order }) {
  const [copied, setCopied] = useState(false)
  const currency = order.currency || 'ج.م'
  const statusLabel = STATUS_LABELS[order.status] || order.status

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(order.code)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="ticket">
      <div className="ticket-head">
        <div>
          <p className="ticket-label">رقم الطلب</p>
          <p className="ticket-code" dir="ltr">{order.code}</p>
        </div>
        <span className={`ticket-status status-${order.status}`}>{statusLabel}</span>
      </div>

      <button type="button" className="ticket-copy" onClick={copyCode}>
        {copied ? 'تم نسخ الرقم' : 'نسخ رقم الطلب'}
      </button>

      <dl className="ticket-rows">
        <div><dt>المنتج</dt><dd>{order.product_name_snapshot}</dd></div>
        <div><dt>العرض</dt><dd>{order.offer_label} × {order.qty}</dd></div>
        <div><dt>الاسم</dt><dd>{order.customer_name}</dd></div>
        <div><dt>المحافظة</dt><dd>{order.governorate}</dd></div>
        <div><dt>العنوان</dt><dd>{order.address}</dd></div>
        <div><dt>التاريخ</dt><dd>{formatDate(order.created_at)}</dd></div>
      </dl>

      <dl className="ticket-rows ticket-money">
        <div><dt>إجمالي المنتجات</dt><dd>{order.subtotal} {currency}</dd></div>
        <div><dt>الشحن</dt><dd>{order.shipping === 0 ? 'مجاني' : `${order.shipping} ${currency}`}</dd></div>
        <div className="ticket-total"><dt>الإجمالي عند الاستلام</dt><dd>{order.total} {currency}</dd></div>
      </dl>
    </div>
  )
}
