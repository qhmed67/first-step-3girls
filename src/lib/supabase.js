import { createClient } from '@supabase/supabase-js'

// Publishable/anon key is public by design. The service-role key never ships here:
// order creation and pricing live in the create-order Edge Function.
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

let client = null
let deviceClient = null

export function hasBackend() {
  return Boolean(url && key)
}

export function getSupabase() {
  if (!hasBackend()) return null
  if (!client) client = createClient(url, key)
  return client
}

/**
 * Stable per-device identity for guest orders. Same phone/browser keeps the
 * same id, so "My Orders" (طلباتي) shows the same tickets. Stored only here.
 */
export function getClientId() {
  try {
    let id = localStorage.getItem('monly_client_id')
    if (!id) {
      id = crypto.randomUUID()
      localStorage.setItem('monly_client_id', id)
    }
    return id
  } catch {
    return null
  }
}

/**
 * Client carrying the device id header. RLS uses it to return only this
 * device's orders; changing the header alone yields nothing.
 */
export function getDeviceSupabase() {
  if (!hasBackend()) return null
  const clientId = getClientId()
  if (!clientId) return null
  if (!deviceClient) {
    deviceClient = createClient(url, key, { global: { headers: { 'x-client-id': clientId } } })
  }
  return deviceClient
}
