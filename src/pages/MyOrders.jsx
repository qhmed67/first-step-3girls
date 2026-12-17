import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { fetchMyOrders, hasBackend } from '../lib/api'
import Ticket from '../components/Ticket'

export default function MyOrders() {
  const [orders, setOrders] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!hasBackend()) { setError('backend'); return }
    fetchMyOrders()
      .then(setOrders)
      .catch(() => setError('load'))
  }, [])

  return (
    <>
      <header className="header">
        <div className="header-inner">
          <Link className="brand-name" dir="ltr" to="/">Monly</Link>
          <span className="header-note">طلباتي من هذا الجهاز</span>
        </div>
      </header>

      <main className="container narrow">
        <h1 className="page-title">طلباتي</h1>
        <p className="page-sub">الطلبات المسجلة على هذا الجهاز أو المتصفح تظهر هنا تلقائيًا.</p>

        {orders === null && !error && <p className="page-sub">جاري التحميل…</p>}
        {error === 'backend' && <p className="form-error">الطلبات غير مفعلة حاليًا.</p>}
        {error === 'load' && <p className="form-error">تعذر تحميل طلباتك. حاول مجددًا.</p>}
        {orders?.length === 0 && (
          <div className="empty-box">
            <p>لا توجد طلبات على هذا الجهاز بعد.</p>
            <Link className="cta-btn" to="/">تصفح المنتج واطلب</Link>
          </div>
        )}

        <div className="ticket-list">
          {(orders ?? []).map((order) => <Ticket key={order.code} order={order} />)}
        </div>
      </main>
    </>
  )
}
