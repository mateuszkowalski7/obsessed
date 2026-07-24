-- 20260724_add_advanced_analysis_modules.sql
-- Safe, additive migration for advanced analysis modules.
-- This migration is non-destructive: it does not drop tables, columns, data, or policies.

begin;

-- Ensure UUID generation function is available for new tables.
create extension if not exists "uuid-ossp";

-- -----------------------------------------------------------------------------
-- 1) Shared updated_at trigger function
-- -----------------------------------------------------------------------------
-- Keeps updated_at synchronized on UPDATE without touching existing payload data.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2) Recommendations: required JSONB columns for 9 advanced modules
-- -----------------------------------------------------------------------------
-- Market Regime Engine payload per recommendation.
alter table public.recommendations
  add column if not exists market_regime_json jsonb not null default '{}'::jsonb;

-- Analysis Quality Score payload per recommendation.
alter table public.recommendations
  add column if not exists analysis_quality_json jsonb not null default '{}'::jsonb;

-- Edge Score payload per recommendation.
alter table public.recommendations
  add column if not exists edge_score_json jsonb not null default '{}'::jsonb;

-- Confidence Calibration payload per recommendation.
alter table public.recommendations
  add column if not exists confidence_calibration_json jsonb not null default '{}'::jsonb;

-- Portfolio Risk Engine payload per recommendation.
alter table public.recommendations
  add column if not exists portfolio_risk_json jsonb not null default '{}'::jsonb;

-- Add updated_at to recommendations for deterministic auditing of edits.
alter table public.recommendations
  add column if not exists updated_at timestamptz not null default now();

-- JSONB indexes to accelerate filtering and ad-hoc analytics on module outputs.
create index if not exists idx_recommendations_market_regime_json_gin
  on public.recommendations using gin (market_regime_json);

create index if not exists idx_recommendations_analysis_quality_json_gin
  on public.recommendations using gin (analysis_quality_json);

create index if not exists idx_recommendations_edge_score_json_gin
  on public.recommendations using gin (edge_score_json);

create index if not exists idx_recommendations_confidence_calibration_json_gin
  on public.recommendations using gin (confidence_calibration_json);

create index if not exists idx_recommendations_portfolio_risk_json_gin
  on public.recommendations using gin (portfolio_risk_json);

-- Update trigger for recommendations.
do $$
begin
  if not exists (
    select 1
    from pg_trigger
    where tgname = 'trg_recommendations_updated_at'
  ) then
    create trigger trg_recommendations_updated_at
    before update on public.recommendations
    for each row
    execute function public.set_updated_at();
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 3) New table: market_regimes
-- -----------------------------------------------------------------------------
-- Optional normalized history of market regime classifications.
create table if not exists public.market_regimes (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references auth.users(id) on delete cascade,
  recommendation_id uuid references public.recommendations(id) on delete set null,
  symbol text not null,
  regime text not null check (
    regime in (
      'strong_bull',
      'moderate_bull',
      'consolidation',
      'sideways',
      'elevated_volatility',
      'range',
      'high_volatility',
      'bear',
      'panic'
    )
  ),
  payload jsonb not null default '{}'::jsonb,
  detected_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_market_regimes_user_detected
  on public.market_regimes(user_id, detected_at desc);

create index if not exists idx_market_regimes_symbol_detected
  on public.market_regimes(symbol, detected_at desc);

create index if not exists idx_market_regimes_recommendation
  on public.market_regimes(recommendation_id);

create index if not exists idx_market_regimes_payload_gin
  on public.market_regimes using gin (payload);

-- -----------------------------------------------------------------------------
-- 4) New table: confidence_calibration
-- -----------------------------------------------------------------------------
-- Persistent calibration observations replacing volatile in-memory-only history.
create table if not exists public.confidence_calibration (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references auth.users(id) on delete cascade,
  recommendation_id uuid references public.recommendations(id) on delete set null,
  symbol text,
  predicted_confidence_pct numeric(6, 3) not null check (predicted_confidence_pct between 0 and 100),
  realized_success boolean,
  realized_return_pct numeric(9, 4),
  bucket text,
  payload jsonb not null default '{}'::jsonb,
  observed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_conf_calibration_user_observed
  on public.confidence_calibration(user_id, observed_at desc);

create index if not exists idx_conf_calibration_recommendation
  on public.confidence_calibration(recommendation_id);

create index if not exists idx_conf_calibration_bucket
  on public.confidence_calibration(bucket);

create index if not exists idx_conf_calibration_payload_gin
  on public.confidence_calibration using gin (payload);

-- -----------------------------------------------------------------------------
-- 5) New table: portfolio_risk_snapshots
-- -----------------------------------------------------------------------------
-- Stores periodic risk snapshots for recommendation and portfolio state.
create table if not exists public.portfolio_risk_snapshots (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references auth.users(id) on delete cascade,
  recommendation_id uuid references public.recommendations(id) on delete set null,
  symbol text,
  total_risk_score numeric(6, 2) not null default 0,
  concentration_risk numeric(6, 2) not null default 0,
  correlation_risk numeric(6, 2) not null default 0,
  value_at_risk_pct numeric(8, 4) not null default 0,
  expected_shortfall_pct numeric(8, 4) not null default 0,
  max_potential_drawdown_pct numeric(8, 4) not null default 0,
  payload jsonb not null default '{}'::jsonb,
  snapshot_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_portfolio_risk_user_snapshot
  on public.portfolio_risk_snapshots(user_id, snapshot_at desc);

create index if not exists idx_portfolio_risk_recommendation
  on public.portfolio_risk_snapshots(recommendation_id);

create index if not exists idx_portfolio_risk_payload_gin
  on public.portfolio_risk_snapshots using gin (payload);

-- -----------------------------------------------------------------------------
-- 6) New table: watchlist_analysis
-- -----------------------------------------------------------------------------
-- Stores AI watchlist summaries (scanned vs qualified + structured deltas).
create table if not exists public.watchlist_analysis (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references auth.users(id) on delete cascade,
  as_of timestamptz not null default now(),
  scanned_count int not null default 0,
  qualified_count int not null default 0,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_watchlist_analysis_user_asof
  on public.watchlist_analysis(user_id, as_of desc);

create index if not exists idx_watchlist_analysis_payload_gin
  on public.watchlist_analysis using gin (payload);

-- -----------------------------------------------------------------------------
-- 7) New table: investment_journal_insights
-- -----------------------------------------------------------------------------
-- Stores AI journal insights, repeated mistakes, and best/worst asset snapshots.
create table if not exists public.investment_journal_insights (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references auth.users(id) on delete cascade,
  period text not null,
  insight_id text,
  question text,
  answer text,
  repeated_mistakes_json jsonb not null default '[]'::jsonb,
  best_assets_json jsonb not null default '[]'::jsonb,
  worst_assets_json jsonb not null default '[]'::jsonb,
  payload jsonb not null default '{}'::jsonb,
  as_of timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_journal_insights_user_asof
  on public.investment_journal_insights(user_id, as_of desc);

create index if not exists idx_journal_insights_period
  on public.investment_journal_insights(period);

create index if not exists idx_journal_insights_payload_gin
  on public.investment_journal_insights using gin (payload);

-- -----------------------------------------------------------------------------
-- 8) New table: analysis_factor_contributions
-- -----------------------------------------------------------------------------
-- Normalized factor contributions for explainability analytics per recommendation.
create table if not exists public.analysis_factor_contributions (
  id uuid primary key default uuid_generate_v4(),
  recommendation_id uuid not null references public.recommendations(id) on delete cascade,
  factor_key text not null,
  factor_name text not null,
  weight numeric(10, 6) not null,
  score numeric(10, 6) not null,
  contribution numeric(10, 6) not null,
  details text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_factor_contrib_recommendation
  on public.analysis_factor_contributions(recommendation_id);

create index if not exists idx_factor_contrib_factor_key
  on public.analysis_factor_contributions(factor_key);

-- -----------------------------------------------------------------------------
-- 9) New table: recommendation_reviews
-- -----------------------------------------------------------------------------
-- Recommendation-level reviews supporting explainability and post-analysis QA.
create table if not exists public.recommendation_reviews (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references auth.users(id) on delete cascade,
  recommendation_id uuid not null references public.recommendations(id) on delete cascade,
  review_score int not null default 50 check (review_score between 1 and 100),
  review_summary text,
  reasons_not_to_buy text[] not null default '{}',
  what_worked text[] not null default '{}',
  what_failed text[] not null default '{}',
  improvement_actions text[] not null default '{}',
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_recommendation_reviews_user_created
  on public.recommendation_reviews(user_id, created_at desc);

create index if not exists idx_recommendation_reviews_recommendation
  on public.recommendation_reviews(recommendation_id);

create index if not exists idx_recommendation_reviews_payload_gin
  on public.recommendation_reviews using gin (payload);

-- -----------------------------------------------------------------------------
-- 10) updated_at columns + triggers for existing operational tables
-- -----------------------------------------------------------------------------
-- Add updated_at to existing tables where mutable rows are expected.
alter table public.user_subscriptions
  add column if not exists updated_at timestamptz not null default now();

alter table public.paper_portfolios
  add column if not exists updated_at timestamptz not null default now();

alter table public.trade_reviews
  add column if not exists updated_at timestamptz not null default now();

alter table public.backtest_runs
  add column if not exists updated_at timestamptz not null default now();

alter table public.research_decision_logs
  add column if not exists updated_at timestamptz not null default now();

-- Trigger wiring helper: create only if missing.
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_market_regimes_updated_at') then
    create trigger trg_market_regimes_updated_at
    before update on public.market_regimes
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_confidence_calibration_updated_at') then
    create trigger trg_confidence_calibration_updated_at
    before update on public.confidence_calibration
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_portfolio_risk_snapshots_updated_at') then
    create trigger trg_portfolio_risk_snapshots_updated_at
    before update on public.portfolio_risk_snapshots
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_watchlist_analysis_updated_at') then
    create trigger trg_watchlist_analysis_updated_at
    before update on public.watchlist_analysis
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_investment_journal_insights_updated_at') then
    create trigger trg_investment_journal_insights_updated_at
    before update on public.investment_journal_insights
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_analysis_factor_contributions_updated_at') then
    create trigger trg_analysis_factor_contributions_updated_at
    before update on public.analysis_factor_contributions
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_recommendation_reviews_updated_at') then
    create trigger trg_recommendation_reviews_updated_at
    before update on public.recommendation_reviews
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_user_subscriptions_updated_at') then
    create trigger trg_user_subscriptions_updated_at
    before update on public.user_subscriptions
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_paper_portfolios_updated_at') then
    create trigger trg_paper_portfolios_updated_at
    before update on public.paper_portfolios
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_trade_reviews_updated_at') then
    create trigger trg_trade_reviews_updated_at
    before update on public.trade_reviews
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_backtest_runs_updated_at') then
    create trigger trg_backtest_runs_updated_at
    before update on public.backtest_runs
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_research_decision_logs_updated_at') then
    create trigger trg_research_decision_logs_updated_at
    before update on public.research_decision_logs
    for each row execute function public.set_updated_at();
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 11) Row Level Security for new tables
-- -----------------------------------------------------------------------------
alter table public.market_regimes enable row level security;
alter table public.confidence_calibration enable row level security;
alter table public.portfolio_risk_snapshots enable row level security;
alter table public.watchlist_analysis enable row level security;
alter table public.investment_journal_insights enable row level security;
alter table public.analysis_factor_contributions enable row level security;
alter table public.recommendation_reviews enable row level security;

-- market_regimes policies
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'market_regimes' and policyname = 'Users can read own market regimes'
  ) then
    create policy "Users can read own market regimes"
      on public.market_regimes for select
      using (user_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'market_regimes' and policyname = 'Users can insert own market regimes'
  ) then
    create policy "Users can insert own market regimes"
      on public.market_regimes for insert
      with check (user_id = auth.uid());
  end if;
end $$;

-- confidence_calibration policies
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'confidence_calibration' and policyname = 'Users can read own confidence calibration'
  ) then
    create policy "Users can read own confidence calibration"
      on public.confidence_calibration for select
      using (user_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'confidence_calibration' and policyname = 'Users can insert own confidence calibration'
  ) then
    create policy "Users can insert own confidence calibration"
      on public.confidence_calibration for insert
      with check (user_id = auth.uid());
  end if;
end $$;

-- portfolio_risk_snapshots policies
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'portfolio_risk_snapshots' and policyname = 'Users can read own portfolio risk snapshots'
  ) then
    create policy "Users can read own portfolio risk snapshots"
      on public.portfolio_risk_snapshots for select
      using (user_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'portfolio_risk_snapshots' and policyname = 'Users can insert own portfolio risk snapshots'
  ) then
    create policy "Users can insert own portfolio risk snapshots"
      on public.portfolio_risk_snapshots for insert
      with check (user_id = auth.uid());
  end if;
end $$;

-- watchlist_analysis policies
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'watchlist_analysis' and policyname = 'Users can read own watchlist analysis'
  ) then
    create policy "Users can read own watchlist analysis"
      on public.watchlist_analysis for select
      using (user_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'watchlist_analysis' and policyname = 'Users can insert own watchlist analysis'
  ) then
    create policy "Users can insert own watchlist analysis"
      on public.watchlist_analysis for insert
      with check (user_id = auth.uid());
  end if;
end $$;

-- investment_journal_insights policies
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'investment_journal_insights' and policyname = 'Users can read own investment journal insights'
  ) then
    create policy "Users can read own investment journal insights"
      on public.investment_journal_insights for select
      using (user_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'investment_journal_insights' and policyname = 'Users can insert own investment journal insights'
  ) then
    create policy "Users can insert own investment journal insights"
      on public.investment_journal_insights for insert
      with check (user_id = auth.uid());
  end if;
end $$;

-- analysis_factor_contributions policies (ownership through recommendations table)
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'analysis_factor_contributions' and policyname = 'Users can read own factor contributions'
  ) then
    create policy "Users can read own factor contributions"
      on public.analysis_factor_contributions for select
      using (
        exists (
          select 1
          from public.recommendations r
          where r.id = recommendation_id
          and r.user_id = auth.uid()
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'analysis_factor_contributions' and policyname = 'Users can insert own factor contributions'
  ) then
    create policy "Users can insert own factor contributions"
      on public.analysis_factor_contributions for insert
      with check (
        exists (
          select 1
          from public.recommendations r
          where r.id = recommendation_id
          and r.user_id = auth.uid()
        )
      );
  end if;
end $$;

-- recommendation_reviews policies
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'recommendation_reviews' and policyname = 'Users can read own recommendation reviews'
  ) then
    create policy "Users can read own recommendation reviews"
      on public.recommendation_reviews for select
      using (user_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'recommendation_reviews' and policyname = 'Users can insert own recommendation reviews'
  ) then
    create policy "Users can insert own recommendation reviews"
      on public.recommendation_reviews for insert
      with check (user_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'recommendation_reviews' and policyname = 'Users can update own recommendation reviews'
  ) then
    create policy "Users can update own recommendation reviews"
      on public.recommendation_reviews for update
      using (user_id = auth.uid())
      with check (user_id = auth.uid());
  end if;
end $$;

commit;
