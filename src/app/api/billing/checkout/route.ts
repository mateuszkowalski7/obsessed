import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserSession } from "@/lib/auth/session";
import { getStripe, resolvePriceId } from "@/lib/stripe/server";

const payloadSchema = z.object({
  tier: z.enum(["basic", "pro", "institutional"]),
});

export async function POST(request: Request) {
  const { user } = await getUserSession();
  if (!user?.id || !user.email) {
    return NextResponse.json({ error: "Wymagane logowanie." }, { status: 401 });
  }

  const parsed = payloadSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const stripe = getStripe();
  if (!stripe) {
    return NextResponse.json({ error: "Stripe nie jest skonfigurowany." }, { status: 503 });
  }

  const priceId = resolvePriceId(parsed.data.tier);
  if (!priceId) {
    return NextResponse.json({ error: "Brak price ID dla wybranego planu." }, { status: 400 });
  }

  const origin = request.headers.get("origin") ?? "http://localhost:3000";
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price: priceId, quantity: 1 }],
    customer_email: user.email,
    success_url: `${origin}/?billing=success`,
    cancel_url: `${origin}/?billing=cancelled`,
    metadata: {
      userId: user.id,
      tier: parsed.data.tier,
    },
  });

  return NextResponse.json({ url: session.url });
}