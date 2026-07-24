import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json({ connected: false, reason: "Supabase config missing" }, { status: 503 });
  }

  const { error } = await supabase
    .from("subscription_plans")
    .select("id", { count: "exact", head: true })
    .limit(1);

  if (error) {
    return NextResponse.json({ connected: false }, { status: 503 });
  }

  return NextResponse.json({ connected: true });
}
