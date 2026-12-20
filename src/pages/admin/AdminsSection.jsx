import { useState } from 'react'
import { getSupabase } from '../../lib/supabase'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/**
 * Allowlist management. An email added here can create an account on first
 * Google login (the before-user-created hook checks the same table) and reach
 * the dashboard. Removing it blocks both.
 */
export default function AdminsSection({ emails, selfEmail, onChanged, cfg, bind, onSave, busy }) {
  const [email, setEmail] = useState('')
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [emailBusy, setEmailBusy] = useState(false)

  async function add(event) {
    event.preventDefault()
    setErr(''); setMsg('')
    const value = email.trim().toLowerCase()
    if (!EMAIL_RE.test(value)) { setErr('إيميل غير صحيح'); return }
    if (emails.includes(value)) { setErr('الإيميل موجود بالفعل'); return }
    setEmailBusy(true)
    const { error } = await getSupabase().from('admin_emails').insert({ email: value })
    setEmailBusy(false)
    if (error) { setErr('فشل إضافة الإيميل'); return }
    setEmail('')
    setMsg('تمت الإضافة. صاحب الإيميل يقدر يدخل بجوجل الآن.')
    onChanged()
  }

  async function remove(value) {
    setErr(''); setMsg('')
    if (value === (selfEmail ?? '').toLowerCase()) {
      setErr('ما تحذفش الإيميل اللي داخل بيه دلوقتي.')
      return
    }
    setEmailBusy(true)
    const { error } = await getSupabase().from('admin_emails').delete().eq('email', value)
    setEmailBusy(false)
    if (error) { setErr('فشل حذف الإيميل'); return }
    setMsg(`تم حذف ${value}. مش هيقدر يدخل تاني.`)
    onChanged()
  }

  return (
    <section className="admin-card">
      <h2>واتساب البائع</h2>
      <form onSubmit={onSave}>
        <div className="field"><label htmlFor="f-whatsapp">رقم الواتساب (يظهر في التذكرة وأزرار المساعدة)</label>
          <input id="f-whatsapp" dir="ltr" inputMode="tel" placeholder="رقم الواتساب"
            value={cfg.whatsapp_number ?? ''} onChange={bind('whatsapp_number')} /></div>
        <button type="submit" className="cta-btn admin-save" disabled={busy}>{busy ? 'جاري الحفظ…' : 'حفظ'}</button>
      </form>

      <h2>إيميلات الأدمن المسموح لها</h2>
      <p className="page-sub">أي إيميل هنا يقدر يعمل حساب بجوجل ويدخل لوحة الإدارة. الإيميلات التانية مرفوضة تلقائيًا.</p>
      <form onSubmit={add} className="admin-filters">
        <input className="admin-search" type="email" dir="ltr" placeholder="someone@gmail.com"
          value={email} onChange={(e) => setEmail(e.target.value)} aria-label="إيميل أدمن جديد" />
        <button type="submit" className="cta-btn" style={{ width: 'auto' }} disabled={emailBusy}>+ إضافة</button>
      </form>
      {err && <p className="form-error" role="alert">{err}</p>}
      {msg && <p className="ok-box">{msg}</p>}
      <ul className="admin-emails">
        {emails.map((value) => (
          <li key={value}>
            <span dir="ltr">{value}</span>
            {value === (selfEmail ?? '').toLowerCase() ? (
              <span className="admin-chip active">أنت</span>
            ) : (
              <button type="button" className="mini-btn" disabled={emailBusy} onClick={() => remove(value)}>حذف</button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
