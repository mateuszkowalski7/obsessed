import { NextResponse } from "next/server";
import { getResearchInsights } from "@/lib/research/insights";

export async function GET() {
  return NextResponse.json(getResearchInsights());
}
