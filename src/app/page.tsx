import Link from "next/link";
import { getUserSession } from "@/lib/auth/session";
import { getDashboardData } from "@/lib/dashboard";
import { DashboardClient } from "@/components/dashboard-client";

export default async function Home() {
  const { user } = await getUserSession();
  const data = await getDashboardData(user?.id);

  return (
    <div className="terminal-bg flex min-h-screen flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-[1500px] items-center justify-between px-4 pb-2 pt-4 md:px-6">
        <p className="text-xs uppercase tracking-[0.28em] text-slate-400">
          Multi-asset AI research stack | Paper trading mode
        </p>
        <div className="text-sm text-slate-300">
          {user ? (
            <span>Zalogowany: {user.email}</span>
          ) : (
            <Link href="/login" className="text-cyan-300 hover:text-cyan-200">
              Zaloguj
            </Link>
          )}
        </div>
      </div>
      <DashboardClient
        recommendations={data.recommendations}
        portfolio={data.portfolio}
        events={data.events}
        news={data.news}
        subscription={data.subscription}
        noTradeMessage={data.noTradeMessage}
        watchlistSummary={data.watchlistSummary ?? {
          scanned: 0,
          qualified: 0,
          items: [],
        }}
        journal={data.journal}
        reviewHistory={data.reviewHistory}
        autoDecisions={data.autoDecisions}
        benchmarkSeries={data.benchmarkSeries}
        research={data.research}
      />
    </div>
  );
}
