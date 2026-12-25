import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { getSupabase, hasBackend } from '../lib/supabase'
import { fetchConfig } from '../lib/api'
import { adminCheck } from '../lib/adminAccess'
import { displayCurrency } from '../lib/pricing'
import { MAX_IMAGES, MAX_IMAGE_BYTES } from '../lib/defaultConfig'
import { lightCompress } from '../lib/imagePrep'
import ImageCropperModal from '../components/ImageCropperModal'
import { uploadProductVideo, validateVideoFile, validDriveFileId, validYouTubeId, validVideoDimensions, parseYouTubeId, preloadGoogleIdentity, startDriveTokenRequest } from '../lib/drive'

const DRIVE_CLIENT_ID = import.meta.env.VITE_GOOGLE_DRIVE_CLIENT_ID
import OrdersSection from './admin/OrdersSection'
import ProductSection from './admin/ProductSection'
import DeliverySection from './admin/DeliverySection'
import AdminsSection from './admin/AdminsSection'

/**
 * Dashboard shell modeled on the reference store: URL-owned sections,
 * orders first. Categories, variants and colors from that store do not
 * belong to a single-product page, so only matching sections exist here.
 */
const SECTIONS = [
  { id: 'orders', label: 'الطلبات' },
  { id: 'product', label: 'المنتج' },
  { id: 'delivery', label: 'الشحن والدفع' },
  { id: 'admins', label: 'اعدادات الأدمن' },
]
const SECTION_IDS = SECTIONS.map((s) => s.id)

function sectionFromPath(pathname) {
  const segment = pathname.split('/').filter(Boolean)[1]
  return SECTION_IDS.includes(segment) ? segment : 'orders'
}

const ORDER_SELECT = 'id, code, status, customer_name, phone, governorate, address, product_name_snapshot, offer_label, qty, subtotal, shipping, total, currency, created_at'

function extOf(file) {
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')
  return ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'].includes(ext) ? ext : 'jpg'
}

export default function AdminDashboard() {
  const navigate = useNavigate()
  const location = useLocation()
  const section = sectionFromPath(location.pathname)
  const [ready, setReady] = useState(false)
  const [userEmail, setUserEmail] = useState('')
  const [cfg, setCfg] = useState(null)
  const [orders, setOrders] = useState([])
  const [adminEmails, setAdminEmails] = useState([])
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [videoBusy, setVideoBusy] = useState(false)
  const [videoProgress, setVideoProgress] = useState(0)
  const removedPaths = useRef(new Set())
  const filePickers = useRef({})
  // Pending crop: { file, kind: 'photo' | 'logo', replaceIndex }. The image
  // never reaches storage until the admin confirms inside the cropper.
  const [cropRequest, setCropRequest] = useState(null)

  async function loadAdminEmails() {
    const supabase = getSupabase()
    if (!supabase) return
    const { data } = await supabase.from('admin_emails').select('email').order('email')
    setAdminEmails((data ?? []).map((row) => row.email))
  }

  async function loadOrders() {
    const supabase = getSupabase()
    if (!supabase) return
    const { data } = await supabase.from('orders').select(ORDER_SELECT)
      .order('created_at', { ascending: false }).limit(100)
    if (data) setOrders(data)
  }

  useEffect(() => {
    const supabase = getSupabase()
    if (!supabase) return undefined
    let alive = true
    supabase.auth.getSession().then(async ({ data }) => {
      const user = data.session?.user
      if (!user) { navigate('/admin/login', { replace: true }); return }
      // Same check as the login page; a mismatch here used to bounce
      // email-allowlisted admins in a silent loop.
      const result = await adminCheck(supabase, user)
      if (result.state !== 'ok') {
        try { sessionStorage.setItem('monly_admin_reason', JSON.stringify(result)) } catch { /* storage may be blocked */ }
        await supabase.auth.signOut()
        navigate('/admin/login', { replace: true })
        return
      }
      if (!alive) return
      setUserEmail(user.email ?? '')
      setReady(true)
      preloadGoogleIdentity()
      loadAdminEmails()
      const [config] = await Promise.all([fetchConfig(), loadOrders()])
      if (!alive) return
      setCfg({
        ...config,
        whatsapp_number: config.whatsapp_number ?? '',
        logo_url: config.logo_url ?? '',
        product_video_id: config.product_video_id ?? '',
        product_youtube_id: config.product_youtube_id ?? '',
        product_video_width: config.product_video_width ?? 0,
        product_video_height: config.product_video_height ?? 0,
        delivery_mode: config.delivery_mode === 'on_contact' ? 'on_contact' : 'zones',
        delivery_zones: config.delivery_zones ?? [],
        default_shipping: config.default_shipping ?? 70,
      })
    })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate])

  // Reference store polls every 20 seconds so new orders appear without reload.
  useEffect(() => {
    if (!ready) return undefined
    const timer = setInterval(() => { loadOrders() }, 20_000)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  const bind = (key) => (e) => setCfg((c) => ({ ...c, [key]: e.target.value }))

  // Gate the pick, then hand it to the cropper. Nothing uploads until
  // the admin confirms the crop, so the wrong version never goes up.
  function requestCrop(file, kind, replaceIndex) {
    if (!file) return
    if (!file.type.startsWith('image/')) { setErr('الملف ليس صورة'); return }
    if (file.size > MAX_IMAGE_BYTES) { setErr('حجم الصورة يتجاوز الحد الأقصى 20 ميجا'); return }
    if (kind === 'photo' && replaceIndex === null && cfg.images.length >= MAX_IMAGES) {
      setErr(`الحد الأقصى ${MAX_IMAGES} صور. استبدل صورة أو احذف واحدة أولًا`)
      return
    }
    setErr(''); setMsg('')
    setCropRequest({ file, kind, replaceIndex: replaceIndex ?? null })
  }

  async function uploadImage(file, replaceIndex) {
    setErr(''); setMsg('')
    if (!file) return
    // Light prep: only shrinks oversized photos or when the re-encode is
    // genuinely smaller; otherwise the original bytes go up untouched.
    const prepared = await lightCompress(file)
    const supabase = getSupabase()
    const path = `products/${crypto.randomUUID()}.${extOf(prepared)}`
    const { error } = await supabase.storage.from('product-images').upload(path, prepared, { contentType: prepared.type })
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

  async function uploadLogo(file) {
    setErr(''); setMsg('')
    if (!file) return
    const prepared = await lightCompress(file)
    const supabase = getSupabase()
    const path = `logo/${crypto.randomUUID()}.${extOf(prepared)}`
    const { error } = await supabase.storage.from('product-images').upload(path, prepared, { contentType: prepared.type })
    if (error) { setErr('فشل رفع اللوجو'); return }
    setCfg((c) => {
      if (c.logo_url) removedPaths.current.add(c.logo_url)
      return { ...c, logo_url: path }
    })
    setMsg('تم رفع اللوجو. احفظ التعديلات لتثبيته على الموقع.')
  }

  function removeLogo() {
    if (cfg.logo_url) removedPaths.current.add(cfg.logo_url)
    setCfg((c) => ({ ...c, logo_url: '' }))
  }

  // Popup must start inside the picker handler, before any await, or the
  // browser blocks it. Validation and upload continue after it opens.
  function onVideoFile(file) {
    if (!file) return
    if (!DRIVE_CLIENT_ID) { setErr('رفع الفيديو غير مربوط بعد: متغير VITE_GOOGLE_DRIVE_CLIENT_ID غير مضبوط في الاستضافة.'); return }
    const tokenPromise = startDriveTokenRequest(DRIVE_CLIENT_ID)
    tokenPromise.catch(() => {})
    void uploadVideo(file, tokenPromise)
  }

  async function uploadVideo(file, tokenPromise) {
    setErr(''); setMsg('')
    const verdict = await validateVideoFile(file)
    if (!verdict.ok) {
      setErr(verdict.reason === 'too_large' ? 'حجم الفيديو يتجاوز الحد الأقصى 200 ميجا'
        : verdict.reason === 'bad_signature' ? 'الملف ليس فيديو صالحاً رغم الامتداد'
        : 'الملف ليس فيديو. الخانة دي للفيديو فقط.')
      return
    }
    setVideoBusy(true); setVideoProgress(0)
    try {
      const { id, shared, accountEmail, width, height } = await uploadProductVideo(file, {
        clientId: DRIVE_CLIENT_ID, tokenPromise,
        siteName: cfg.brand, productName: cfg.product_name,
        onProgress: (p) => setVideoProgress(Math.round(p * 100)),
      })
      setCfg((c) => ({ ...c, product_video_id: id, product_youtube_id: '', product_video_width: width || 0, product_video_height: height || 0 }))
      setMsg(shared
        ? `تم رفع الفيديو على Drive${accountEmail ? ` بحساب ${accountEmail}` : ''}. احفظ التعديلات لتثبيته على الموقع.`
        : 'تم رفع الفيديو، لكن رابط المشاهدة لم يُفعّل. احفظ ثم تحقق من مشاركة الملف في Drive.')
    } catch (err) {
      // Admin-only page: showing the failure code makes the next attempt diagnosable.
      setErr(err?.message === 'popup_closed' || err?.message === 'popup_blocked'
        ? 'المتصفح منع أو أغلق نافذة جوجل. اسمح بالنوافذ المنبثقة لهذا الموقع وحاول مرة أخرى.'
        : `فشل رفع الفيديو على Drive${err?.message ? ` (${err.message})` : ''}. جرّب مرة أخرى.`)
    } finally {
      setVideoBusy(false); setVideoProgress(0)
    }
  }

  function addYouTube(rawUrl, orientation) {
    setErr(''); setMsg('')
    const id = parseYouTubeId(rawUrl)
    if (!id) { setErr('رابط يوتيوب غير صحيح. الصق رابط فيديو يوتيوب أو معرف الفيديو.'); return }
    const portrait = orientation === 'portrait'
    setCfg((c) => ({ ...c, product_video_id: '', product_youtube_id: id, product_video_width: portrait ? 1080 : 1920, product_video_height: portrait ? 1920 : 1080 }))
    setMsg('تمت إضافة فيديو يوتيوب. احفظ التعديلات لتثبيته على الموقع.')
  }

  // Unlinks from the product only; the Drive file stays until deleted there.
  function removeVideo() {
    setCfg((c) => ({ ...c, product_video_id: '', product_youtube_id: '', product_video_width: 0, product_video_height: 0 }))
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
    for (const o of cfg.offers) {
      if (!o.label.trim()) return 'كل عرض لازم له اسم'
      if (!(Number(o.price) >= 0) || !(Number(o.qty) >= 1)) return 'بيانات عرض غير صحيحة'
      if (o.free_shipping === undefined && o.shipping !== undefined && !(Number(o.shipping) >= 0)) return 'بيانات عرض غير صحيحة'
    }
    if (cfg.images.length > MAX_IMAGES) return `الحد الأقصى ${MAX_IMAGES} صور`
    const wa = (cfg.whatsapp_number ?? '').replace(/\D/g, '')
    if (wa && (wa.length < 10 || wa.length > 15)) return 'رقم الواتساب غير صحيح'
    if (cfg.product_video_id && !validDriveFileId(cfg.product_video_id)) return 'بيانات الفيديو غير صحيحة'
    if (cfg.product_youtube_id && !validYouTubeId(cfg.product_youtube_id)) return 'بيانات فيديو يوتيوب غير صحيحة'
    if (!validVideoDimensions(Number(cfg.product_video_width ?? 0), Number(cfg.product_video_height ?? 0))) return 'أبعاد الفيديو غير صحيحة'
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
      currency: displayCurrency(cfg.currency), images: cfg.images, logo_url: cfg.logo_url ?? '',
      product_video_id: validDriveFileId(cfg.product_video_id) ? cfg.product_video_id : '',
      product_youtube_id: validYouTubeId(cfg.product_youtube_id) ? cfg.product_youtube_id : '',
      product_video_width: validVideoDimensions(Number(cfg.product_video_width ?? 0), Number(cfg.product_video_height ?? 0)) ? Number(cfg.product_video_width) : 0,
      product_video_height: validVideoDimensions(Number(cfg.product_video_width ?? 0), Number(cfg.product_video_height ?? 0)) ? Number(cfg.product_video_height) : 0,
      offers: cfg.offers.map((o) => {
        const free = o.free_shipping === undefined ? Number(o.shipping) === 0 : !!o.free_shipping
        return {
          id: o.id || crypto.randomUUID(), label: o.label.trim(), details: o.details ?? '', badge: '',
          qty: 1, price: Number(o.price),
          free_shipping: free, shipping: free ? 0 : Number(o.shipping) || 0,
        }
      }),
      delivery_mode: cfg.delivery_mode === 'on_contact' ? 'on_contact' : 'zones',
      delivery_zones: (cfg.delivery_zones ?? [])
        .filter((z) => (z.governorates ?? []).length > 0)
        .map((z) => ({
          label: z.label?.trim() ?? '', price: Math.max(0, Number(z.price) || 0),
          governorates: z.governorates ?? [],
        })),
      default_shipping: Math.max(0, Number(cfg.default_shipping) || 0),
      contents_title: cfg.contents_title,
      contents: (cfg.contents ?? []).map((s) => String(s).trim()).filter(Boolean),
      facts_title: cfg.facts_title,
      facts: (cfg.facts ?? []).filter((f) => f.label.trim()).map((f) => ({ label: f.label.trim(), value: f.value })),
      footer_note: cfg.footer_note,
      whatsapp_number: (cfg.whatsapp_number ?? '').replace(/\D/g, ''),
      updated_at: new Date().toISOString(),
    }
    const { error } = await supabase.from('product_config').update(payload).eq('id', 1)
    // Surface the real database message (check violations, RLS) instead of
    // a generic failure that hides the cause from the admin.
    if (error) { setBusy(false); setErr(`فشل حفظ التعديلات: ${error.message}`); return }
    // Old photos leave storage only after the new config is live (free-tier hygiene).
    const removed = [...removedPaths.current]
    if (removed.length) {
      const { error: rmError } = await supabase.storage.from('product-images').remove(removed)
      if (rmError) {
        setMsg('تم الحفظ، لكن تعذر حذف صور قديمة من التخزين.')
        setBusy(false)
        return
      }
      removedPaths.current.clear()
      setMsg('تم حفظ التعديلات وحذف الصور القديمة من التخزين.')
    } else {
      setMsg('تم حفظ التعديلات. الموقع يعرضها الآن.')
    }
    setBusy(false)
  }

  async function deleteAllOrders() {
    const sure = window.confirm(
      'تحذير: هيتم حذف كل الطلبات نهائيًا ومش هتقدر ترجعها. التذاكر عند العملاء هتفضل معاهم، لكن السجل عندنا هيتشال. متأكد إنك عايز تحذف الكل؟',
    )
    if (!sure) return
    setErr(''); setMsg('')
    const supabase = getSupabase()
    const { error } = await supabase.from('orders').delete().not('id', 'is', null)
    if (error) { setErr('فشل حذف الطلبات'); return }
    setOrders([])
    setMsg('تم حذف كل الطلبات.')
  }

  async function changeStatus(order, next, note) {
    const supabase = getSupabase()
    const { error } = await supabase.from('orders').update({ status: next }).eq('code', order.code)
    if (error) { setErr('فشل تغيير الحالة'); return false }
    await supabase.from('order_events').insert({
      order_id: order.id, actor: userEmail || 'admin',
      from_status: order.status, to_status: next, note: note?.trim() ? note.trim() : null,
    })
    setOrders((list) => list.map((o) => (o.code === order.code ? { ...o, status: next } : o)))
    return true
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
        <a href="/" aria-label="Monly"><img src="/logo.webp" alt="Monly" className="brand-logo-img" /></a>
        <h1 className="page-title">لوحة الإدارة</h1>
        <span className="page-sub" dir="ltr">{userEmail}</span>
        <button type="button" className="cta-btn secondary admin-logout" onClick={logout}>خروج</button>
      </div>

      <nav className="admin-nav" aria-label="أقسام لوحة الإدارة">
        {SECTIONS.map((s) => (
          <button key={s.id} type="button"
            className={section === s.id ? 'admin-tab active' : 'admin-tab'}
            onClick={() => navigate(`/admin/${s.id}`)}>
            {s.label}
          </button>
        ))}
      </nav>

      {err && <p className="form-error" role="alert">{err}</p>}
      {msg && <p className="ok-box">{msg}</p>}

      {section === 'orders' && (
        <OrdersSection orders={orders} onStatusChange={changeStatus} onRefresh={loadOrders}
          onDeleteAll={deleteAllOrders} />
      )}
      {cropRequest && (
        <ImageCropperModal
          open
          file={cropRequest.file}
          onCancel={() => setCropRequest(null)}
          onConfirm={async (prepared) => {
            const { kind, replaceIndex } = cropRequest
            setCropRequest(null)
            if (kind === 'logo') await uploadLogo(prepared)
            else await uploadImage(prepared, replaceIndex)
          }}
        />
      )}
      {section === 'product' && (
        <ProductSection cfg={cfg} bind={bind} setCfg={setCfg} onSave={onSave} busy={busy}
          onUpload={(file, replaceIndex) => requestCrop(file, 'photo', replaceIndex)}
          onUploadLogo={(file) => requestCrop(file, 'logo', null)}
          onRemoveImage={removeImage} filePickers={filePickers}
          onRemoveLogo={removeLogo}
          onUploadVideo={onVideoFile} onAddYouTube={addYouTube} onRemoveVideo={removeVideo} videoBusy={videoBusy}
          videoProgress={videoProgress} driveConfigured={Boolean(DRIVE_CLIENT_ID)} />
      )}
      {section === 'delivery' && (
        <DeliverySection cfg={cfg} bind={bind} setCfg={setCfg} onSave={onSave} busy={busy} />
      )}
      {section === 'admins' && (
        <AdminsSection emails={adminEmails} selfEmail={userEmail} onChanged={loadAdminEmails}
          cfg={cfg} bind={bind} onSave={onSave} busy={busy} />
      )}
    </main>
  )
}
