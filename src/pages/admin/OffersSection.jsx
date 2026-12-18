export default function OffersSection({ cfg, setCfg, onSave, busy }) {
  function setOffer(i, key, value) {
    setCfg((c) => ({ ...c, offers: c.offers.map((o, j) => (j === i ? { ...o, [key]: value } : o)) }))
  }

  return (
    <form className="admin-card" onSubmit={onSave}>
      <h2>العروض</h2>
      <p className="page-sub">كل عرض له سعر وشحن مستقلان. الأسعار تُحسب في السيرفر من هنا وقت الطلب.</p>
      {cfg.offers.map((o, i) => (
        <div className="admin-offer" key={o.id ?? i}>
          <div className="field"><label>اسم العرض</label>
            <input value={o.label} onChange={(e) => setOffer(i, 'label', e.target.value)} /></div>
          <div className="field"><label>تفاصيل العرض</label>
            <input value={o.details ?? ''} onChange={(e) => setOffer(i, 'details', e.target.value)} /></div>
          <div className="field"><label>شارة العرض (اختياري، مثل: الأكثر طلباً)</label>
            <input value={o.badge ?? ''} onChange={(e) => setOffer(i, 'badge', e.target.value)} /></div>
          <div className="field-row">
            <div className="field"><label>الكمية</label>
              <input type="number" min="1" value={o.qty} onChange={(e) => setOffer(i, 'qty', e.target.value)} /></div>
            <div className="field"><label>السعر</label>
              <input type="number" min="0" value={o.price} onChange={(e) => setOffer(i, 'price', e.target.value)} /></div>
            <div className="field check-field"><label>الشحن</label>
              <label className="check-label">
                <input type="checkbox" checked={!!o.free_shipping || (o.free_shipping === undefined && Number(o.shipping) === 0)}
                  onChange={(e) => setOffer(i, 'free_shipping', e.target.checked)} />
                شحن مجاني لهذا العرض
              </label></div>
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
      <button type="submit" className="cta-btn admin-save" disabled={busy}>
        {busy ? 'جاري الحفظ…' : 'حفظ العروض'}
      </button>
    </form>
  )
}
