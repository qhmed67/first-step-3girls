import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { getSupabase, hasBackend } from '../lib/supabase'
import { fetchConfig, imageUrl } from '../lib/api'
import { MAX_IMAGES, MAX_IMAGE_BYTES } from '../lib/defaultConfig'
import { STATUS_LABELS } from '../components/Ticket'

const STATUSES = Object.keys(STATUS_LABELS)

function extOf(file) {
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')
  return ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'].includes(ext) ? ext : 'jpg'
}

export default function AdminDashboard() {
  const navigate = useNavigate()
  const [ready, setReady] = useState(false)
  const [userEmail, setUserEmail] = useState('')
  const [cfg, setCfg] = useState(null)
  const [orders, setOrders] = useState([])
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const removedPaths = useRef(new Set())
  const filePickers = useRef({})

  useEffect(() => {
    const supabase = getSupabase()
    if (!supabase) return undefined
    let alive = true
    supabase.auth.getSession().then(async ({ data }) => {
      const user = data.session?.user
      if (!user) { navigate('/admin/login', { replace: true }); return }
      const { data: adminRow } = await supabase.from('admins').select('user_id').eq('user_id', user.id).maybeSingle()
      if (!adminRow) {
        await supabase.auth.signOut()
        navigate('/admin/login', { replace: true })
        return
      }
      if (!alive) return
      setUserEmail(user.email ?? '')
      setReady(true)
      const [config, orderData] = await Promise.all([
        fetchConfig(),
        supabase.from('orders').select('id, code, status, customer_name, phone, governorate, address, offer_label, qty, subtotal, shipping, total, currency, created_at')
          .order('created_at', { ascending: false }).limit(100),
      ])
      if (!alive) return
      setCfg(config)
      setOrders(orderData.data ?? [])
    })
    return () => { alive = false }
  }, [navigate])

  function set(key, value) { setCfg((c) => ({ ...c, [key]: value })) }
  function setOffer(i, key, value) {
    setCfg((c) => ({ ...c, offers: c.offers.map((o, j) => (j === i ? { ...o, [key]: value } : o)) }))
  }
  function setFact(i, key, value) {
    setCfg((c) => ({ ...c, facts: c.facts.map((f, j) => (j === i ? { ...f, [key]: value } : f)) }))
  }

  async function uploadImage(file, replaceIndex) {
    setErr(''); setMsg('')
    if (!file.type.startsWith('image/')) { setErr('الملف ليس صورة'); return }
    if (file.size > MAX_IMAGE_BYTES) { setErr('حجم الصورة يتجاوز الحد الأقصى 20 ميجا'); return }
    if (replaceIndex === null && cfg.images.length >= MAX_IMAGES) {
      setErr(`الحد الأقصى ${MAX_IMAGES} صور. استبدل صورة أو احذف واحدة أولًا`)
      return
    }
    const supabase = getSupabase()
    const path = `products/${crypto.randomUUID()}.${extOf(file)}`
    const { error } = await supabase.storage.from('product-images').upload(path, file, { contentType: file.type })
    if (error) { setErr('فشل رفع الصورة'); return }
    setCfg((c) => {
      if (replaceIndex !== null && c.images[replaceIndex] && !c.images[replaceIndex].startsWith('/')) {
        removedPaths.current.add(c.images[replaceIndex])
      }
      const images = [...c.images]
      if (replaceIndex !== null) images[replaceIndex] = path
      else images.push(path)
      return { ...c, images }
    })
    setMsg('تم رفع الصورة. احفظ التعديلات لتثبيتها على الموقع.')
  }

  function removeImage(index) {
    const path = cfg.images[index]
    if (path && !path.startsWith('/')) removedPaths.current.add(path)
    setCfg((c) => ({ ...c, images: c.images.filter((_, i) => i !== index) }))
  }

  function validateSave() {
    if (!cfg.product_name.trim()) return 'اسم المنتج مطلوب'
    if (!(Number(cfg.price) >= 0)) return 'السعر غير صحيح'
    if (cfg.old_price !== null && cfg.old_price !== '' && !(Number(cfg.old_price) >= 0)) return 'السعر قبل الخصم غير صحيح'
    if (!cfg.offers?.length) return 'لازم عرض واحد على الأقل'
    for (const o of cfg.offers) {
      if (!o.label.trim()) return 'كل عرض لازم له اسم'
      if (!(Number(o.price) >= 0) || !(Number(o.shipping) >= 0) || !(Number(o.qty) >= 1)) return 'بيانات عرض غير صحيحة'
    }
    if (cfg.images.length > MAX_IMAGES) return `الحد الأقصى ${MAX_IMAGES} صور`
    return ''
  }

  async function onSave(event) {
    event.preventDefault()
    setErr(''); setMsg('')
    const problem = validateSave()
    if (problem) { setErr(problem); return }
    setBusy(true)
    const supabase = getSupabase()
    // Allowlist only: the client can never write arbitrary columns (A08).
    const payload = {
      brand: cfg.brand, tagline: cfg.tagline, kicker: cfg.kicker,
      product_name: cfg.product_name.trim(), bio: cfg.bio,
      price: Number(cfg.price), old_price: cfg.old_price === '' ? null : Number(cfg.old_price),
      currency: cfg.currency || 'ج.م', images: cfg.images,
      offers: cfg.offers.map((o) => ({
        id: o.id || crypto.randomUUID(), label: o.label.trim(), details: o.details ?? '',
        qty: Number(o.qty) || 1, price: Number(o.price), shipping: Number(o.shipping),
      })),
      contents_title: cfg.contents_title,
      contents: (cfg.contents ?? []).map((s) => String(s).trim()).filter(Boolean),
      facts_title: cfg.facts_title,
      facts: (cfg.facts ?? []).filter((f) => f.label.trim()).map((f) => ({ label: f.label.trim(), value: f.value })),
      footer_note: cfg.footer_note,
      updated_at: new Date().toISOString(),
    }
    const { error } = await supabase.from('product_config').update(payload).eq('id', 1)
    if (error) { setBusy(false); setErr('فشل حفظ التعديلات'); return }
    // Old photos leave storage only after the new config is live (free-tier hygiene).
    const removed = [...removedPaths.current]
    if (removed.length) {
      const { error: rmError } = await supabase.storage.from('product-images').remove(removed)
      if (rmError) {
        setMsg('تم الحفظ، لكن تعذر حذف صور قديمة من التخزين.')
      } else {
        removedPaths.current.clear()
        setMsg('تم حفظ التعديلات وحذف الصور القديمة من التخزين.')
      }
    } else {
      setMsg('تم حفظ التعديلات. الموقع يعرضها الآن.')
    }
    setBusy(false)
  }

  async function changeStatus(order, next) {
    const supabase = getSupabase()
    const { error } = await supabase.from('orders').update({ status: next }).eq('code', order.code)
    if (error) { setErr('فشل تغيير الحالة'); return }
    await supabase.from('order_events').insert({
      order_id: order.id, actor: userEmail || 'admin',
      from_status: order.status, to_status: next, note: null,
    })
    setOrders((list) => list.map((o) => (o.code === order.code ? { ...o, status: next } : o)))
  }

  async function logout() {
    await getSupabase().auth.signOut()
    navigate('/admin/login', { replace: true })
  }

  if (!hasBackend()) return <main className="container narrow"><p className="form-error">لوحة الإدارة غير مفعلة حاليًا.</p></main>
  if (!ready || !cfg) return <main className="container narrow"><p className="page-sub">جاري التحميل…</p></main>

  return (
    <main className="container admin">
      <div className="admin-head">
        <h1 className="page-title">لوحة الإدارة</h1>
        <span className="page-sub" dir="ltr">{userEmail}</span>
        <button type="button" className="cta-btn secondary admin-logout" onClick={logout}>خروج</button>
      </div>
      {err && <p className="form-error" role="alert">{err}</p>}
      {msg && <p className="ok-box">{msg}</p>}

      <form className="admin-card" onSubmit={onSave}>
        <h2>بلوكات المنتج</h2>
        <div className="field"><label htmlFor="f-brand">اسم البراند</label>
          <input id="f-brand" dir="ltr" value={cfg.brand} onChange={(e) => set('brand', e.target.value)} /></div>
        <div className="field"><label htmlFor="f-tagline">سطر البراند الصغير</label>
          <input id="f-tagline" value={cfg.tagline} onChange={(e) => set('tagline', e.target.value)} /></div>
        <div className="field"><label htmlFor="f-kicker">نص صغير فوق الاسم</label>
          <input id="f-kicker" value={cfg.kicker} onChange={(e) => set('kicker', e.target.value)} /></div>
        <div className="field"><label htmlFor="f-name">اسم المنتج</label>
          <input id="f-name" value={cfg.product_name} onChange={(e) => set('product_name', e.target.value)} /></div>
        <div className="field"><label htmlFor="f-bio">نبذة المنتج (bio)</label>
          <textarea id="f-bio" rows="3" value={cfg.bio} onChange={(e) => set('bio', e.target.value)} /></div>
        <div className="field-row">
          <div className="field"><label htmlFor="f-price">السعر الأساسي</label>
            <input id="f-price" type="number" min="0" value={cfg.price} onChange={(e) => set('price', e.target.value)} /></div>
          <div className="field"><label htmlFor="f-old">السعر قبل الخصم</label>
            <input id="f-old" type="number" min="0" value={cfg.old_price ?? ''} onChange={(e) => set('old_price', e.target.value)} /></div>
          <div className="field"><label htmlFor="f-cur">العملة</label>
            <input id="f-cur" value={cfg.currency} onChange={(e) => set('currency', e.target.value)} /></div>
        </div>
        <div className="field"><label htmlFor="f-contents">محتويات العرض (كل سطر عنصر)</label>
          <textarea id="f-contents" rows="6" value={(cfg.contents ?? []).join('\n')}
            onChange={(e) => set('contents', e.target.value.split('\n'))} /></div>
        <div className="field"><label htmlFor="f-footer">نص الفوتر</label>
          <input id="f-footer" value={cfg.footer_note} onChange={(e) => set('footer_note', e.target.value)} /></div>

        <h2>صور المنتج (الحد الأقصى {MAX_IMAGES} صور · 20 ميجا للصورة)</h2>
        <div className="admin-images">
          {cfg.images.map((path, i) => (
            <figure key={`${path}-${i}`} className="admin-image">
              <img src={imageUrl(path)} alt="" />
              <figcaption>
                <button type="button" onClick={() => filePickers.current[i]?.click()}>استبدال</button>
                <button type="button" onClick={() => removeImage(i)}>حذف</button>
              </figcaption>
              <input
                ref={(el) => { filePickers.current[i] = el }}
                type="file" accept="image/*" hidden
                onChange={(e) => { uploadImage(e.target.files[0], i); e.target.value = '' }}
              />
            </figure>
          ))}
          {cfg.images.length < MAX_IMAGES && (
            <label className="admin-image-add">
              + إضافة صورة ({cfg.images.length}/{MAX_IMAGES})
              <input type="file" accept="image/*" hidden
                onChange={(e) => { uploadImage(e.target.files[0], null); e.target.value = '' }} />
            </label>
          )}
        </div>
        <p className="cod-note">عند استبدال صورة أو حذفها ثم الحفظ، تُحذف الصور القديمة من تخزين Supabase تلقائيًا.</p>

        <h2>العروض</h2>
        {cfg.offers.map((o, i) => (
          <div className="admin-offer" key={o.id ?? i}>
            <div className="field"><label>اسم العرض</label>
              <input value={o.label} onChange={(e) => setOffer(i, 'label', e.target.value)} /></div>
            <div className="field"><label>تفاصيل العرض</label>
              <input value={o.details ?? ''} onChange={(e) => setOffer(i, 'details', e.target.value)} /></div>
            <div className="field-row">
              <div className="field"><label>الكمية</label>
                <input type="number" min="1" value={o.qty} onChange={(e) => setOffer(i, 'qty', e.target.value)} /></div>
              <div className="field"><label>السعر</label>
                <input type="number" min="0" value={o.price} onChange={(e) => setOffer(i, 'price', e.target.value)} /></div>
              <div className="field"><label>الشحن (0 = مجاني)</label>
                <input type="number" min="0" value={o.shipping} onChange={(e) => setOffer(i, 'shipping', e.target.value)} /></div>
            </div>
            {cfg.offers.length > 1 && (
              <button type="button" className="mini-btn"
                onClick={() => setCfg((c) => ({ ...c, offers: c.offers.filter((_, j) => j !== i) }))}>
                حذف العرض
              </button>
            )}
          </div>
        ))}
        <button type="button" className="cta-btn secondary"
          onClick={() => setCfg((c) => ({ ...c, offers: [...c.offers, { id: crypto.randomUUID(), label: '', details: '', qty: 1, price: 0, shipping: 0 }] }))}>
          + عرض جديد
        </button>

        <h2>{cfg.facts_title || 'الشحن والدفع'} — أسطر المعلومات</h2>
        {(cfg.facts ?? []).map((f, i) => (
          <div className="field-row" key={i}>
            <div className="field"><label>العنوان</label>
              <input value={f.label} onChange={(e) => setFact(i, 'label', e.target.value)} /></div>
            <div className="field"><label>القيمة</label>
              <input value={f.value} onChange={(e) => setFact(i, 'value', e.target.value)} /></div>
            <button type="button" className="mini-btn"
              onClick={() => setCfg((c) => ({ ...c, facts: c.facts.filter((_, j) => j !== i) }))}>حذف</button>
          </div>
        ))}
        <button type="button" className="cta-btn secondary"
          onClick={() => setCfg((c) => ({ ...c, facts: [...(c.facts ?? []), { label: '', value: '' }] }))}>
          + سطر جديد
        </button>

        <button type="submit" className="cta-btn admin-save" disabled={busy}>
          {busy ? 'جاري الحفظ…' : 'حفظ التعديلات على الموقع'}
        </button>
      </form>

      <section className="admin-card">
        <h2>آخر الطلبات</h2>
        {orders.length === 0 && <p className="page-sub">لا توجد طلبات بعد.</p>}
        <div className="admin-orders">
          {orders.map((o) => (
            <div className="admin-order" key={o.code}>
              <div>
                <strong dir="ltr">{o.code}</strong>
                <span> · {o.customer_name} · <a dir="ltr" href={`tel:${o.phone}`}>{o.phone}</a></span>
                <span className="admin-order-sub">{o.offer_label} × {o.qty} — {o.total} {o.currency} — {o.governorate}</span>
              </div>
              <select aria-label="حالة الطلب" value={o.status} onChange={(e) => changeStatus(o, e.target.value)}>
                {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
              </select>
            </div>
          ))}
        </div>
      </section>
    </main>
  )
}
