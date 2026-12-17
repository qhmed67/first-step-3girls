import { useEffect, useRef } from 'react'

const SCRIPT_ID = 'cf-turnstile-script'
const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

function loadScript() {
  if (window.turnstile) return Promise.resolve()
  const existing = document.getElementById(SCRIPT_ID)
  if (existing) {
    return new Promise((resolve, reject) => {
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error('turnstile-script')), { once: true })
    })
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.id = SCRIPT_ID
    script.src = SCRIPT_SRC
    script.async = true
    script.defer = true
    script.addEventListener('load', () => resolve(), { once: true })
    script.addEventListener('error', () => reject(new Error('turnstile-script')), { once: true })
    document.head.appendChild(script)
  })
}

/**
 * Cloudflare Turnstile. Renders nothing without a site key; the Edge Function
 * still fails closed until its secret is configured server-side.
 */
export default function Turnstile({ siteKey, onToken, resetKey }) {
  const container = useRef(null)

  useEffect(() => {
    if (!siteKey || !container.current) return undefined
    let widgetId = null
    let cancelled = false
    loadScript()
      .then(() => {
        if (cancelled || !container.current || !window.turnstile) return
        container.current.replaceChildren()
        widgetId = window.turnstile.render(container.current, {
          sitekey: siteKey,
          theme: 'light',
          language: 'ar',
          callback: (token) => onToken(token),
          'expired-callback': () => onToken(null),
          'error-callback': () => onToken(null),
        })
      })
      .catch(() => onToken(null))
    return () => {
      cancelled = true
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId)
    }
    // resetKey remounts a fresh widget after a failed attempt (tokens are single-use).
  }, [siteKey, resetKey]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!siteKey) return null
  return (
    <div className="turnstile-box">
      <div ref={container} />
    </div>
  )
}
