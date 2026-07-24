import { NextResponse } from "next/server";
import { getUserSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getRecommendationHistory } from "@/lib/store/supabase-persistence";

export async function GET(request: Request) {
  const { user } = await getUserSession();
  const supabase = await createClient();
  const url = new URL(request.url);

  const symbol = url.searchParams.get("symbol") ?? undefined;
  const recommendationId = url.searchParams.get("recommendationId") ?? undefined;

  const result = await getRecommendationHistory({
    userId: user?.id,
    supabase,
    symbol,
    recommendationId,
  });

  return NextResponse.json({
    source: result.source,
    rows: result.rows,
  });
}
