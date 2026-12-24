const configured = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

// Production origin verified from the Vercel project; localhost stays allowed for dev.
const defaults = ['https://monly-eg.vercel.app', 'https://first-step-3girls.vercel.app']

function isLocalhost(origin: string): boolean {
  try {
    const url = new URL(origin)
    return url.hostname === 'localhost' || url.hostname === '127.0.0.1'
  } catch {
    return false
  }
}

/**
 * Minimal browser CORS: configured origins only. Localhost counts only when
 * ALLOW_LOCALHOST_ORIGINS=true (local dev); production must never accept a
 * page served from someone's machine as a trusted origin.
 */
export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? ''
  const allowedList = configured.length > 0 ? configured : defaults
  const allowLocalhost = (Deno.env.get('ALLOW_LOCALHOST_ORIGINS') ?? '') === 'true'
  const allowed = allowedList.includes(origin) || (allowLocalhost && isLocalhost(origin))
    ? origin
    : allowedList[0]

  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}
