import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { getSupabase, hasBackend } from '../lib/supabase'
import Turnstile from '../components/Turnstile'

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY

/**
 * Admin gate. Google is the primary path; the password form stays as a
 * fallback until the owner retires it. Both paths end in the same check:
 * the email must be verified and allowlisted (admins row or admin_emails).
 */
async function adminCheck(supabase, user) {
  if (!user) return 'no_user'
  if (!user.email_confirmed_at) return 'unverified'
  const email = (user.email ?? '').toLowerCase()
  const { data: byId } = await supabase.from('admins').select('user_id').eq('user_id', user.id).maybeSingle()
  if (byId) return 'ok'
  if (!email) return 'denied'
  const { data: byEmail } = await supabase.from('admin_emails').select('email').eq('email', email).maybeSingle()
  return byEmail ? 'ok' : 'denied'
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.7v3h3.9c2.2-2.1 3.5-5.1 3.5-8.9z" />
      <path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.7-4.9H1.3v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.3 14.4a7.2 7.2 0 0 1 0-4.6V6.7H1.3a12 12 0 0 0 0 10.8l4-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.7l4 3.1C6.3 6.9 8.9 4.8 12 4.8z" />
    </svg>
  )
}

export default function AdminLogin() {
  const navigate = useNavigate()
  const [checking, setChecking] = useState(true)
  const [notice, setNotice] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [token, setToken] = useState(null)
  const [resetKey, setResetKey] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const supabase = getSupabase()
    if (!supabase) { setChecking(false); return }
    let alive = true
    supabase.auth.getSession().then(async ({ data }) => {
      const user = data.session?.user
      const result = user ? await adminCheck(supabase, user) : 'no_user'
      if (!alive) return
      if (result === 'ok') navigate('/admin', { replace: true })
      else if (result === 'unverified') setNotice('الإيميل مش متفعل. فعّله الأول.')
      else if (result === 'denied') {
        setNotice('الإيميل ده مش مسموح له بالدخول.')
        await supabase.auth.signOut()
      }
      setChecking(false)
    })
    return () => { alive = false }
  }, [navigate])

  async function googleLogin() {
    setError('')
    const supabase = getSupabase()
    if (!supabase) { setError('لوحة الإدارة غير مفعلة حاليًا'); return }
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/admin/login` },
    })
    if (oauthError) setError('تعذر فتح تسجيل الدخول بجوجل')
  }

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
    if (signInError || !data.user) {
      setBusy(false)
      // One generic message: never reveal whether the email exists (A07).
      setError('بيانات الدخول غير صحيحة')
      return
    }
    const result = await adminCheck(supabase, data.user)
    setBusy(false)
    if (result === 'unverified') { setError('الإيميل مش متفعل. فعّله الأول.'); await supabase.auth.signOut(); return }
    if (result !== 'ok') { setError('بيانات الدخول غير صحيحة'); await supabase.auth.signOut(); return }
    navigate('/admin', { replace: true })
  }

  return (
    <main className="container narrow">
      <a href="/" aria-label="Monly"><img src="/logo.webp" alt="Monly" className="brand-logo-img" /></a>
      <h1 className="page-title">دخول الإدارة</h1>
      <p className="page-sub">لوحة تعديل المنتج وإدارة الطلبات.</p>
      {!hasBackend() && <p className="form-error">لوحة الإدارة غير مفعلة حاليًا.</p>}
      {notice && <p className="form-error" role="alert">{notice}</p>}
      {checking ? <p className="page-sub">جاري التحقق…</p> : (
        <>
          <button type="button" className="cta-btn google-btn" onClick={googleLogin}>
            <GoogleIcon /> الدخول بحساب جوجل
          </button>
          <p className="cod-note">بس الإيميلات المسموح لها تقدر تدخل.</p>

          <details className="login-fallback">
            <summary>دخول بكلمة المرور</summary>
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
              <button type="submit" className="cta-btn" disabled={busy}>
                {busy ? 'جاري الدخول…' : 'دخول'}
              </button>
            </form>
          </details>
          {error && <p className="form-error" role="alert">{error}</p>}
        </>
      )}
    </main>
  )
}
