import { NextResponse } from "next/server";
import { getUserSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getPortfolioRiskSnapshots } from "@/lib/store/supabase-persistence";

export async function GET(request: Request) {
  const { user } = await getUserSession();
  const supabase = await createClient();
  const url = new URL(request.url);

  const from = url.searchParams.get("from") ?? undefined;
  const to = url.searchParams.get("to") ?? undefined;
  const limitParam = url.searchParams.get("limit");
  const limit = limitParam ? Number(limitParam) : undefined;

  const result = await getPortfolioRiskSnapshots({
    userId: user?.id,
    supabase,
    from,
    to,
    limit,
  });

  return NextResponse.json({
    source: result.source,
    rows: result.rows,
  });
}
