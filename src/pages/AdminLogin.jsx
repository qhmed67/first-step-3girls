import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { getSupabase, hasBackend } from '../lib/supabase'

/**
 * Admin gate, Google only. After OAuth the app requires a verified email
 * that is allowlisted in admin_emails (or a matching admins row).
 * Every failure prints a specific reason, never a silent bounce.
 */
async function adminCheck(supabase, user) {
  if (!user) return { state: 'no_user' }
  if (!user.email_confirmed_at) return { state: 'unverified' }
  const email = (user.email ?? '').toLowerCase()
  const { data: byId, error: idError } = await supabase
    .from('admins').select('user_id').eq('user_id', user.id).maybeSingle()
  if (idError) return { state: 'check_failed', detail: idError.message }
  if (byId) return { state: 'ok' }
  if (!email) return { state: 'denied' }
  const { data: byEmail, error: emailError } = await supabase
    .from('admin_emails').select('email').eq('email', email).maybeSingle()
  if (emailError) return { state: 'check_failed', detail: emailError.message }
  return byEmail ? { state: 'ok' } : { state: 'denied', email }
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
  const [error, setError] = useState('')

  const settle = useCallback(async (supabase, user) => {
    const result = await adminCheck(supabase, user)
    switch (result.state) {
      case 'ok':
        navigate('/admin', { replace: true })
        break
      case 'unverified':
        setError('الإيميل مش متفعل عند مقدم الخدمة. فعّله الأول.')
        break
      case 'denied':
        setError(`الإيميل ${result.email ?? ''} مش موجود في قائمة المسموح لهم. اطلب من صاحب المتجر يضيفه.`)
        break
      case 'check_failed':
        setError(`تعذر التحقق من الصلاحية: ${result.detail ?? 'خطأ غير معروف'}`)
        break
      default:
        setError('لم يتم استلام جلسة من جوجل. جرّب الدخول مرة أخرى.')
    }
    setChecking(false)
  }, [navigate])

  useEffect(() => {
    const supabase = getSupabase()
    if (!supabase) { setChecking(false); return undefined }

    // Supabase may return its own OAuth errors in the URL after the redirect.
    const params = new URLSearchParams(window.location.search)
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const urlError = params.get('error_description') || params.get('error')
      || hashParams.get('error_description') || hashParams.get('error')
    if (urlError) {
      setError(`جوجل رفض الدخول: ${urlError}`)
      setChecking(false)
      return undefined
    }

    let alive = true
    // The code exchange after the redirect can finish after mount, so listen
    // for SIGNED_IN instead of checking the session only once.
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!alive || !session?.user) return
      settle(supabase, session.user)
    })
    const startedHere = sessionStorage.getItem('monly_oauth_started') === '1'
    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return
      if (data.session?.user) {
        sessionStorage.removeItem('monly_oauth_started')
        settle(supabase, data.session.user)
        return
      }
      if (startedHere) {
        // We sent the user to Google and came back with nothing: the redirect
        // target is not accepted, so Supabase dropped the session elsewhere.
        sessionStorage.removeItem('monly_oauth_started')
        setError('رجعت من جوجل بدون جلسة. رابط الرجوع (Redirect URL) مش مضبوط في إعدادات Supabase.')
      }
      setChecking(false)
    })
    return () => { alive = false; subscription.subscription.unsubscribe() }
  }, [settle])

  async function googleLogin() {
    setError('')
    const supabase = getSupabase()
    if (!supabase) { setError('لوحة الإدارة غير مفعلة حاليًا'); return }
    sessionStorage.setItem('monly_oauth_started', '1')
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/admin/login` },
    })
    if (oauthError) setError(`تعذر فتح تسجيل الدخول بجوجل: ${oauthError.message}`)
  }

  return (
    <main className="container narrow">
      <a href="/" aria-label="Monly"><img src="/logo.webp" alt="Monly" className="brand-logo-img" /></a>
      <h1 className="page-title">دخول الإدارة</h1>
      <p className="page-sub">لوحة تعديل المنتج وإدارة الطلبات.</p>
      {!hasBackend() && <p className="form-error">لوحة الإدارة غير مفعلة حاليًا.</p>}
      {checking ? <p className="page-sub">جاري التحقق…</p> : (
        <>
          <button type="button" className="cta-btn google-btn" onClick={googleLogin}>
            <GoogleIcon /> الدخول بحساب جوجل
          </button>
          <p className="cod-note">بس الإيميلات المسموح لها تقدر تدخل.</p>
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </main>
  )
}
