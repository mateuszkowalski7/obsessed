"use client";

import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

const ALLOWED_LOGIN_EMAIL =
  (process.env.NEXT_PUBLIC_ALLOWED_LOGIN_EMAIL ?? "mateusz.akc@gmail.com").toLowerCase();

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const supabase = useMemo(() => createClient(), []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsLoading(true);
    setMessage(null);

    const normalizedEmail = email.trim().toLowerCase();

    if (normalizedEmail !== ALLOWED_LOGIN_EMAIL) {
      setMessage("To konto nie ma dostepu do tej aplikacji.");
      setIsLoading(false);
      return;
    }

    if (!supabase) {
      setMessage("Brak konfiguracji Supabase. Uzupelnij zmienne srodowiskowe.");
      setIsLoading(false);
      return;
    }

    const redirectTo = `${window.location.origin}/auth/callback?next=/`;
    const { error } = await supabase.auth.signInWithOtp({
      email: normalizedEmail,
      options: {
        emailRedirectTo: redirectTo,
        shouldCreateUser: false,
      },
    });

    if (error) {
      setMessage(error.message);
    } else {
      setMessage("Wyslano link logowania na podany email.");
    }

    setIsLoading(false);
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6">
      <div className="glass-panel p-8">
        <p className="text-xs uppercase tracking-[0.28em] text-cyan-300">Obsessed Alpha</p>
        <h1 className="mt-3 text-2xl font-semibold text-white">Logowanie</h1>
        <p className="mt-2 text-sm text-slate-300">
          Dostep do panelu analitycznego i rekomendacji AI.
        </p>
        <form className="mt-6 space-y-4" onSubmit={onSubmit}>
          <label className="block text-sm text-slate-200" htmlFor="email">
            Email
          </label>
          <input
            id="email"
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-900/70 px-3 py-2 text-slate-100 outline-none ring-cyan-400 transition focus:ring"
          />
          <button
            type="submit"
            disabled={isLoading}
            className="w-full rounded-lg bg-cyan-400 px-4 py-2 font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {isLoading ? "Wysylanie..." : "Wyślij link logowania"}
          </button>
        </form>
        {message && <p className="mt-4 text-sm text-slate-200">{message}</p>}
        <Link href="/" className="mt-6 inline-block text-sm text-cyan-200 hover:text-cyan-100">
          Powrot do dashboardu
        </Link>
      </div>
    </main>
  );
}