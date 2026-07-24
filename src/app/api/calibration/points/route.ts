import { NextResponse } from "next/server";
import { getUserSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getCalibrationPoints } from "@/lib/store/supabase-persistence";

export async function GET(request: Request) {
  const { user } = await getUserSession();
  const supabase = await createClient();
  const url = new URL(request.url);
  const statusParam = url.searchParams.get("status");

  const status =
    statusParam === "pending" || statusParam === "success" || statusParam === "failure"
      ? statusParam
      : undefined;

  const result = await getCalibrationPoints({
    userId: user?.id,
    supabase,
    status,
  });

  return NextResponse.json({
    source: result.source,
    rows: result.rows,
  });
}
