// Hardcoded on purpose: transfer accounts and the seller's phone live in
// source, not the database, so a compromised admin session or DB write cannot
// swap in a foreign wallet. Changing them means changing this file and
// redeploying.
export const PAYMENT_ACCOUNTS = [
  {
    label: 'Vodafone Cash',
    number: '01050217388',
    holder: 'منى',
    url: null,
    logo: '/pay/vodafone-cash.jpg',
  },
  {
    label: 'InstaPay',
    number: '01050217388',
    holder: 'منى',
    url: 'https://www.instapay.com.eg',
    logo: '/pay/instapay.png',
  },
]

// Seller contact for help and "talk to the seller" buttons.
export const SELLER_PHONE = '01050217388'

/** Egyptian mobile → international digits for wa.me. */
export function waNumber(phone = SELLER_PHONE) {
  const digits = String(phone).replace(/\D/g, '')
  return digits.startsWith('20') ? digits : `20${digits.replace(/^0/, '')}`
}

export function sellerWhatsApp(text = 'مرحباً، عندي استفسار عن الطلب:') {
  return `https://wa.me/${waNumber()}?text=${encodeURIComponent(text)}`
}
