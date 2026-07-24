# Obsessed Alpha Terminal

Profesjonalna platforma analityczna klasy instytucjonalnej do wyszukiwania statystycznej przewagi (edge), z naciskiem na transparentnosc i zarzadzanie ryzykiem.

## Stack

- Frontend: Next.js (App Router) + React + TypeScript + Tailwind
- Backend: Node.js (route handlers + skrypty jobs)
- Baza danych: PostgreSQL (Supabase)
- Auth: Supabase Auth (email OTP)
- AI: OpenAI Responses API (`gpt-5.3-codex` domyslnie)

## Co jest zaimplementowane

- Wieloagentowy system AI:
  - agent techniczny,
  - agent fundamentalny,
  - agent makro,
  - agent news/events,
  - agent sentymentu,
  - agent przeplywow kapitalu,
  - agent ryzyka,
  - agent kontroli jakosci danych,
  - agent „Adwokat diabla",
  - orchestrator finalnej decyzji.
- Polityka no-trade:
  - system moze zwrocic "NIC NIE ROB" przy braku przewagi statystycznej,
  - komunikat no-trade pojawia sie na dashboardzie i w API.
- Transparentny silnik ratingowy:
  - komponentowy scoring z wagami: technika/fundamenty/makro/sentyment/flows/ryzyko/jakosc danych,
  - Expected Value i konsensus agentow jako warunki kwalifikacji.
- Analiza rezimu rynku i analogii historycznych:
  - klasyfikacja rezimu (hossa, range, wysoka zmiennosc, bessa, panika),
  - statystyki analogii historycznych (up/down, avg return, max DD, distribution).
- Inteligentne zarzadzanie kosztami API:
  - klasyczny prefilter kandydatow przed uruchomieniem AI,
  - cache TTL dla quote/news/macro.

- Dashboard klasy premium w estetyce terminalowej:
  - ranking najlepszych okazji dnia,
  - karta rekomendacji (score, rating, kierunek, entry/SL/TP),
  - wykres wartosci portfela,
  - heatmapa,
  - kalendarz makro,
  - newsflow,
  - wyszukiwarka aktywow (UI),
  - sekcja szczegolowego uzasadnienia AI.
- Silnik analityczny (`src/lib/analytics` + `src/lib/institutional`):
  - biblioteka czynnikow instytucjonalnych,
  - scoring wieloczynnikowy,
  - generowanie rekomendacji dziennych na bazie feedow market data,
  - orchestracja wieloagentowa i modul konsensusu ekspertow,
  - narracja AI (z fallbackiem przy braku klucza API).
- Paper trading MVP:
  - BUY/SELL jednym kliknieciem,
  - pozycje i historia trade,
  - metryki: ROI, CAGR, Max Drawdown, Sharpe, Win Rate, Profit Factor, avg win/loss,
  - automatyczna ocena zamknietej transakcji przez AI,
  - porownanie wyniku z prognoza i kalibracja skutecznosci.
- Platforma badawcza:
  - endpointy backtest i insights,
  - walk-forward backtesting z kosztami,
  - ranking strategii,
  - ranking modeli,
  - ranking zrodel danych,
  - analiza kategorii skutecznosci,
  - dziennik decyzji.
- Auth i architektura SaaS-ready:
  - proxy sesji,
  - strona logowania,
  - callback auth,
  - schema SQL z RLS i relacjami pod wielu uzytkownikow,
  - limity usage per plan subskrypcyjny.
- Billing i subskrypcje:
  - Stripe checkout,
  - webhook aktualizujacy tier/status planu.
- Jobs:
  - skrypt `npm run analyze:daily` pod cron/scheduler.
  - endpoint cron `POST /api/jobs/daily-analysis` + `vercel.json`.
  - endpoint `POST /api/analysis/institutional` dla pelnej analizy edge-first.

## Struktura

- `src/app` - routing i API
- `src/components` - komponenty UI dashboardu
- `src/lib/analytics` - logika analizy i scoring
- `src/lib/institutional` - multi-agent, rating, konsensus, risk engine, analogie
- `src/lib/openai` - integracja z OpenAI
- `src/lib/market-data` - provider quote/news/macro calendar
- `src/lib/learning` - kalibracja i uczenie na wynikach
- `src/lib/backtesting` - walk-forward backtesting
- `src/lib/research` - rankingi, insights, decision log
- `src/lib/supabase` - klienci auth/db i middleware
- `src/lib/store` - store Supabase + fallback in-memory
- `src/lib/subscriptions` - plany i egzekwowanie limitow
- `src/lib/stripe` - billing
- `src/lib/portfolio` - metryki portfelowe
- `supabase/schema.sql` - schema i polityki RLS
- `scripts/run-daily-analysis.ts` - uruchamianie dziennej analizy

## Start

1. Zainstaluj zaleznosci:

```bash
npm install
```

2. Skopiuj zmienne:

```bash
cp .env.example .env.local
```

3. Uzupelnij:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (dla backend jobs / admin flow)
- `OPENAI_API_KEY`
- `OPENAI_MODEL` (domyslnie `gpt-5.3-codex`)
- `MARKETDATA_PROVIDER` (`demo` / `alphavantage` / `finnhub`)
- `ALPHAVANTAGE_API_KEY` lub `FINNHUB_API_KEY`
- `CRON_SECRET`
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_PRICE_BASIC`
- `STRIPE_PRICE_PRO`
- `STRIPE_PRICE_INSTITUTIONAL`

4. Uruchom aplikacje:

```bash
npm run dev
```

5. (Opcjonalnie) uruchom analize dzienna:

```bash
npm run analyze:daily
```

## Baza danych (Supabase)

Wykonaj `supabase/schema.sql` w SQL Editor Supabase.

Schema zawiera:

- profile,
- recommendations,
- recommendation_factors,
- paper_portfolios,
- paper_trades,
- trade_reviews,
- model_audits,
- subscription_plans,
- user_subscriptions,
- usage_events,
- backtest_runs,
- research_decision_logs,
- RLS policies pod multi-user SaaS.

## Co dalej (recommended next milestones)

1. Dodac pelny ingestion tick/ohlc/orderflow/options flow oraz quality checks per zrodlo.
2. Dodac VaR/CVaR, stress testy i limity ekspozycji sektorowej/walutowej.
3. Dodac GPW-specific data adapters i benchmarki lokalne.
4. Dodac integracje brokerskie i tryb live trading (po hardeningu ryzyka).
5. Dodac mobilny panel monitoringu i alerty event-driven.

## Uwaga

To jest profesjonalny fundament MVP nastawiony na dalsza rozbudowe SaaS. Obecnie dziala w trybie paper trading i nie sklada realnych zlecen.
