import { escapeHtml } from './http.ts'

export type NotifyOrder = {
  code: string
  productName: string
  offerLabel: string
  qty: number
  name: string
  phone: string
  governorate: string
  address: string
  subtotal: number
  shipping: number | null
  total: number
  currency: string
  createdAt: string
}

type Button = { text: string; callback_data?: string; url?: string }

export function keyboardFor(code: string, status: string): { inline_keyboard: Button[][] } | undefined {
  const button = (action: string, text: string): Button => ({
    text,
    callback_data: `o:${code}:${action}`,
  })
  switch (status) {
    case 'new':
      return { inline_keyboard: [[button('confirm', 'تأكيد الطلب'), button('cancel', 'إلغاء')]] }
    case 'confirmed':
      return { inline_keyboard: [[button('ship', 'تم الشحن'), button('cancel', 'إلغاء')]] }
    case 'shipped':
      return { inline_keyboard: [[button('deliver', 'تم التسليم')]] }
    default:
      return undefined
  }
}

export const STATUS_LABELS: Record<string, string> = {
  new: 'تم الاستلام',
  confirmed: 'تم التأكيد',
  shipped: 'مع التوصيل',
  delivered: 'تم التسليم',
  cancelled: 'ملغي',
}

function orderTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('ar-EG', {
    dateStyle: 'medium',
    timeStyle: 'short',
    calendar: 'gregory',
    numberingSystem: 'latn',
    timeZone: 'Africa/Cairo',
  }).format(date)
}

function adminPageUrl(): string | null {
  const configuredUrl = Deno.env.get('PUBLIC_APP_URL')
  if (!configuredUrl) return null
  try {
    const url = new URL(configuredUrl)
    if (url.protocol !== 'https:' || url.username || url.password) return null
    return new URL('/admin', url.origin).toString()
  } catch {
    return null
  }
}

/** Egyptian mobile (01xxxxxxxxx) → international digits for wa.me. */
function whatsappNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  return digits.startsWith('20') ? digits : `20${digits.replace(/^0/, '')}`
}

type TelegramResult<T> = { ok: true; result: T } | { ok: false; description: string }

/** Thin Bot API call. Returns ok:false instead of throwing. */
export async function callTelegram<T = unknown>(
  method: string,
  payload: Record<string, unknown>,
): Promise<TelegramResult<T>> {
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN')
  if (!token) return { ok: false, description: 'TELEGRAM_BOT_TOKEN missing' }
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5_000),
    })
    const body = (await response.json().catch(() => ({}))) as {
      ok?: boolean
      result?: T
      description?: string
    }
    if (!response.ok || body.ok !== true) {
      return { ok: false, description: body.description ?? `HTTP ${response.status}` }
    }
    return { ok: true, result: body.result as T }
  } catch (error) {
    return {
      ok: false,
      description: error instanceof Error ? error.message : 'telegram request failed',
    }
  }
}

/**
 * Sends the new-order card to every staff chat. Never throws. Same rows and
 * words as the customer ticket. Staff come from telegram_staff plus the
 * TELEGRAM_STAFF_CHAT_ID env fallback.
 */
export async function notifyNewOrder(
  order: NotifyOrder,
  staffChats: string[] = [],
): Promise<boolean> {
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN')
  const chats = [
    ...staffChats,
    ...(Deno.env.get('TELEGRAM_STAFF_CHAT_ID') ?? '').split(','),
  ]
    .map((chat) => chat.trim())
    .filter(Boolean)
  const uniqueChats = [...new Set(chats)]

  if (!token || uniqueChats.length === 0) {
    console.warn('[notify] TELEGRAM_BOT_TOKEN or a staff chat id is missing; skipped')
    return false
  }

  const when = orderTime(order.createdAt)
  const money = (v: number) => `${v.toLocaleString('en-US')} ${order.currency}`
  const lines = [
    '<b>طلب جديد</b>',
    `<code>${escapeHtml(order.code)}</code>`,
    '',
    '<b>العميل</b>',
    escapeHtml(order.name),
    `<code>${escapeHtml(order.phone)}</code>`,
    escapeHtml(order.governorate),
    `<blockquote>${escapeHtml(order.address)}</blockquote>`,
    '',
    '<b>الطلب</b>',
    `${escapeHtml(order.productName)} — ${escapeHtml(order.offerLabel)} × ${order.qty}`,
    '',
    `السعر  <b>${money(order.subtotal)}</b>`,
    order.shipping === null
      ? `قيمة الشحن  <b>يُحدد عند التأكيد</b>`
      : `قيمة الشحن  <b>${order.shipping === 0 ? 'مجاني' : money(order.shipping)}</b>`,
    order.shipping === null
      ? `الإجمالي  <b>${money(order.subtotal)} + الشحن</b>`
      : `الإجمالي  <b>${money(order.total)}</b>`,
    when ? `\n${escapeHtml(when)}` : '',
  ].filter((line) => line !== '')

  const text = lines.join('\n')
  const rows: Button[][] = [[
    {
      text: 'تواصل مع العميل',
      url: `https://wa.me/${whatsappNumber(order.phone)}?text=${encodeURIComponent(
        `مرحباً ${order.name}، بخصوص طلبك ${order.code} — نأكد الطلب والعنوان.`,
      )}`,
    },
  ]]
  const adminUrl = adminPageUrl()
  if (adminUrl) rows.push([{ text: 'لوحة الإدارة', url: adminUrl }])
  const kb = keyboardFor(order.code, 'new')
  if (kb) rows.push(...kb.inline_keyboard)

  const results = await Promise.all(
    uniqueChats.map(async (chatId) => {
      try {
        const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text,
            parse_mode: 'HTML',
            disable_web_page_preview: true,
            reply_markup: { inline_keyboard: rows },
          }),
          signal: AbortSignal.timeout(5_000),
        })
        if (!response.ok) {
          console.error('[notify] telegram responded', response.status)
          return false
        }
        return true
      } catch (error) {
        console.error('[notify] telegram failed', error instanceof Error ? error.message : 'unknown')
        return false
      }
    }),
  )

  return results.some(Boolean)
}
