create extension if not exists "uuid-ossp";

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role text default 'member' check (role in ('member', 'admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.recommendations (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references auth.users(id) on delete cascade,
  symbol text not null,
  name text not null default '',
  asset_class text not null,
  score int not null check (score between 1 and 100),
  stars int not null default 3,
  direction text not null check (direction in ('LONG', 'SHORT')),
  entry_price numeric(18, 6) not null,
  stop_loss numeric(18, 6) not null,
  take_profit numeric(18, 6) not null,
  expected_return_pct numeric(8, 3) not null,
  risk_level text not null,
  horizon text not null,
  success_probability_pct numeric(6, 3) not null,
  model_confidence_pct numeric(6, 3) not null,
  narrative text not null,
  factors_json jsonb not null default '[]'::jsonb,
  pros text[] not null default '{}',
  cons text[] not null default '{}',
  invalidation_signals text[] not null default '{}',
  best_entry_window text,
  best_take_profit_window text,
  alternative_scenarios text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists public.recommendation_factors (
  id uuid primary key default uuid_generate_v4(),
  recommendation_id uuid not null references public.recommendations(id) on delete cascade,
  key text not null,
  name text not null,
  weight numeric(6, 4) not null,
  score numeric(6, 3) not null,
  details text not null
);

create table if not exists public.paper_portfolios (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'Main Paper Portfolio',
  initial_capital numeric(18, 2) not null default 100000,
  currency text not null default 'USD',
  created_at timestamptz not null default now()
);

create table if not exists public.paper_trades (
  id uuid primary key default uuid_generate_v4(),
  portfolio_id uuid not null references public.paper_portfolios(id) on delete cascade,
  symbol text not null,
  side text not null check (side in ('BUY', 'SELL')),
  direction text not null check (direction in ('LONG', 'SHORT')),
  quantity numeric(18, 6) not null,
  price numeric(18, 6) not null,
  executed_at timestamptz not null default now()
);

create table if not exists public.trade_reviews (
  id uuid primary key default uuid_generate_v4(),
  trade_id uuid not null references public.paper_trades(id) on delete cascade,
  score int not null default 50,
  summary text not null,
  what_went_well text[] not null default '{}',
  mistakes text[] not null default '{}',
  entry_quality text,
  exit_quality text,
  lessons text[] not null default '{}',
  improvement_actions text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists public.model_audits (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references auth.users(id) on delete cascade,
  model text not null,
  prompt_hash text not null,
  factors_version text not null,
  dataset_snapshot jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.subscription_plans (
  id uuid primary key default uuid_generate_v4(),
  tier text not null unique,
  name text not null,
  monthly_price_cents int not null,
  created_at timestamptz not null default now()
);

create table if not exists public.user_subscriptions (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tier text not null default 'free',
  status text not null default 'active',
  provider_subscription_id text,
  created_at timestamptz not null default now()
);

create table if not exists public.usage_events (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  feature text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.recommendations add column if not exists name text not null default '';
alter table public.recommendations add column if not exists stars int not null default 3;
alter table public.recommendations add column if not exists factors_json jsonb not null default '[]'::jsonb;
alter table public.recommendations add column if not exists pros text[] not null default '{}';
alter table public.recommendations add column if not exists cons text[] not null default '{}';
alter table public.recommendations add column if not exists invalidation_signals text[] not null default '{}';
alter table public.recommendations add column if not exists best_entry_window text;
alter table public.recommendations add column if not exists best_take_profit_window text;
alter table public.recommendations add column if not exists alternative_scenarios text[] not null default '{}';

alter table public.trade_reviews add column if not exists score int not null default 50;
alter table public.trade_reviews add column if not exists improvement_actions text[] not null default '{}';

alter table public.profiles enable row level security;
alter table public.recommendations enable row level security;
alter table public.recommendation_factors enable row level security;
alter table public.paper_portfolios enable row level security;
alter table public.paper_trades enable row level security;
alter table public.trade_reviews enable row level security;
alter table public.model_audits enable row level security;
alter table public.subscription_plans enable row level security;
alter table public.user_subscriptions enable row level security;
alter table public.usage_events enable row level security;

create policy "Users can read own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can upsert own profile"
  on public.profiles for all
  using (auth.uid() = id)
  with check (auth.uid() = id);

create policy "Users can read own recommendations"
  on public.recommendations for select
  using (auth.uid() = user_id);

create policy "Users can insert own recommendations"
  on public.recommendations for insert
  with check (auth.uid() = user_id);

create policy "Users can read own recommendation factors"
  on public.recommendation_factors for select
  using (
    exists (
      select 1 from public.recommendations r
      where r.id = recommendation_id
      and r.user_id = auth.uid()
    )
  );

create policy "Users can read own portfolios"
  on public.paper_portfolios for select
  using (auth.uid() = user_id);

create policy "Users can manage own portfolios"
  on public.paper_portfolios for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can read own paper trades"
  on public.paper_trades for select
  using (
    exists (
      select 1
      from public.paper_portfolios p
      where p.id = portfolio_id
      and p.user_id = auth.uid()
    )
  );

create policy "Users can insert own paper trades"
  on public.paper_trades for insert
  with check (
    exists (
      select 1
      from public.paper_portfolios p
      where p.id = portfolio_id
      and p.user_id = auth.uid()
    )
  );

create policy "Users can read own trade reviews"
  on public.trade_reviews for select
  using (
    exists (
      select 1
      from public.paper_trades t
      join public.paper_portfolios p on p.id = t.portfolio_id
      where t.id = trade_id
      and p.user_id = auth.uid()
    )
  );

create policy "Users can read own model audits"
  on public.model_audits for select
  using (user_id = auth.uid() or user_id is null);

create policy "Users can read active plans"
  on public.subscription_plans for select
  using (true);

create policy "Users can read own subscriptions"
  on public.user_subscriptions for select
  using (user_id = auth.uid());

create policy "Users can read own usage"
  on public.usage_events for select
  using (user_id = auth.uid());

insert into public.subscription_plans (tier, name, monthly_price_cents)
values
  ('basic', 'Basic', 2900),
  ('pro', 'Pro', 9900),
  ('institutional', 'Institutional', 49900)
on conflict (tier) do nothing;

create index if not exists idx_recommendations_user_created
  on public.recommendations(user_id, created_at desc);

create index if not exists idx_paper_trades_portfolio_executed
  on public.paper_trades(portfolio_id, executed_at desc);

create index if not exists idx_usage_events_user_feature_created
  on public.usage_events(user_id, feature, created_at desc);

alter table public.recommendations add column if not exists action text default 'TRADE';
alter table public.recommendations add column if not exists expected_value numeric(10, 4) default 0;
alter table public.recommendations add column if not exists regime text default 'range';
alter table public.recommendations add column if not exists data_quality_score numeric(6, 2) default 70;
alter table public.recommendations add column if not exists consensus_json jsonb not null default '{}'::jsonb;
alter table public.recommendations add column if not exists risk_sizing_json jsonb not null default '{}'::jsonb;
alter table public.recommendations add column if not exists rating_components_json jsonb not null default '[]'::jsonb;
alter table public.recommendations add column if not exists analogy_json jsonb not null default '{}'::jsonb;
alter table public.recommendations add column if not exists agent_assessments_json jsonb not null default '[]'::jsonb;
alter table public.recommendations add column if not exists transparency_json jsonb not null default '{}'::jsonb;
alter table public.recommendations add column if not exists market_regime_json jsonb not null default '{}'::jsonb;
alter table public.recommendations add column if not exists analysis_quality_json jsonb not null default '{}'::jsonb;
alter table public.recommendations add column if not exists edge_score_json jsonb not null default '{}'::jsonb;
alter table public.recommendations add column if not exists confidence_calibration_json jsonb not null default '{}'::jsonb;
alter table public.recommendations add column if not exists portfolio_risk_json jsonb not null default '{}'::jsonb;

create table if not exists public.backtest_runs (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references auth.users(id) on delete cascade,
  strategy text not null,
  period_from date not null,
  period_to date not null,
  result_json jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.research_decision_logs (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references auth.users(id) on delete cascade,
  event text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.backtest_runs enable row level security;
alter table public.research_decision_logs enable row level security;

create policy "Users can read own backtests"
  on public.backtest_runs for select
  using (user_id = auth.uid() or user_id is null);

create policy "Users can insert own backtests"
  on public.backtest_runs for insert
  with check (user_id = auth.uid() or user_id is null);

create policy "Users can read own research logs"
  on public.research_decision_logs for select
  using (user_id = auth.uid() or user_id is null);

create policy "Users can insert own research logs"
  on public.research_decision_logs for insert
  with check (user_id = auth.uid() or user_id is null);
