import { createClient } from 'npm:@supabase/supabase-js@^2'
import { escapeHtml, json, timingSafeEqual } from '../_shared/http.ts'
import { callTelegram, STATUS_LABELS } from '../_shared/telegram.ts'

const admin = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  { auth: { persistSession: false } },
)

// Staff bot: shared team password activates an account (telegram_staff).
// Staff never change an order from here; the dashboard owns transitions.
// Commands: /orders (with period buttons), /product, /end.

type Status = 'new' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled'

type CallbackQuery = {
  id: string
  from: { id: number; first_name?: string; username?: string }
  data?: string
  message?: { message_id: number; chat: { id: number }; text?: string }
}

type TelegramUpdate = {
  update_id: number
  callback_query?: CallbackQuery
  message?: {
    chat: { id: number }
    from?: { id: number; first_name?: string; username?: string }
    text?: string
  }
}

type Button = { text: string; callback_data: string }

async function isStaff(userId: number): Promise<{ allowed: boolean; name: string }> {
  const { data, error } = await admin
    .from('telegram_staff')
    .select('name,active')
    .eq('telegram_user_id', userId)
    .maybeSingle()
  if (!error && data) {
    return {
      allowed: data.active === true,
      name: typeof data.name === 'string' && data.name ? data.name : `tg:${userId}`,
    }
  }
  const envIds = (Deno.env.get('TELEGRAM_STAFF_IDS') ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)
  return { allowed: envIds.includes(String(userId)), name: `tg:${userId}` }
}

async function answer(id: string, text: string): Promise<void> {
  await callTelegram('answerCallbackQuery', { callback_query_id: id, text })
}

async function reply(chatId: number, text: string, keyboard?: Button[][]): Promise<void> {
  await callTelegram('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
  })
}

// Shared team-password gate: 5 wrong tries per user per 10 minutes, and a
// global cap so rotating accounts cannot multiply the guesses.
const ACCESS_WINDOW_MS = 10 * 60 * 1000
const MAX_ACCESS_ATTEMPTS = 5
const MAX_GLOBAL_ACCESS_ATTEMPTS = 20

async function accessAttempts(userId: number): Promise<number> {
  const since = new Date(Date.now() - ACCESS_WINDOW_MS).toISOString()
  const { count } = await admin
    .from('rate_limits')
    .select('*', { count: 'exact', head: true })
    .eq('key', `tg-access:${userId}`)
    .gte('window_start', since)
  return count ?? 0
}

async function globalAccessAttempts(): Promise<number> {
  const since = new Date(Date.now() - ACCESS_WINDOW_MS).toISOString()
  const { count } = await admin
    .from('rate_limits')
    .select('*', { count: 'exact', head: true })
    .like('key', 'tg-access:%')
    .gte('window_start', since)
  return count ?? 0
}

async function recordAccessAttempt(userId: number): Promise<void> {
  await admin.from('rate_limits').insert({
    key: `tg-access:${userId}`,
    window_start: new Date().toISOString(),
    count: 1,
  })
}

function passwordPrompt(): string {
  return [
    '<b>Monly — دخول الفريق</b>',
    '',
    'البوت ده خاص بفريق المتجر فقط.',
    'ابعت كلمة سر الفريق هنا عشان تستقبل الطلبات.',
  ].join('\n')
}

async function activateStaff(input: { id: number; chatId: number; name: string }): Promise<void> {
  const { data: existing } = await admin
    .from('telegram_staff')
    .select('telegram_user_id,role')
    .eq('telegram_user_id', input.id)
    .maybeSingle()
  const { error } = await admin.from('telegram_staff').upsert(
    {
      telegram_user_id: input.id,
      name: input.name,
      role: existing?.role === 'admin' ? 'admin' : 'staff',
      active: true,
    },
    { onConflict: 'telegram_user_id' },
  )
  if (error) console.error('[telegram-webhook] staff upsert failed', error.message)
  await reply(
    input.chatId,
    error
      ? 'تم التحقق، لكن حصل خطأ في تسجيل الحساب. جرّب تبعت كلمة السر تاني.'
      : '<b>تم التحقق بنجاح</b>\n\nالأوامر المتاحة: /orders عدد الطلبات · /product المنتج والعروض · /end إنهاء الصلاحية.',
  )
}

// ── Orders report ──────────────────────────────────────────────────────────
const PERIODS = [
  { id: 'today', label: 'اليوم' },
  { id: 'week', label: 'اخر أسبوع' },
  { id: 'month', label: 'اخر شهر' },
  { id: 'custom', label: 'مدة محددة' },
  { id: 'all', label: 'المدة كلها منذ البداية' },
]

function periodButtons(): Button[][] {
  return [
    PERIODS.slice(0, 3).map((p) => ({ text: p.label, callback_data: `p:${p.id}` })),
    PERIODS.slice(3).map((p) => ({ text: p.label, callback_data: `p:${p.id}` })),
  ]
}

function periodStart(id: string): Date | null {
  const now = new Date()
  if (id === 'today') return new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (id === 'week') return new Date(now.getTime() - 7 * 24 * 3600 * 1000)
  if (id === 'month') return new Date(now.getTime() - 30 * 24 * 3600 * 1000)
  return null
}

function periodLabel(id: string): string {
  return PERIODS.find((p) => p.id === id)?.label ?? id
}

async function ordersReport(from?: Date, to?: Date, rangeText?: string): Promise<string> {
  let query = admin.from('orders').select('*', { count: 'exact', head: true })
  if (from) query = query.gte('created_at', from.toISOString())
  if (to) query = query.lte('created_at', to.toISOString())
  const { count, error } = await query
  if (error) {
    console.error('[telegram-webhook] orders count failed')
    return 'مش قادر أجيب عدد الطلبات دلوقتي. جرّب تاني.'
  }
  const when = rangeText ?? 'كل الفترات'
  // Per-status breakdown for the same window.
  let listQuery = admin.from('orders').select('status')
  if (from) listQuery = listQuery.gte('created_at', from.toISOString())
  if (to) listQuery = listQuery.lte('created_at', to.toISOString())
  const { data: rows } = await listQuery.limit(5000)
  const byStatus = new Map<string, number>()
  for (const row of rows ?? []) byStatus.set(row.status, (byStatus.get(row.status) ?? 0) + 1)
  const lines = [...byStatus.entries()]
    .map(([status, n]) => `${STATUS_LABELS[status] ?? escapeHtml(status)}: ${n}`)
    .join(' · ')
  return [
    '<b>الطلبات</b>',
    `الفترة: ${when}`,
    `العدد: <b>${count ?? 0}</b>`,
    lines,
  ].filter(Boolean).join('\n')
}

// ── Products report ────────────────────────────────────────────────────────
async function productsReport(): Promise<string> {
  const { data: cfg, error } = await admin
    .from('product_config')
    .select('product_name, bio, price, old_price, currency, offers, delivery_mode')
    .eq('id', 1)
    .maybeSingle()
  if (error || !cfg) return 'مش قادر أجيب بيانات المنتج دلوقتي.'
  const offers = Array.isArray(cfg.offers) ? cfg.offers : []
  const offerLines = offers
    .map((o: { label?: string; details?: string; price?: number; free_shipping?: boolean; shipping?: number }, i: number) => {
      const ship = o.free_shipping || o.shipping === 0 ? 'شحن مجاني' : 'شحن حسب المحافظة'
      return `${i + 1}. <b>${escapeHtml(o.label ?? 'عرض')}</b> — ${o.price ?? 0} ${escapeHtml(cfg.currency ?? 'ج.م')} · ${ship}${o.details ? `\n   ${escapeHtml(o.details)}` : ''}`
    })
    .join('\n')
  return [
    '<b>المنتج الحالي</b>',
    escapeHtml(cfg.product_name ?? ''),
    escapeHtml(cfg.bio ?? ''),
    '',
    `السعر: <b>${cfg.price} ${escapeHtml(cfg.currency ?? 'ج.م')}</b>${cfg.old_price ? ` (قبل الخصم ${cfg.old_price})` : ''}`,
    '',
    '<b>العروض</b>',
    offerLines || 'لا توجد عروض.',
    '',
    cfg.delivery_mode === 'on_contact' ? 'الشحن: يُحدد بالتواصل.' : 'الشحن: حسب المحافظة (تبويب الشحن والدفع).',
  ].join('\n')
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const secret = Deno.env.get('TELEGRAM_WEBHOOK_SECRET')
  const providedSecret = req.headers.get('x-telegram-bot-api-secret-token') ?? ''
  if (!secret || !timingSafeEqual(providedSecret, secret)) {
    return json({ error: 'unauthorized' }, 401)
  }

  const maxBytes = 65_536
  const declaredLength = Number(req.headers.get('content-length') ?? '0')
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return json({ error: 'body_too_large' }, 413)
  }

  let rawUpdate: string
  try {
    rawUpdate = await req.text()
  } catch {
    return json({ ok: true })
  }
  if (new TextEncoder().encode(rawUpdate).byteLength > maxBytes) {
    return json({ error: 'body_too_large' }, 413)
  }

  let update: TelegramUpdate
  try {
    update = JSON.parse(rawUpdate) as TelegramUpdate
  } catch {
    return json({ ok: true })
  }

  // ── Callback buttons ─────────────────────────────────────────────────────
  const query = update.callback_query
  if (query?.data) {
    const staff = await isStaff(query.from.id)
    if (!staff.allowed) {
      await answer(query.id, 'مش مسموح لك.')
      return json({ ok: true })
    }
    const chatId = query.message?.chat.id
    const messageId = query.message?.message_id

    // s:<code> — show one order's status.
    const statusMatch = /^s:(MO-[A-Z0-9]{6})$/.exec(query.data)
    if (statusMatch) {
      const { data } = await admin
        .from('orders')
        .select('code, status, customer_name, total, currency, governorate')
        .eq('code', statusMatch[1])
        .maybeSingle()
      await answer(query.id, data ? `${STATUS_LABELS[data.status] ?? data.status}` : 'الطلب مش موجود.')
      if (data && chatId) {
        await reply(
          chatId,
          `<b>حالة الطلب</b> <code>${escapeHtml(data.code)}</code>\n` +
          `${escapeHtml(data.customer_name)} · ${escapeHtml(data.governorate)}\n` +
          `الحالة: <b>${STATUS_LABELS[data.status] ?? escapeHtml(data.status)}</b>\n` +
          `الإجمالي: <b>${data.total} ${escapeHtml(data.currency ?? 'ج.م')}</b>`,
        )
      }
      return json({ ok: true })
    }

    // p:<period> — orders count for a period.
    const periodMatch = /^p:(today|week|month|custom|all)$/.exec(query.data)
    if (periodMatch) {
      const id = periodMatch[1]
      if (id === 'custom') {
        await answer(query.id, 'ابعت المدة')
        if (chatId) await reply(chatId, 'للمدة المحددة ابعت الأمر بالشكل:\n<code>/orders 2026-12-01 2026-12-15</code>')
        return json({ ok: true })
      }
      const from = periodStart(id) ?? undefined
      const text = await ordersReport(from, undefined, periodLabel(id))
      await answer(query.id, 'تم')
      if (chatId && messageId) {
        await callTelegram('editMessageText', {
          chat_id: chatId,
          message_id: messageId,
          text,
          parse_mode: 'HTML',
          reply_markup: { inline_keyboard: periodButtons() },
        })
      }
      return json({ ok: true })
    }

    await answer(query.id, 'زر غير معروف.')
    return json({ ok: true })
  }

  // ── Text messages ───────────────────────────────────────────────────────
  const message = update.message
  if (!message?.from) return json({ ok: true })
  const id = message.from.id
  const chatId = message.chat.id
  const name = message.from.username || message.from.first_name || `tg:${id}`
  const text = message.text?.trim() ?? ''

  // /start never reveals anything. An already-activated account skips the
  // password; anyone else only sees the prompt.
  if (text.startsWith('/start')) {
    const staff = await isStaff(id)
    if (staff.allowed) {
      await reply(chatId, 'أنت مسجل بالفعل كأدمن')
    } else {
      await reply(chatId, passwordPrompt())
    }
    return json({ ok: true })
  }

  if (text.startsWith('/')) {
    const staff = await isStaff(id)
    if (!staff.allowed) {
      await reply(chatId, 'مش مسموح لك. ابعت /start وادخل بكلمة سر الفريق.')
      return json({ ok: true })
    }

    if (text.startsWith('/orders')) {
      const parts = text.split(/\s+/).slice(1)
      if (parts.length === 2 && /^\d{4}-\d{2}-\d{2}$/.test(parts[0]) && /^\d{4}-\d{2}-\d{2}$/.test(parts[1])) {
        const from = new Date(`${parts[0]}T00:00:00+02:00`)
        const to = new Date(`${parts[1]}T23:59:59+02:00`)
        if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) {
          await reply(chatId, 'المدة غير صحيحة. ابعت: /orders 2026-12-01 2026-12-15')
          return json({ ok: true })
        }
        await reply(chatId, await ordersReport(from, to, `${parts[0]} إلى ${parts[1]}`))
        return json({ ok: true })
      }
      await reply(chatId, await ordersReport(undefined, undefined, 'المدة كلها منذ البداية'), periodButtons())
      return json({ ok: true })
    }

    if (text.split(/\s+/)[0] === '/product') {
      await reply(chatId, await productsReport())
      return json({ ok: true })
    }

    if (text.startsWith('/end')) {
      await admin.from('telegram_staff').delete().eq('telegram_user_id', id)
      await reply(chatId, 'تم إلغاء صلاحيتك كأدمن في البوت. لو حبيت ترجع ابعت /start وكلمة السر.')
      return json({ ok: true })
    }

    await reply(chatId, 'الأوامر المتاحة: /orders · /product · /end')
    return json({ ok: true })
  }

  if (!text || text.length > 256) return json({ ok: true })

  const expected = Deno.env.get('TELEGRAM_ACCESS_PASSWORD')
  if (!expected) {
    console.error('[telegram-webhook] TELEGRAM_ACCESS_PASSWORD is not set')
    await reply(chatId, 'الدخول مقفول مؤقتًا. كلّم صاحب المتجر.')
    return json({ ok: true })
  }

  const attempts = await accessAttempts(id)
  if (attempts >= MAX_ACCESS_ATTEMPTS || (await globalAccessAttempts()) >= MAX_GLOBAL_ACCESS_ATTEMPTS) {
    await reply(chatId, 'محاولات كثيرة. استنى ١٠ دقايق وبعدها ابعت /start تاني.')
    return json({ ok: true })
  }

  if (timingSafeEqual(text, expected)) {
    await admin.from('rate_limits').delete().eq('key', `tg-access:${id}`)
    await activateStaff({ id, chatId, name })
    return json({ ok: true })
  }

  await recordAccessAttempt(id)
  const left = MAX_ACCESS_ATTEMPTS - attempts - 1
  await reply(chatId, left > 0
    ? `كلمة السر غلط. فاضل ${left} محاولات.`
    : 'خلصت المحاولات. استنى ١٠ دقايق وبعدها ابعت /start تاني.')
  return json({ ok: true })
})
