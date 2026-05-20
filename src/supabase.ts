/**
 * src/supabase.ts
 *
 * Supabase client — used for persistent audit-session storage
 * (replaces Cloudflare KV). Initialised once at startup.
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

export function initSupabase(url: string, serviceKey: string): SupabaseClient {
  if (!client) {
    client = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

export function getSupabase(): SupabaseClient {
  if (!client) throw new Error("Supabase not initialised. Call initSupabase() first.");
  return client;
}
