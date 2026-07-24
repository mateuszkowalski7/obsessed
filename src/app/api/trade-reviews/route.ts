import { NextResponse } from "next/server";
import { getTradeReviews } from "@/lib/research/runtime";

export async function GET() {
  return NextResponse.json({ reviews: getTradeReviews(50) });
}
