"use client";

import { type SupabaseClient, createClient } from "@supabase/supabase-js";

let client: SupabaseClient | undefined;
let pendingSession: ReturnType<typeof restoreSession> | undefined;

export function marketplaceBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Marketplace configuration is missing.");
  return (client ??= createClient(url, key, { auth: { detectSessionInUrl: false } }));
}

export async function existingMarketplaceSession() {
  const { data, error } = await marketplaceBrowserClient().auth.getSession();
  if (error) throw new Error("Your session could not be restored. Try again.");
  return data.session;
}

export function watchMarketplaceSession(listener: () => void) {
  const { data } = marketplaceBrowserClient().auth.onAuthStateChange(event => {
    if (event === "SIGNED_IN" || event === "SIGNED_OUT") listener();
  });
  return () => data.subscription.unsubscribe();
}

async function restoreSession() {
  const existing = await existingMarketplaceSession();
  if (existing) return existing;
  const { data: started, error: startError } = await marketplaceBrowserClient().auth.signInAnonymously();
  if (startError || !started.session) throw new Error("Could not start your session. Try again.");
  return started.session;
}

export function marketplaceSession() {
  return (pendingSession ??= restoreSession().finally(() => {
    pendingSession = undefined;
  }));
}
