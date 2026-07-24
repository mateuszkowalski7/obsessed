import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserSession } from "@/lib/auth/session";
import { getPortfolioSnapshotForUser, updatePortfolioInitialCapitalForUser } from "@/lib/store/supabase-store";

const schema = z.object({
  initialCapital: z.number().positive().max(10_000_000),
});

export async function GET() {
  const { user } = await getUserSession();
  const portfolio = await getPortfolioSnapshotForUser(user?.id);
  return NextResponse.json({
    initialCapital: portfolio.initialCapital,
  });
}

export async function PUT(request: Request) {
  const { user } = await getUserSession();
  const payload = await request.json();
  const parsed = schema.safeParse(payload);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const result = await updatePortfolioInitialCapitalForUser(user?.id, parsed.data.initialCapital);
  if (!result.ok) {
    return NextResponse.json({ error: "Cannot update initial capital" }, { status: 500 });
  }

  const portfolio = await getPortfolioSnapshotForUser(user?.id);
  return NextResponse.json({
    status: "ok",
    initialCapital: portfolio.initialCapital,
    portfolio,
  });
}
