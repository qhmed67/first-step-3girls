import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router'
import ProductPage from './pages/ProductPage'
import FloatingWhatsApp from './components/FloatingWhatsApp'

// Admin and account screens load on demand; the product page stays lean.
const MyOrders = lazy(() => import('./pages/MyOrders'))
const Privacy = lazy(() => import('./pages/Privacy'))
const Terms = lazy(() => import('./pages/Terms'))
const AdminLogin = lazy(() => import('./pages/AdminLogin'))
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'))

export default function App() {
  const { pathname } = useLocation()
  // Customer-facing pages only: the admin area stays clean.
  const showWhatsApp = !pathname.startsWith('/admin')
  return (
    <>
      <Suspense fallback={<main className="container narrow"><p className="page-sub">جاري التحميل…</p></main>}>
        <Routes>
          <Route path="/" element={<ProductPage />} />
          <Route path="/my-orders" element={<MyOrders />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/admin/:section" element={<AdminDashboard />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      {showWhatsApp && <FloatingWhatsApp raised={pathname === '/'} />}
    </>
  )
}
