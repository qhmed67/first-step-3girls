/**
 * Guards the currency label against junk (a price typed into the field
 * once produced "350 350ج.م" on the page). Anything longer than a short
 * symbol, or containing digits, falls back to the Egyptian pound.
 */
export function displayCurrency(raw) {
  const value = typeof raw === 'string' ? raw.trim() : ''
  if (!value || value.length > 5 || /\d/.test(value)) return 'ج.م'
  return value
}

/**
 * One price display rule for the storefront and the admin mirror.
 *
 * current: السعر بعد الخصم — the selected offer's price, else config.price.
 * old:     السعر (الأصلي قبل الخصم) — config.old_price, shown struck only
 *          when it is really higher (otherwise no sale at all).
 * percent: the discount, when a sale exists.
 */
export function priceDisplay(config, offer) {
  const current = Number(offer?.price ?? config?.price ?? 0)
  const rawOld = config?.old_price
  const oldNum = rawOld === null || rawOld === undefined || rawOld === '' ? null : Number(rawOld)
  const old = oldNum !== null && Number.isFinite(oldNum) && oldNum > current ? oldNum : null
  const percent = old ? Math.round((1 - current / old) * 100) : 0
  return { current, old, percent }
}
