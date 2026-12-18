// Shared shipping logic. The server recomputes the same way in create-order;
// this copy only drives the live invoice preview on the product page.
export function isFreeShipping(offer) {
  if (!offer) return false
  if (typeof offer.free_shipping === 'boolean') return offer.free_shipping
  return Number(offer.shipping) === 0
}

/**
 * Returns the fee for a governorate, 0 for free-shipping offers, or null
 * when the seller confirms the fee by phone (on_contact mode).
 */
export function computeShipping(config, governorate, offer) {
  if (isFreeShipping(offer)) return 0
  if (config?.delivery_mode === 'on_contact') return null
  const gov = (governorate || '').trim()
  const zones = Array.isArray(config?.delivery_zones) ? config.delivery_zones : []
  const zone = zones.find((z) => (z.governorates ?? []).map((g) => String(g).trim()).includes(gov))
  if (zone) return Number(zone.price) || 0
  if (gov) return Number(config?.default_shipping ?? 0) || 0
  // Nothing typed yet: preview with the default fee.
  return Number(config?.default_shipping ?? offer?.shipping ?? 0) || 0
}
