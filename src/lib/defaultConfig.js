// Shown until the Supabase product_config row loads (or backend is unset).
// The database row is the source of truth once connected; the admin edits it.
// Defaults stay product-neutral: this store sells one product at a time,
// whatever the admin configures today.
export const DEFAULT_CONFIG = {
  id: 1,
  brand: 'Monly',
  tagline: 'نحن معك دائما',
  kicker: '',
  product_name: 'اسم المنتج',
  bio: 'وصف قصير للمنتج — يكتبه الأدمن من لوحة التحكم.',
  price: 0,
  old_price: null,
  currency: 'ج.م',
  images: ['/logo.webp'],
  offers: [
    { id: 'base', label: 'العرض الأساسي', details: '', qty: 1, price: 0, free_shipping: false },
  ],
  delivery_mode: 'zones',
  delivery_zones: [
    { label: 'القاهرة والجيزة', price: 70, governorates: ['القاهرة', 'الجيزة'] },
  ],
  default_shipping: 70,
  contents_title: 'محتويات المنتج',
  contents: [],
  facts_title: 'الشحن والدفع',
  facts: [
    { label: 'الدفع', value: 'عند الاستلام' },
    { label: 'التوصيل', value: 'خلال ٣ إلى ٥ أيام' },
  ],
  footer_note: 'نحن معك دائما',
  payment_accounts: [],
  whatsapp_number: '',
  product_video_id: '',
  product_youtube_id: '',
  product_video_width: 0,
  product_video_height: 0,
}

export const MAX_IMAGES = 10
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024
