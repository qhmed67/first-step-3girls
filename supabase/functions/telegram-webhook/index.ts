import { createClient } from 'npm:@supabase/supabase-js@^2'
import { json, timingSafeEqual } from '../_shared/http.ts'
import { callTelegram, keyboardFor, STATUS_LABELS } from '../_shared/telegram.ts'

const admin = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  { auth: { persistSession: false } },
)

type Status = 'new' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled'

const TRANSITIONS: Record<string, Status> = {
  confirm: 'confirmed',
  ship: 'shipped',
  deliver: 'delivered',
  cancel: 'cancelled',
}

// Forward-only state machine. Terminal states never move again.
const ALLOWED_FROM: Record<Status, Status[]> = {
  new: ['confirmed', 'cancelled'],
  confirmed: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
}

type CallbackQuery = {
  id: string
  from: { id: number; first_name?: string; username?: string }
  data?: string
  message?: { message_id: number; chat: { id: number }; text?: string; caption?: string }
}

type TelegramUpdate = { update_id: number; callback_query?: CallbackQuery }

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

// Shared team-password gate, rate-limited like the reference store bot:
// 5 wrong tries per user per 10 minutes, then silence until the window passes.
const ACCESS_WINDOW_MS = 10 * 60 * 1000
const MAX_ACCESS_ATTEMPTS = 5

async function accessAttempts(userId: number): Promise<number> {
  const since = new Date(Date.now() - ACCESS_WINDOW_MS).toISOString()
  const { count } = await admin
    .from('rate_limits')
    .select('*', { count: 'exact', head: true })
    .eq('key', `tg-access:${userId}`)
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
    'ابعت كلمة سر الفريق هنا عشان تستقبل الطلبات وتغيّر حالتها.',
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
  await callTelegram('sendMessage', {
    chat_id: input.chatId,
    text: error
      ? 'تم التحقق، لكن حصل خطأ في تسجيل الحساب. جرّب تبعت كلمة السر تاني.'
      : '<b>تم التحقق بنجاح</b>\n\nمن دلوقتي هتوصلك الطلبات الجديدة هنا، وتقدر تغيّر حالتها من الأزرار.',
    parse_mode: 'HTML',
  })
}

function statusLine(status: Status, actor: string): string {
  const at = new Intl.DateTimeFormat('ar-EG', {
    dateStyle: 'short',
    timeStyle: 'short',
    calendar: 'gregory',
    numberingSystem: 'latn',
    timeZone: 'Africa/Cairo',
  }).format(new Date())
  return `\n\n<b>${STATUS_LABELS[status]}</b> · ${actor} · ${at}`
}

async function editMessage(
  query: CallbackQuery,
  text: string,
  markup: { inline_keyboard: { text: string; callback_data?: string; url?: string }[][] } | undefined,
): Promise<void> {
  const message = query.message
  if (!message) return
  await callTelegram('editMessageText', {
    chat_id: message.chat.id,
    message_id: message.message_id,
    text: text.slice(0, 4096),
    // An empty keyboard explicitly removes the old buttons.
    reply_markup: markup ?? { inline_keyboard: [] },
  })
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

  const query = update.callback_query
  if (!query?.data) {
    const message = (
      update as {
        message?: {
          chat: { id: number }
          from?: { id: number; first_name?: string; username?: string }
          text?: string
        }
      }
    ).message
    if (!message?.from) return json({ ok: true })

    const id = message.from.id
    const chatId = message.chat.id
    const name = message.from.username || message.from.first_name || `tg:${id}`
    const text = message.text?.trim() ?? ''

    // /start never reveals anything. It only asks for the team password.
    if (text.startsWith('/start')) {
      await callTelegram('sendMessage', { chat_id: chatId, text: passwordPrompt(), parse_mode: 'HTML' })
      return json({ ok: true })
    }
    if (!text || text.startsWith('/') || text.length > 256) return json({ ok: true })

    const expected = Deno.env.get('TELEGRAM_ACCESS_PASSWORD')
    if (!expected) {
      console.error('[telegram-webhook] TELEGRAM_ACCESS_PASSWORD is not set')
      await callTelegram('sendMessage', { chat_id: chatId, text: 'الدخول مقفول مؤقتًا. كلّم صاحب المتجر.' })
      return json({ ok: true })
    }

    const attempts = await accessAttempts(id)
    if (attempts >= MAX_ACCESS_ATTEMPTS) {
      await callTelegram('sendMessage', {
        chat_id: chatId,
        text: 'محاولات كثيرة. استنى ١٠ دقايق وبعدها ابعت /start تاني.',
      })
      return json({ ok: true })
    }

    if (timingSafeEqual(text, expected)) {
      await admin.from('rate_limits').delete().eq('key', `tg-access:${id}`)
      await activateStaff({ id, chatId, name })
      return json({ ok: true })
    }

    await recordAccessAttempt(id)
    const left = MAX_ACCESS_ATTEMPTS - attempts - 1
    await callTelegram('sendMessage', {
      chat_id: chatId,
      text: left > 0
        ? `كلمة السر غلط. فاضل ${left} محاولات.`
        : 'خلصت المحاولات. استنى ١٠ دقايق وبعدها ابعت /start تاني.',
    })
    return json({ ok: true })
  }

  const staff = await isStaff(query.from.id)
  if (!staff.allowed) {
    await answer(query.id, 'مش مسموح لك تغيّر حالة الطلب.')
    return json({ ok: true })
  }

  const match = /^o:(MO-[A-Z0-9]{6}):(confirm|ship|deliver|cancel)$/.exec(query.data)
  if (!match) {
    await answer(query.id, 'زر غير معروف.')
    return json({ ok: true })
  }
  const [, code, action] = match
  const next = TRANSITIONS[action]
  const base = query.message?.text ?? ''

  const { data: current, error: readError } = await admin
    .from('orders')
    .select('id, status')
    .eq('code', code)
    .maybeSingle()
  if (readError || !current) {
    await answer(query.id, 'الطلب مش موجود.')
    return json({ ok: true })
  }
  const from = current.status as Status
  if (!ALLOWED_FROM[from]?.includes(next)) {
    await answer(query.id, 'الحالة اتغيّرت بالفعل.')
    return json({ ok: true })
  }

  const { error: updateError } = await admin
    .from('orders')
    .update({ status: next, updated_at: new Date().toISOString() })
    .eq('id', current.id)
  if (updateError) {
    console.error('[telegram-webhook] status update failed', updateError.message)
    await answer(query.id, 'حصل خطأ، جرّب تاني.')
    return json({ ok: true })
  }

  await admin.from('order_events').insert({
    order_id: current.id,
    actor: staff.name,
    from_status: from,
    to_status: next,
    note: 'telegram',
  })

  await editMessage(query, `${base}${statusLine(next, staff.name)}`, keyboardFor(code, next))
  await answer(query.id, `تم: ${STATUS_LABELS[next]}`)
  return json({ ok: true })
})
