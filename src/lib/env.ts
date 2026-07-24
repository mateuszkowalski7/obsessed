import { z } from "zod";

const optionalNonEmpty = z.preprocess((value) => {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
}, z.string().min(1).optional());

const envSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.preprocess((value) => {
    if (typeof value === "string" && value.trim() === "") {
      return undefined;
    }
    return value;
  }, z.string().url().optional()),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: optionalNonEmpty,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optionalNonEmpty,
  NEXT_PUBLIC_ALLOWED_LOGIN_EMAIL: optionalNonEmpty,
  SUPABASE_SERVICE_ROLE_KEY: optionalNonEmpty,
  SUPABASE_SECRET_KEY: optionalNonEmpty,
  OPENAI_API_KEY: optionalNonEmpty,
  OPENAI_MODEL: z.string().min(1).default("gpt-5.3-codex"),
  ANALYSIS_TIMEZONE: z.string().default("Europe/Warsaw"),
  MARKETDATA_PROVIDER: z.enum(["finnhub", "demo"]).default("finnhub"),
  APP_RUNTIME_MODE: z.enum(["single_user", "saas"]).default("single_user"),
  ALLOW_DEMO_DATA: z.preprocess((value) => {
    if (typeof value === "string") {
      return value.toLowerCase() === "true";
    }
    return value;
  }, z.boolean().optional()),
  ALPHAVANTAGE_API_KEY: optionalNonEmpty,
  FINNHUB_API_KEY: optionalNonEmpty,
  CRON_SECRET: optionalNonEmpty,
  STRIPE_SECRET_KEY: optionalNonEmpty,
  STRIPE_WEBHOOK_SECRET: optionalNonEmpty,
  STRIPE_PRICE_BASIC: optionalNonEmpty,
  STRIPE_PRICE_PRO: optionalNonEmpty,
  STRIPE_PRICE_INSTITUTIONAL: optionalNonEmpty,
});

export const env = envSchema.parse({
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  NEXT_PUBLIC_ALLOWED_LOGIN_EMAIL: process.env.NEXT_PUBLIC_ALLOWED_LOGIN_EMAIL,
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  OPENAI_MODEL: process.env.OPENAI_MODEL,
  ANALYSIS_TIMEZONE: process.env.ANALYSIS_TIMEZONE,
  MARKETDATA_PROVIDER: process.env.MARKETDATA_PROVIDER,
  APP_RUNTIME_MODE: process.env.APP_RUNTIME_MODE,
  ALLOW_DEMO_DATA: process.env.ALLOW_DEMO_DATA,
  ALPHAVANTAGE_API_KEY: process.env.ALPHAVANTAGE_API_KEY,
  FINNHUB_API_KEY: process.env.FINNHUB_API_KEY,
  CRON_SECRET: process.env.CRON_SECRET,
  STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
  STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
  STRIPE_PRICE_BASIC: process.env.STRIPE_PRICE_BASIC,
  STRIPE_PRICE_PRO: process.env.STRIPE_PRICE_PRO,
  STRIPE_PRICE_INSTITUTIONAL: process.env.STRIPE_PRICE_INSTITUTIONAL,
});

export function getSupabasePublishableKey() {
  return env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
}

export function getAllowedLoginEmail() {
  return (env.NEXT_PUBLIC_ALLOWED_LOGIN_EMAIL ?? "mateusz.akc@gmail.com").toLowerCase();
}

export function hasSupabaseConfig() {
  return Boolean(env.NEXT_PUBLIC_SUPABASE_URL && getSupabasePublishableKey());
}

export function hasOpenAIConfig() {
  return Boolean(env.OPENAI_API_KEY);
}

export function hasSupabaseServiceRole() {
  return Boolean(
    env.NEXT_PUBLIC_SUPABASE_URL && getSupabaseServiceRoleKey(),
  );
}

export function getSupabaseServiceRoleKey() {
  return env.SUPABASE_SERVICE_ROLE_KEY ?? env.SUPABASE_SECRET_KEY;
}

export function isSingleUserRuntime() {
  return env.APP_RUNTIME_MODE !== "saas";
}

export function isSaasRuntime() {
  return env.APP_RUNTIME_MODE === "saas";
}

export function isDemoDataAllowed() {
  if (typeof env.ALLOW_DEMO_DATA === "boolean") {
    return env.ALLOW_DEMO_DATA;
  }
  return process.env.NODE_ENV !== "production";
}