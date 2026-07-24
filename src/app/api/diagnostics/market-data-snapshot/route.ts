import { NextResponse } from "next/server";
import { getUserSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getLatestValidMarketSnapshot } from "@/lib/store/supabase-persistence";

export async function GET(request: Request) {
  const { user } = await getUserSession();
  const supabase = await createClient();
  const symbol = new URL(request.url).searchParams.get("symbol")?.toUpperCase() ?? "SPY";

  const result = await getLatestValidMarketSnapshot({
    userId: user?.id,
    supabase,
    symbol,
  });

  return NextResponse.json({
    symbol,
    source: result.source,
    snapshot: result.row,
  });
}
