// Hardcoded on purpose: transfer accounts and the seller's phone live in
// source, not the database, so a compromised admin session or DB write cannot
// swap in a foreign wallet. Changing them means changing this file and
// redeploying.
export const PAYMENT_ACCOUNTS = [
  {
    label: 'محفظة',
    number: '01050217388',
    holder: 'منى',
    logo: '/pay/wallet.png',
  },
  {
    label: 'InstaPay',
    number: '01050217388',
    holder: 'منى',
    logo: '/pay/instapay.jpeg',
  },
]

// Seller contact for help and "talk to the seller" buttons.
export const SELLER_PHONE = '01050217388'

/** Egyptian mobile → international digits for wa.me. */
export function waNumber(phone = SELLER_PHONE) {
  const digits = String(phone).replace(/\D/g, '')
  return digits.startsWith('20') ? digits : `20${digits.replace(/^0/, '')}`
}

export function sellerWhatsApp(text = 'مرحباً، محتاج مساعدة', phone = SELLER_PHONE) {
  return `https://wa.me/${waNumber(phone || SELLER_PHONE)}?text=${encodeURIComponent(text)}`
}
