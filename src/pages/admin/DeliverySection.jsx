import { GOVERNORATES } from '../../lib/governorates'

export default function DeliverySection({ cfg, bind, setCfg, onSave, busy }) {
  const zones = cfg.delivery_zones ?? []
  const mode = cfg.delivery_mode === 'on_contact' ? 'on_contact' : 'zones'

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
  function setFact(i, key, value) {
    setCfg((c) => ({ ...c, facts: c.facts.map((f, j) => (j === i ? { ...f, [key]: value } : f)) }))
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
          {zones.map((z, i) => (
            <div className="admin-offer" key={i}>
              <div className="field-row">
                <div className="field"><label>اسم المجموعة</label>
                  <input value={z.label ?? ''} onChange={(e) => setZone(i, 'label', e.target.value)} /></div>
                <div className="field"><label>سعر الشحن</label>
                  <input type="number" min="0" value={z.price ?? 0} onChange={(e) => setZone(i, 'price', e.target.value)} /></div>
              </div>
              <div className="gov-chips" role="group" aria-label="محافظات المجموعة">
                {GOVERNORATES.map((g) => (
                  <button key={g} type="button"
                    className={(z.governorates ?? []).includes(g) ? 'admin-chip active' : 'admin-chip'}
                    onClick={() => toggleGov(i, g)}>{g}</button>
                ))}
              </div>
              <button type="button" className="mini-btn"
                onClick={() => setCfg((c) => ({ ...c, delivery_zones: c.delivery_zones.filter((_, j) => j !== i) }))}>
                حذف المجموعة
              </button>
            </div>
          ))}
          <button type="button" className="cta-btn secondary"
            onClick={() => setCfg((c) => ({ ...c, delivery_zones: [...(c.delivery_zones ?? []), { label: '', price: 0, governorates: [] }] }))}>
            + مجموعة جديدة
          </button>
          <div className="field"><label htmlFor="f-default-shipping">سعر باقي المحافظات (غير المختارة)</label>
            <input id="f-default-shipping" type="number" min="0"
              value={cfg.default_shipping ?? 0} onChange={bind('default_shipping')} /></div>
        </>
      )}

      <h2>واتساب المتجر (يظهر في تذكرة الطلب)</h2>
      <div className="field"><label htmlFor="f-whatsapp">رقم الواتساب بالصيغة الدولية</label>
        <input id="f-whatsapp" dir="ltr" inputMode="tel" placeholder="20xxxxxxxxxx"
          value={cfg.whatsapp_number ?? ''} onChange={bind('whatsapp_number')} /></div>

      <h2>أسطر الشحن والدفع (تظهر تحت المنتج)</h2>
      <div className="field"><label htmlFor="f-facts-title">عنوان القسم</label>
        <input id="f-facts-title" value={cfg.facts_title ?? ''} onChange={bind('facts_title')} /></div>
      {(cfg.facts ?? []).map((f, i) => (
        <div className="field-row" key={`fact-${i}`}>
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
        {busy ? 'جاري الحفظ…' : 'حفظ إعدادات الشحن والدفع'}
      </button>
    </form>
  )
}
