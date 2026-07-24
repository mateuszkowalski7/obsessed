import Stripe from "stripe";
import { env } from "@/lib/env";

let stripeClient: Stripe | null = null;

export function getStripe() {
  if (!env.STRIPE_SECRET_KEY) {
    return null;
  }

  if (!stripeClient) {
    stripeClient = new Stripe(env.STRIPE_SECRET_KEY);
  }

  return stripeClient;
}

export function resolvePriceId(tier: "basic" | "pro" | "institutional") {
  if (tier === "basic") return env.STRIPE_PRICE_BASIC;
  if (tier === "pro") return env.STRIPE_PRICE_PRO;
  return env.STRIPE_PRICE_INSTITUTIONAL;
}