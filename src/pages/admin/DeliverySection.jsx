export default function DeliverySection({ cfg, bind, setCfg, onSave, busy }) {
  function setFact(i, key, value) {
    setCfg((c) => ({ ...c, facts: c.facts.map((f, j) => (j === i ? { ...f, [key]: value } : f)) }))
  }
  function setAccount(i, key, value) {
    setCfg((c) => ({
      ...c,
      payment_accounts: (c.payment_accounts ?? []).map((a, j) => (j === i ? { ...a, [key]: value } : a)),
    }))
  }

  return (
    <form className="admin-card" onSubmit={onSave}>
      <h2>الشحن والدفع</h2>
      <div className="field"><label htmlFor="f-facts-title">عنوان قسم الشحن والدفع</label>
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

      <h2>واتساب المتجر (يظهر في تذكرة الطلب)</h2>
      <div className="field"><label htmlFor="f-whatsapp">رقم الواتساب بالصيغة الدولية</label>
        <input id="f-whatsapp" dir="ltr" inputMode="tel" placeholder="20xxxxxxxxxx"
          value={cfg.whatsapp_number ?? ''} onChange={bind('whatsapp_number')} /></div>

      <h2>حسابات التحويل (تظهر في التذكرة)</h2>
      <p className="page-sub">اتركها فارغة لو البيع عند الاستلام فقط.</p>
      {(cfg.payment_accounts ?? []).map((a, i) => (
        <div className="admin-offer" key={`pay-${i}`}>
          <div className="field-row">
            <div className="field"><label>الاسم (مثلًا InstaPay)</label>
              <input value={a.label ?? ''} onChange={(e) => setAccount(i, 'label', e.target.value)} /></div>
            <div className="field"><label>اسم صاحب الحساب</label>
              <input value={a.holder ?? ''} onChange={(e) => setAccount(i, 'holder', e.target.value)} /></div>
          </div>
          <div className="field"><label>رقم الحساب</label>
            <input dir="ltr" value={a.number ?? ''} onChange={(e) => setAccount(i, 'number', e.target.value)} /></div>
          <div className="field"><label>رابط الدفع (اختياري)</label>
            <input dir="ltr" placeholder="https://…" value={a.url ?? ''} onChange={(e) => setAccount(i, 'url', e.target.value)} /></div>
          <button type="button" className="mini-btn"
            onClick={() => setCfg((c) => ({ ...c, payment_accounts: c.payment_accounts.filter((_, j) => j !== i) }))}>
            حذف الحساب
          </button>
        </div>
      ))}
      <button type="button" className="cta-btn secondary"
        onClick={() => setCfg((c) => ({ ...c, payment_accounts: [...(c.payment_accounts ?? []), { label: '', number: '', holder: '', url: '' }] }))}>
        + حساب تحويل جديد
      </button>

      <button type="submit" className="cta-btn admin-save" disabled={busy}>
        {busy ? 'جاري الحفظ…' : 'حفظ إعدادات الشحن والدفع'}
      </button>
    </form>
  )
}
