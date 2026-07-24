import { createClient } from "@supabase/supabase-js";
import { env, hasSupabaseServiceRole } from "@/lib/env";

let admin: ReturnType<typeof createClient> | null = null;

export function createAdminClient() {
  if (!hasSupabaseServiceRole()) {
    return null;
  }

  if (!admin) {
    admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  return admin;
}