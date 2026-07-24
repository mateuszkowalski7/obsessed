import { NextResponse } from "next/server";
import { generateInvestmentJournalReport } from "@/lib/research/journal";

export async function GET() {
  return NextResponse.json(generateInvestmentJournalReport("90d"));
}
