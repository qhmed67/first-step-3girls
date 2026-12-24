import { createClient } from 'npm:@supabase/supabase-js@^2'
import { z } from 'npm:zod@^4'
import { corsHeaders } from '../_shared/cors.ts'
import { clientIp, json, randomOrderCode, sha256Hex } from '../_shared/http.ts'
import { notifyNewOrder } from '../_shared/telegram.ts'

const admin = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  { auth: { persistSession: false } },
)

const uuid = z.string().uuid()

/**
 * Hostnames a Turnstile token may be minted on. TURNSTILE_ALLOWED_HOSTNAMES
 * wins; otherwise the CORS origins; otherwise the production domains.
 * Localhost is never a default: anyone can mint a token on their own
 * machine with the public sitekey and replay it here.
 */
function turnstileAllowedHosts(): Set<string> {
  const configured = (Deno.env.get('TURNSTILE_ALLOWED_HOSTNAMES') ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean)
  if (configured.length) return new Set(configured)
  const hosts = new Set<string>()
  for (const origin of (Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',')) {
    try { hosts.add(new URL(origin.trim()).hostname.toLowerCase()) } catch { /* skip junk origin */ }
  }
  hosts.add('monly-eg.vercel.app')
  hosts.add('first-step-3girls.vercel.app')
  return hosts
}

const bodySchema = z.object({
  customer: z.object({
    name: z.string().trim().min(2).max(80),
    phone: z.string().trim().min(11).max(16),
    governorate: z.string().trim().min(1).max(80),
    address: z.string().trim().min(5).max(240),
  }).strict(),
  offer_id: z.string().min(1).max(120),
  turnstile_token: z.string().max(2048).nullable().optional(),
  client_id: uuid.nullable().optional(),
  idempotency_key: uuid,
  website: z.string().max(0).optional(),
}).strict()

type Offer = { id: string; label: string; details?: string; qty?: number; price: number; shipping?: number; free_shipping?: boolean }
type Zone = { label?: string; price?: number; governorates?: string[] }

/**
 * Turnstile verification. Fails closed: without a configured secret the
 * function refuses orders instead of silently skipping the check.
 */
async function verifyTurnstile(token: string | null | undefined, ip: string): Promise<'ok' | 'not_configured' | 'failed'> {
  const secret = Deno.env.get('TURNSTILE_SECRET_KEY') ?? Deno.env.get('TURNSTILE_SECRET')
  if (!secret) return 'not_configured'
  const value = token?.trim()
  if (!value) return 'failed'
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret, response: value, remoteip: ip }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) {
      console.log('[create-order] siteverify', JSON.stringify({ success: false, errorCodes: [`http_${response.status}`] }))
      return 'failed'
    }
    const result = (await response.json()) as { success?: boolean; hostname?: string; 'error-codes'?: string[] }
    // Log the verdict only: the token and secret never reach the logs.
    console.log('[create-order] siteverify', JSON.stringify({
      success: result.success === true,
      errorCodes: result['error-codes'] ?? [],
    }))
    if (result.success !== true) return 'failed'
    // siteverify only proves the token is valid for this sitekey. A token
    // solved on another hostname (the sitekey is public) must not replay.
    const hostname = (result.hostname ?? '').toLowerCase()
    return turnstileAllowedHosts().has(hostname) ? 'ok' : 'failed'
  } catch (error) {
    console.log('[create-order] siteverify', JSON.stringify({ success: false, errorCodes: ['network_error'] }))
    console.error('[create-order] siteverify request failed', error instanceof Error ? error.message : 'unknown')
    return 'failed'
  }
}

/** Accepts 01xxxxxxxxx or +20xxxxxxxxxx; always stores the local 01 form. */
function normalizePhone(raw: string): string | null {
  const v = raw.replace(/[\s-]/g, '')
  if (/^01[0125][0-9]{8}$/.test(v)) return v
  const intl = v.match(/^(?:\+?20)(1[0125][0-9]{8})$/)
  return intl ? `0${intl[1]}` : null
}

function cleanMoney(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) return null
  return Math.round(n)
}

function orderResponse(row: Record<string, unknown>, created: boolean) {
  return {
    created,
    code: row.code,
    status: row.status,
    product_name_snapshot: row.product_name_snapshot,
    offer_label: row.offer_label,
    qty: row.qty,
    subtotal: row.subtotal,
    shipping: row.shipping,
    total: row.total,
    currency: row.currency,
    customer_name: row.customer_name,
    phone: row.phone,
    governorate: row.governorate,
    address: row.address,
    created_at: row.created_at,
  }
}

Deno.serve(async (req) => {
  const cors = corsHeaders(req)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, cors)

  const maxBodyBytes = 32_768
  const declaredLength = Number(req.headers.get('content-length') ?? '0')
  if (Number.isFinite(declaredLength) && declaredLength > maxBodyBytes) {
    return json({ error: 'body_too_large' }, 413, cors)
  }

  try {
    const rawBody = await req.text()
    if (new TextEncoder().encode(rawBody).byteLength > maxBodyBytes) {
      return json({ error: 'body_too_large' }, 413, cors)
    }
    let payload: unknown
    try { payload = JSON.parse(rawBody) } catch { return json({ error: 'invalid_input' }, 400, cors) }
    const parsed = bodySchema.safeParse(payload)
    if (!parsed.success) {
      return json({ error: 'invalid_input', fields: parsed.error.issues.map((i) => i.path.join('.')) }, 400, cors)
    }
    const body = parsed.data
    if (body.website) return json({ error: 'invalid_input' }, 400, cors)

    const ip = clientIp(req)
    const turnstile = await verifyTurnstile(body.turnstile_token, ip)
    if (turnstile === 'not_configured') {
      console.error('[create-order] TURNSTILE secret is not configured')
      return json({ error: 'turnstile_not_configured' }, 503, cors)
    }
    if (turnstile === 'failed') return json({ error: 'turnstile_failed' }, 403, cors)

    // Salt with the service key (always present here) instead of a weak default.
    const salt = Deno.env.get('IP_HASH_SALT') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? 'no-salt'
    const phone = normalizePhone(body.customer.phone)
    if (!phone) return json({ error: 'invalid_input', fields: ['customer.phone'] }, 400, cors)
    const ipHash = await sha256Hex(`${salt}:${ip}`)
    const phoneHash = await sha256Hex(`${salt}:${phone}`)

    // One order per 30 seconds per IP or phone (sliding window, server-owned).
    const since = new Date(Date.now() - 30_000).toISOString()
    const { count: recentCount, error: recentError } = await admin
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .or(`ip_hash.eq.${ipHash},phone_hash.eq.${phoneHash}`)
      .gte('created_at', since)
    if (recentError) {
      console.error('[create-order] rate check failed')
      return json({ error: 'server_error' }, 500, cors)
    }
    if ((recentCount ?? 0) >= 1) {
      return json({ error: 'rate_limited', retry_after: 30 }, 429, cors)
    }

    // Hourly backstop per IP through the atomic counter.
    const windowStart = new Date(Math.floor(Date.now() / 3_600_000) * 3_600_000).toISOString()
    const { data: hits, error: rateError } = await admin.rpc('bump_rate_limit', {
      p_key: `create-order:${ipHash}`,
      p_window_start: windowStart,
    })
    if (rateError) {
      console.error('[create-order] rate limit failed')
      return json({ error: 'server_error' }, 500, cors)
    }
    if (typeof hits === 'number' && hits > 20) return json({ error: 'rate_limited', retry_after: 60 }, 429, cors)

    // Server owns pricing: read the offer from config, never trust the client.
    const { data: config, error: configError } = await admin
      .from('product_config')
      .select('product_name, price, currency, offers, delivery_mode, delivery_zones, default_shipping')
      .eq('id', 1)
      .maybeSingle()
    if (configError || !config) {
      console.error('[create-order] config unavailable')
      return json({ error: 'server_error' }, 500, cors)
    }
    const offers = Array.isArray(config.offers) ? (config.offers as Offer[]) : []
    // A product may have no offers at all: then the base product price wins.
    // With offers present, an unknown offer id is rejected, never guessed.
    const offer = offers.find((o) => o.id === body.offer_id)
    if (offers.length > 0 && !offer) {
      return json({ error: 'invalid_offer' }, 400, cors)
    }
    const price = offer ? cleanMoney(offer.price) : cleanMoney(config.price)
    if (price === null) {
      return json({ error: 'invalid_offer' }, 400, cors)
    }
    const qty = 1
    const subtotal = price
    // Delivery fee: free-shipping offers win, then on-contact (null), then
    // the governorate's zone price, then the default fee. Server-owned.
    const freeShipping = offer
      ? offer.free_shipping === undefined ? Number(offer.shipping) === 0 : offer.free_shipping === true
      : false
    let shipping: number | null
    if (freeShipping) {
      shipping = 0
    } else if (config.delivery_mode === 'on_contact') {
      shipping = null
    } else {
      const gov = body.customer.governorate.trim()
      const zones = Array.isArray(config.delivery_zones) ? (config.delivery_zones as Zone[]) : []
      const zone = zones.find((z) => Array.isArray(z.governorates) && z.governorates.map((g) => String(g).trim()).includes(gov))
      shipping = (zone ? cleanMoney(zone.price) : null) ?? cleanMoney(config.default_shipping) ?? (offer ? cleanMoney(offer.shipping) : null) ?? 0
    }
    const total = price + (shipping ?? 0)

    const row = {
      code: `MO-${randomOrderCode()}`,
      idempotency_key: body.idempotency_key,
      client_id: body.client_id ?? null,
      customer_name: body.customer.name,
      phone,
      governorate: body.customer.governorate,
      address: body.customer.address,
      offer_id: offer?.id ?? 'base',
      offer_label: offer?.label ?? '',
      qty,
      unit_price: price,
      subtotal,
      shipping,
      total,
      currency: config.currency ?? 'ج.م',
      product_name_snapshot: config.product_name,
      status: 'new',
      ip_hash: ipHash,
      phone_hash: phoneHash,
    }

    const { data: inserted, error: insertError } = await admin
      .from('orders')
      .insert(row)
      .select('*')
      .maybeSingle()

    if (insertError) {
      // Lost idempotent retry: return the original order instead of a duplicate.
      // The key alone proves nothing: replay only to the same phone, and to
      // the same device when the original order recorded one.
      if (insertError.code === '23505') {
        const { data: existing } = await admin
          .from('orders')
          .select('*')
          .eq('idempotency_key', body.idempotency_key)
          .maybeSingle()
        const samePhone = existing?.phone_hash === phoneHash
        const sameDevice = !existing?.client_id || existing.client_id === (body.client_id ?? null)
        if (existing && samePhone && sameDevice) return json(orderResponse(existing, false), 200, cors)
        if (existing) return json({ error: 'idempotency_conflict' }, 409, cors)
      }
      console.error('[create-order] insert failed')
      return json({ error: 'server_error' }, 500, cors)
    }
    if (!inserted) return json({ error: 'server_error' }, 500, cors)

    await admin.from('order_events').insert({
      order_id: inserted.id,
      actor: 'system',
      from_status: null,
      to_status: 'new',
      note: 'created',
    })

    const notification = (async () => {
      const { data: staffRows } = await admin
        .from('telegram_staff')
        .select('telegram_user_id')
        .eq('active', true)
      const staffChats = (staffRows ?? [])
        .map((r) => r.telegram_user_id)
        .filter((id): id is number => typeof id === 'number')
        .map(String)
      await notifyNewOrder({
        code: inserted.code,
        productName: inserted.product_name_snapshot,
        offerLabel: inserted.offer_label,
        qty: inserted.qty,
        name: inserted.customer_name,
        phone: inserted.phone,
        governorate: inserted.governorate,
        address: inserted.address,
        subtotal: inserted.subtotal,
        shipping: inserted.shipping,
        total: inserted.total,
        currency: inserted.currency,
        createdAt: inserted.created_at,
      }, staffChats)
    })()

    // The order is committed already; never make the customer wait on Telegram.
    const edgeRuntime = (globalThis as {
      EdgeRuntime?: { waitUntil(promise: Promise<unknown>): void }
    }).EdgeRuntime
    if (edgeRuntime) edgeRuntime.waitUntil(notification)
    else await notification

    return json(orderResponse(inserted, true), 201, cors)
  } catch {
    console.error('[create-order] unhandled request failure')
    return json({ error: 'server_error' }, 500, cors)
  }
})
