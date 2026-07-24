import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env, getSupabasePublishableKey, hasSupabaseConfig } from "@/lib/env";

let browserClient: SupabaseClient | null = null;

export function createClient() {
  if (!hasSupabaseConfig()) {
    return null;
  }

  const publishableKey = getSupabasePublishableKey();
  if (!publishableKey) {
    return null;
  }

  if (!browserClient) {
    browserClient = createBrowserClient(
      env.NEXT_PUBLIC_SUPABASE_URL!,
      publishableKey,
    );
  }

  return browserClient;
}