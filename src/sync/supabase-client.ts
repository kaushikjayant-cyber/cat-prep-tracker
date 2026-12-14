import { createClient, type SupabaseClient } from '@supabase/supabase-js'

let client: SupabaseClient | null | undefined

/** The app's one Supabase client (anon key only; the session lives in localStorage). Null when not configured. */
export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  client =
    url && key
      ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } })
      : null
  return client
}
