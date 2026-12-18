import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { getSupabase, hasBackend } from '../lib/supabase'
import Turnstile from '../components/Turnstile'

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY

async function isAdmin(supabase, userId) {
  const { data } = await supabase.from('admins').select('user_id').eq('user_id', userId).maybeSingle()
  return Boolean(data)
}

export default function AdminLogin() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [token, setToken] = useState(null)
  const [resetKey, setResetKey] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const supabase = getSupabase()
    if (!supabase) return
    supabase.auth.getSession().then(async ({ data }) => {
      const user = data.session?.user
      if (user && (await isAdmin(supabase, user.id))) navigate('/admin', { replace: true })
    })
  }, [navigate])

  async function onSubmit(event) {
    event.preventDefault()
    setError('')
    if (SITE_KEY && !token) { setError('أكمل التحقق الشامل أولًا'); return }
    const supabase = getSupabase()
    if (!supabase) { setError('لوحة الإدارة غير مفعلة حاليًا'); return }
    setBusy(true)
    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
      options: token ? { captchaToken: token } : undefined,
    })
    setToken(null)
    setResetKey((k) => k + 1)
    setBusy(false)
    // One generic message: never reveal whether the email exists (A07).
    if (signInError || !data.user) { setError('بيانات الدخول غير صحيحة'); return }
    if (!(await isAdmin(supabase, data.user.id))) {
      await supabase.auth.signOut()
      setError('بيانات الدخول غير صحيحة')
      return
    }
    navigate('/admin', { replace: true })
  }

  return (
    <main className="container narrow">
      <a href="/" aria-label="Monly"><img src="/logo.webp" alt="Monly" className="brand-logo-img" /></a>
      <h1 className="page-title">دخول الإدارة</h1>
      <p className="page-sub">لوحة تعديل المنتج وإدارة الطلبات.</p>
      {!hasBackend() && <p className="form-error">لوحة الإدارة غير مفعلة حاليًا.</p>}
      <form className="admin-card" onSubmit={onSubmit} noValidate>
        <div className="field">
          <label htmlFor="email">البريد الإلكتروني</label>
          <input id="email" type="email" autoComplete="username" dir="ltr"
            value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="password">كلمة المرور</label>
          <input id="password" type="password" autoComplete="current-password" dir="ltr"
            value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        <Turnstile siteKey={SITE_KEY} onToken={setToken} resetKey={resetKey} />
        {error && <p className="form-error" role="alert">{error}</p>}
        <button type="submit" className="cta-btn" disabled={busy}>
          {busy ? 'جاري الدخول…' : 'دخول'}
        </button>
      </form>
    </main>
  )
}
