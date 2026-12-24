import { useEffect, useRef, useState } from 'react'
import { sellerWhatsApp } from '../lib/paymentAccounts'
import { fetchConfig, subscribeConfigChanges } from '../lib/api'

function WhatsAppGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
      <path d="M12.04 2a9.9 9.9 0 0 0-8.4 15.13L2.1 22.1l5.1-1.5A9.9 9.9 0 1 0 12.04 2Zm0 1.8a8.1 8.1 0 0 1 0 16.2 8 8 0 0 1-4.1-1.1l-.3-.18-3 .88.9-2.93-.2-.31a8.1 8.1 0 0 1 6.7-12.56Zm-3.6 4.1c-.18 0-.47.07-.72.34-.24.27-.94.92-.94 2.24 0 1.32.96 2.6 1.1 2.78.13.18 1.86 2.98 4.6 4.06 2.28.9 2.75.72 3.24.68.5-.05 1.6-.66 1.83-1.3.23-.63.23-1.18.16-1.3-.07-.1-.25-.17-.53-.3-.27-.14-1.6-.8-1.85-.88-.25-.1-.43-.14-.61.13-.18.27-.7.88-.86 1.06-.16.18-.32.2-.6.07-.27-.14-1.15-.43-2.2-1.36-.81-.72-1.36-1.6-1.52-1.88-.16-.27-.02-.42.12-.55.12-.12.27-.32.4-.48.14-.16.18-.27.27-.45.1-.18.05-.34-.02-.48-.07-.13-.6-1.47-.83-2-.22-.53-.44-.46-.6-.47l-.52-.01Z" />
    </svg>
  )
}

/**
 * Floating contact pill, storefront pages only (hidden in print).
 * `raised` lifts it above the sticky price bar, which exists only on the
 * product page; legal pages keep it at the normal corner.
 *
 * This component is mounted on every customer page, so it also watches the
 * product config: when the admin saves, the open page reloads itself instead
 * of showing stale content until the customer refreshes by hand.
 */
export default function FloatingWhatsApp({ raised = false }) {
  const [phone, setPhone] = useState('')
  const seenUpdatedAt = useRef(null)
  const reloading = useRef(false)

  const forceReload = () => {
    if (reloading.current) return
    reloading.current = true
    window.location.reload()
  }

  useEffect(() => {
    let alive = true
    fetchConfig().then((cfg) => {
      if (!alive) return
      seenUpdatedAt.current = cfg.updated_at ?? null
      setPhone(cfg.whatsapp_number ?? '')
    }).catch(() => {})

    const unsubscribe = subscribeConfigChanges(forceReload)
    // Polling fallback in case the realtime socket drops: any newer saved
    // version reloads the page within one interval.
    const timer = setInterval(() => {
      fetchConfig().then((cfg) => {
        if (!alive || !cfg.updated_at) return
        if (seenUpdatedAt.current && cfg.updated_at !== seenUpdatedAt.current) forceReload()
      }).catch(() => {})
    }, 15000)

    return () => {
      alive = false
      unsubscribe()
      clearInterval(timer)
    }
  }, [])

  return (
    <a className={raised ? 'wa-float wa-float-raised' : 'wa-float'}
      href={sellerWhatsApp('مرحباً، محتاج مساعدة', phone)}
      target="_blank" rel="noreferrer" aria-label="تواصل معنا على واتساب">
      <span className="wa-float-icon"><WhatsAppGlyph /></span>
      <span className="wa-float-label">تواصل معنا</span>
    </a>
  )
}
