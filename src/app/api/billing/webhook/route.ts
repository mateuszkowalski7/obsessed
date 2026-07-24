import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/stripe/server";

export async function POST(request: Request) {
  const stripe = getStripe();
  const admin = createAdminClient();

  if (!stripe || !admin || !env.STRIPE_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "Webhook not configured" }, { status: 503 });
  }

  const body = await request.text();
  const signature = (await headers()).get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing stripe signature" }, { status: 400 });
  }

  let event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, env.STRIPE_WEBHOOK_SECRET);
  } catch (error) {
    return NextResponse.json({ error: `Webhook Error: ${String(error)}` }, { status: 400 });
  }

  if (
    event.type === "checkout.session.completed" ||
    event.type === "customer.subscription.updated" ||
    event.type === "customer.subscription.created"
  ) {
    const object = event.data.object as {
      id?: string;
      metadata?: Record<string, string>;
      status?: string;
    };

    const userId = object.metadata?.userId;
    const tier = object.metadata?.tier;
    if (userId && tier) {
      await admin.from("user_subscriptions").insert({
        user_id: userId,
        tier,
        status: object.status ?? "active",
        provider_subscription_id: object.id,
      } as never);
    }
  }

  return NextResponse.json({ received: true });
}