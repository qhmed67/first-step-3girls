import { useState } from 'react'
import { GOVERNORATES } from '../../lib/governorates'

export default function DeliverySection({ cfg, bind, setCfg, onSave, busy }) {
  const zones = cfg.delivery_zones ?? []
  const mode = cfg.delivery_mode === 'on_contact' ? 'on_contact' : 'zones'
  // Zones fold by default (first one open) so many groups never flood the screen.
  const [openZones, setOpenZones] = useState(() => new Set(zones.length ? [0] : []))
  function toggleZone(i) {
    setOpenZones((cur) => {
      const next = new Set(cur)
      if (next.has(i)) next.delete(i)
      else next.add(i)
      return next
    })
  }

  function setZone(i, key, value) {
    setCfg((c) => ({
      ...c,
      delivery_zones: (c.delivery_zones ?? []).map((z, j) => (j === i ? { ...z, [key]: value } : z)),
    }))
  }
  function toggleGov(i, gov) {
    setCfg((c) => ({
      ...c,
      delivery_zones: (c.delivery_zones ?? []).map((z, j) => {
        if (j !== i) return z
        const has = (z.governorates ?? []).includes(gov)
        return { ...z, governorates: has ? z.governorates.filter((g) => g !== gov) : [...(z.governorates ?? []), gov] }
      }),
    }))
  }
  return (
    <form className="admin-card" onSubmit={onSave}>
      <h2>طريقة حساب الشحن</h2>
      <div className="offers" role="radiogroup" aria-label="طريقة حساب الشحن">
        <button type="button" role="radio" aria-checked={mode === 'zones'}
          className={mode === 'zones' ? 'mode-option selected' : 'mode-option'}
          onClick={() => setCfg((c) => ({ ...c, delivery_mode: 'zones' }))}>
          <span className="offer-radio" aria-hidden="true" />
          <span className="offer-main"><strong>حسب المحافظة</strong>
            <small>كل مجموعة محافظات لها سعر، وباقي المحافظات بسعر افتراضي</small></span>
        </button>
        <button type="button" role="radio" aria-checked={mode === 'on_contact'}
          className={mode === 'on_contact' ? 'mode-option selected' : 'mode-option'}
          onClick={() => setCfg((c) => ({ ...c, delivery_mode: 'on_contact' }))}>
          <span className="offer-radio" aria-hidden="true" />
          <span className="offer-main"><strong>عند التواصل</strong>
            <small>الشحن يُحسب ويُؤكَّد من البائع عند مكالمة العميل</small></span>
        </button>
      </div>

      {mode === 'zones' && (
        <>
          <h2>مجموعات المحافظات</h2>
          {zones.map((z, i) => {
            const isOpen = openZones.has(i)
            const govs = z.governorates ?? []
            return (
              <div className="admin-offer" key={i}>
                <button type="button" className="zone-head" aria-expanded={isOpen} onClick={() => toggleZone(i)}>
                  <span className="zone-head-text">
                    <b>{z.label || 'مجموعة جديدة'}</b>
                    <small>{z.price ?? 0} {cfg.currency || 'ج.م'} · {govs.length} محافظة{govs.length ? ` — ${govs.join('، ')}` : ''}</small>
                  </span>
                  <span aria-hidden="true">{isOpen ? '▲' : '▼'}</span>
                </button>
                {isOpen && (
                  <>
                    <div className="field-row">
                      <div className="field"><label>اسم المجموعة</label>
                        <input value={z.label ?? ''} onChange={(e) => setZone(i, 'label', e.target.value)} /></div>
                      <div className="field"><label>سعر الشحن</label>
                        <input type="number" min="0" value={z.price ?? 0} onChange={(e) => setZone(i, 'price', e.target.value)} /></div>
                    </div>
                    <div className="gov-chips" role="group" aria-label="محافظات المجموعة">
                      {GOVERNORATES.map((g) => (
                        <button key={g} type="button"
                          className={govs.includes(g) ? 'admin-chip active' : 'admin-chip'}
                          onClick={() => toggleGov(i, g)}>{g}</button>
                      ))}
                    </div>
                    <button type="button" className="mini-btn"
                      onClick={() => setCfg((c) => ({ ...c, delivery_zones: c.delivery_zones.filter((_, j) => j !== i) }))}>
                      حذف المجموعة
                    </button>
                  </>
                )}
              </div>
            )
          })}
          <button type="button" className="cta-btn secondary"
            onClick={() => setCfg((c) => ({ ...c, delivery_zones: [...(c.delivery_zones ?? []), { label: '', price: 0, governorates: [] }] }))}>
            + مجموعة جديدة
          </button>
          <div className="field"><label htmlFor="f-default-shipping">سعر باقي المحافظات (غير المختارة)</label>
            <input id="f-default-shipping" type="number" min="0"
              value={cfg.default_shipping ?? 0} onChange={bind('default_shipping')} /></div>
        </>
      )}

      <h2>واتساب البائع</h2>
      <div className="field"><label htmlFor="f-whatsapp">رقم الواتساب (يظهر في التذكرة وأزرار المساعدة)</label>
        <input id="f-whatsapp" dir="ltr" inputMode="tel" placeholder="01xxxxxxxxx أو 20xxxxxxxxxx"
          value={cfg.whatsapp_number ?? ''} onChange={bind('whatsapp_number')} /></div>

      <p className="cod-note">أسطر العرض مكون من والشحن والدفع تُعدَّل من تبويب المنتج — في نفس عمودَي الصفحة.</p>

      <button type="submit" className="cta-btn admin-save" disabled={busy}>
        {busy ? 'جاري الحفظ…' : 'حفظ إعدادات الشحن والدفع'}
      </button>
    </form>
  )
}
