// Shown until the Supabase product_config row loads (or backend is unset).
// The database row is the source of truth once connected; the admin edits it.
export const DEFAULT_CONFIG = {
  id: 1,
  brand: 'Monly',
  tagline: 'عسل بلدي طبيعي · الدفع عند الاستلام',
  kicker: 'عرض كومبو العسل',
  product_name: 'عرض كومبو البركة والتوفير من وزارة الزراعة',
  bio: '٢ كيلو عسل سدر جبلي، ٢ كيلو عسل حبة البركة، ١ كيلو عسل موالح، ١ كيلو عسل برسيم، مع كيس طلع نخيل وكيس حبوب لقاح.',
  price: 650,
  old_price: 1000,
  currency: 'ج.م',
  images: ['/product/honey.png'],
  offers: [
    {
      id: 'combo-1',
      label: 'عرض التوفير المميز — كومبو واحد',
      details: '٦ كيلو عسل + كيس طلع نخيل + كيس حبوب لقاح',
      qty: 1,
      price: 650,
      shipping: 70,
    },
    {
      id: 'combo-2',
      label: 'عرض التوفير الأكبر — عرضين',
      details: '١٢ كيلو عسل + ٢ كيس طلع نخيل + ٢ كيس حبوب لقاح',
      qty: 2,
      price: 1300,
      shipping: 0,
    },
  ],
  contents_title: 'العرض مكون من:',
  contents: [
    '٢ كيلو عسل سدر جبلي',
    '٢ كيلو عسل حبة البركة',
    '١ كيلو عسل موالح',
    '١ كيلو عسل برسيم',
    'كيس طلع نخيل',
    'كيس حبوب لقاح',
  ],
  facts_title: 'الشحن والدفع',
  facts: [
    { label: 'الشحن للعرض الواحد', value: '٧٠ جنيه' },
    { label: 'عرضان معًا', value: 'شحن مجاني لجميع المحافظات' },
    { label: 'التوصيل', value: 'خلال ٣ إلى ٥ أيام' },
    { label: 'الدفع', value: 'عند الاستلام' },
  ],
  footer_note: 'عسل بلدي طبيعي · الدفع عند الاستلام',
}

export const MAX_IMAGES = 3
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024
