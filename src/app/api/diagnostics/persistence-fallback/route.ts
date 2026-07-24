import { NextResponse } from "next/server";
import { getFallbackEvents } from "@/lib/store/supabase-persistence";

export async function GET(request: Request) {
  const limitParam = new URL(request.url).searchParams.get("limit");
  const limit = limitParam ? Number(limitParam) : 100;

  return NextResponse.json({
    events: getFallbackEvents(limit),
  });
}
