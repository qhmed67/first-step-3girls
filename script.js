// Monly — honey landing checkout logic
const GOVS = ['القاهرة','الجيزة','الإسكندرية','الدقهلية','البحر الأحمر','البحيرة','الفيوم','الغربية','الإسماعيلية','المنوفية','المنيا','القليوبية','الوادي الجديد','السويس','أسوان','أسيوط','بني سويف','بورسعيد','دمياط','الشرقية','جنوب سيناء','كفر الشيخ','مطروح','قنا','شمال سيناء','سوهاج','الأقصر'];
document.getElementById('govs').innerHTML = GOVS.map(g => `<option value="${g}">`).join('');
document.getElementById('year').textContent = new Date().getFullYear();

// Countdown (1h evergreen, like the original fake_timer_hours=1)
let secs = 59 * 60 + 59;
const cd = document.getElementById('countdown');
setInterval(() => {
  secs = secs > 0 ? secs - 1 : 59 * 60 + 59;
  const m = String(Math.floor(secs / 60)).padStart(2, '0'), s = String(secs % 60).padStart(2, '0');
  cd.textContent = `${m}:${s}`;
}, 1000);

// Offer selection + invoice (650 + 70 shipping | 1300 free shipping, per description)
const fmt = n => n.toLocaleString('en-US');
let order = { qty: 1, price: 650, shipping: 70 };
function renderInvoice() {
  document.getElementById('salePriceVal').textContent = fmt(order.price / order.qty);
  document.getElementById('oldPriceVal').textContent = fmt(order.qty === 1 ? 1000 : 2000);
  document.getElementById('invSubtotal').textContent = fmt(order.price);
  const ship = document.getElementById('invShipping');
  ship.textContent = order.shipping === 0 ? 'شحن مجاني' : `${order.shipping} ج.م`;
  document.getElementById('invTotal').textContent = fmt(order.price + order.shipping);
  document.getElementById('stickyPrice').textContent = `${fmt(order.price)} ج.م`;
}
document.querySelectorAll('.offer').forEach(el => el.addEventListener('click', () => {
  document.querySelectorAll('.offer').forEach(o => o.classList.remove('selected'));
  el.classList.add('selected');
  order = { qty: +el.dataset.qty, price: +el.dataset.price, shipping: +el.dataset.shipping };
  renderInvoice();
}));
renderInvoice();

// Form submit with validation; orders saved locally (no backend on the original either — Easy Orders API)
const form = document.getElementById('orderForm');
const errBox = document.getElementById('formError');
function fail(msg) { errBox.textContent = msg; errBox.hidden = false; errBox.scrollIntoView({ behavior: 'smooth', block: 'center' }); }

form.addEventListener('submit', e => {
  e.preventDefault();
  const data = {
    full_name: document.getElementById('full_name').value.trim(),
    phone: document.getElementById('phone').value.replace(/[\s-]/g, ''),
    government: document.getElementById('government').value.trim(),
    address: document.getElementById('address').value.trim(),
  };
  if (data.full_name.length < 3) return fail('⚠️ من فضلك ادخل اسمك بالكامل');
  if (!/^01[0125]\d{8}$/.test(data.phone)) return fail('⚠️ من فضلك ادخل رقم موبايل مصري صحيح (11 رقم)');
  if (!data.government) return fail('⚠️ من فضلك ادخل المحافظة');
  if (data.address.length < 5) return fail('⚠️ من فضلك ادخل العنوان بالتفصيل');

  errBox.hidden = true;
  const total = order.price + order.shipping;
  const record = { id: 'MO-' + Date.now().toString(36).toUpperCase(), ...data, qty: order.qty, price: order.price, shipping: order.shipping, total, currency: 'EGP', created_at: new Date().toISOString() };
  const orders = JSON.parse(localStorage.getItem('monly_orders') || '[]');
  orders.push(record);
  localStorage.setItem('monly_orders', JSON.stringify(orders));

  document.getElementById('orderRef').textContent = record.id;
  document.getElementById('successSummary').textContent =
    `${record.full_name} — ${order.qty === 1 ? 'كومبو واحد' : 'عرضين'} — الإجمالي ${fmt(total)} ج.م (الدفع عند الاستلام) — ${record.government}`;
  form.hidden = true;
  document.getElementById('successBox').hidden = false;
  document.getElementById('successBox').scrollIntoView({ behavior: 'smooth', block: 'center' });
});

document.getElementById('newOrderBtn').addEventListener('click', () => {
  form.reset(); form.hidden = false;
  document.getElementById('successBox').hidden = true;
});
