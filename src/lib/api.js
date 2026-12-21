import { getSupabase, getDeviceSupabase, getClientId, hasBackend } from './supabase'
import { DEFAULT_CONFIG } from './defaultConfig'
import { displayCurrency } from './pricing'

export { hasBackend }

export async function fetchConfig() {
  const supabase = getSupabase()
  if (!supabase) return DEFAULT_CONFIG
  const { data, error } = await supabase
    .from('product_config')
    .select('*')
    .eq('id', 1)
    .maybeSingle()
  if (error || !data) return DEFAULT_CONFIG
  // Bundled photo shows until the admin uploads real ones to storage.
  const images = data.images?.length ? data.images : DEFAULT_CONFIG.images
  return { ...DEFAULT_CONFIG, ...data, images, currency: displayCurrency(data.currency) }
}

/** Local seed paths start with `/`; storage paths resolve to public URLs. */
export function imageUrl(path) {
  if (!path) return ''
  if (path.startsWith('/') || path.startsWith('http')) return path
  const supabase = getSupabase()
  if (!supabase) return ''
  return supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl
}

async function functionError(error) {
  // supabase-js wraps the real response; read error code for a generic message.
  try {
    const body = await error.context.clone().json()
    return body?.error ?? 'server_error'
  } catch {
    return 'server_error'
  }
}

/**
 * Creates an order through the Edge Function. Pricing, Turnstile and the
 * 30-second rate limit are enforced server-side; the client never sends prices.
 */
export async function createOrder({ customer, offerId, turnstileToken, idempotencyKey }) {
  const supabase = getSupabase()
  if (!supabase) throw new Error('backend_not_configured')
  const { data, error } = await supabase.functions.invoke('create-order', {
    body: {
      customer,
      offer_id: offerId,
      turnstile_token: turnstileToken ?? null,
      client_id: getClientId(),
      idempotency_key: idempotencyKey,
    },
  })
  if (error) {
    const code = await functionError(error)
    const err = new Error(code)
    err.code = code
    throw err
  }
  return data
}

/** This device's orders, filtered by RLS through the x-client-id header. */
export async function fetchMyOrders() {
  const supabase = getDeviceSupabase()
  if (!supabase) return []
  const { data, error } = await supabase
    .from('orders')
    .select(
      'code, status, product_name_snapshot, offer_label, qty, subtotal, shipping, total, currency, customer_name, phone, governorate, address, created_at',
    )
    .eq('client_id', getClientId())
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) throw error
  return data ?? []
}

/**
 * Runs `onChange` whenever the admin saves the product config.
 * Realtime gives an instant signal; the caller usually reloads the page.
 * Returns an unsubscribe function.
 */
export function subscribeConfigChanges(onChange) {
  const supabase = getSupabase()
  if (!supabase) return () => {}
  const channel = supabase
    .channel('product-config-changes')
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'product_config' }, () => onChange())
    .subscribe()
  return () => { supabase.removeChannel(channel) }
}

export function rememberOrder(order) {
  try {
    const saved = JSON.parse(localStorage.getItem('monly_my_orders') || '[]')
    saved.unshift({ code: order.code, status: order.status, at: Date.now() })
    localStorage.setItem('monly_my_orders', JSON.stringify(saved.slice(0, 50)))
  } catch {
    // Device list is a fallback display aid; the database read is authoritative.
  }
}
