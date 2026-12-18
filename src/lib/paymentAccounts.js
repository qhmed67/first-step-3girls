// Hardcoded on purpose: transfer accounts live in source, not the database,
// so a compromised admin session or DB write cannot swap in a foreign wallet.
// Changing an account means changing this file and redeploying.
export const PAYMENT_ACCOUNTS = [
  {
    label: 'InstaPay',
    number: 'ahmedyousseftaha@instapay',
    holder: 'Ahmed Youssef Taha',
    url: 'https://www.instapay.com.eg',
  },
]
