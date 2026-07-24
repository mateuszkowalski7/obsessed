import { NextResponse } from "next/server";
import { getUserSession } from "@/lib/auth/session";
import { getPortfolioSnapshotForUser } from "@/lib/store/supabase-store";

export async function GET() {
  const { user } = await getUserSession();
  const snapshot = await getPortfolioSnapshotForUser(user?.id);
  return NextResponse.json(snapshot);
}