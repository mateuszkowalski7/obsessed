import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { env, getSupabasePublishableKey, hasSupabaseConfig } from "@/lib/env";

export async function createClient() {
  if (!hasSupabaseConfig()) {
    return null;
  }

  const publishableKey = getSupabasePublishableKey();
  if (!publishableKey) {
    return null;
  }

  const cookieStore = await cookies();

  return createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL!,
    publishableKey,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(items) {
          items.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        },
      },
    },
  );
}