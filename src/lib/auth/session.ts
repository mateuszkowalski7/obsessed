import { createClient } from "@/lib/supabase/server";
import { getAllowedLoginEmail } from "@/lib/env";

export async function getUserSession() {
  const supabase = await createClient();
  if (!supabase) {
    return { user: null };
  }

  const { data } = await supabase.auth.getUser();
  const allowedEmail = getAllowedLoginEmail();
  const sessionEmail = data.user?.email?.toLowerCase() ?? null;

  if (!data.user || sessionEmail !== allowedEmail) {
    return { user: null };
  }

  return { user: data.user };
}