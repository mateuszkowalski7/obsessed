-- 20260724_persistent_data_layer.sql
-- Point 6: durable Supabase persistence layer for analytics/research/execution entities.
-- Safe additive migration only: no DROP/TRUNCATE/destructive ALTER.

begin;

create extension if not exists "uuid-ossp";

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
-- market_data_snapshots
-- -----------------------------------------------------------------------------
create table if not exists public.market_data_snapshots (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  symbol text not null,
  asset_type text,
  provider text not null,
  requested_timeframe text not null,
  price numeric(18,6),
  source_timestamp timestamptz,
  fetched_at timestamptz,
  quality_status text not null,
  quality_score numeric(6,2) not null default 0,
  market_open boolean not null default false,
  session_type text not null default 'unknown',
  can_generate_analysis boolean not null default false,
  can_generate_immediate_trade_signal boolean not null default false,
  can_generate_recommendation boolean not null default false,
  data_age_seconds integer not null default 0,
  allowed_age_seconds integer not null default 0,
  source_timestamp_utc timestamptz,
  source_timestamp_exchange timestamptz,
  source_timestamp_warsaw timestamptz,
  exchange_timezone text,
  missing_fields text[] not null default '{}',
  quality_metadata jsonb not null default '{}'::jsonb,
  raw_payload jsonb,
  snapshot_at timestamptz not null default now(),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.market_data_snapshots is 'Per-symbol market-data quality snapshots for audit and recommendation gating.';
comment on column public.market_data_snapshots.requested_timeframe is 'Requested horizon used by quality policy: intraday, 4h, daily, swing.';
comment on column public.market_data_snapshots.quality_status is 'Resolved quality status after session-aware policy evaluation.';
comment on column public.market_data_snapshots.payload is 'Full provider payload and diagnostics JSON for forensic/debug usage.';

create index if not exists idx_market_data_snapshots_user_snapshot
  on public.market_data_snapshots(user_id, snapshot_at desc);
create index if not exists idx_market_data_snapshots_symbol_snapshot
  on public.market_data_snapshots(symbol, snapshot_at desc);
create index if not exists idx_market_data_snapshots_status
  on public.market_data_snapshots(quality_status, requested_timeframe);
create index if not exists idx_market_data_snapshots_payload_gin
  on public.market_data_snapshots using gin (payload);
create index if not exists idx_market_data_snapshots_missing_fields_gin
  on public.market_data_snapshots using gin (missing_fields);
create index if not exists idx_market_data_snapshots_quality_metadata_gin
  on public.market_data_snapshots using gin (quality_metadata);

-- -----------------------------------------------------------------------------
-- calibration_points
-- -----------------------------------------------------------------------------
create table if not exists public.calibration_points (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  recommendation_id uuid references public.recommendations(id) on delete set null,
  symbol text,
  model_name text not null,
  model_version text,
  strategy_version text,
  predicted_direction text,
  predicted_confidence_pct numeric(6,3) not null check (predicted_confidence_pct between 0 and 100),
  rating numeric(8,3),
  edge_score numeric(10,4),
  requested_timeframe text,
  market_regime text,
  analysis_quality_score numeric(10,4),
  prediction_timestamp timestamptz not null default now(),
  evaluation_horizon text,
  outcome_status text not null default 'pending',
  realized_success boolean,
  realized_return_pct numeric(10,4),
  outcome_timestamp timestamptz,
  brier_error numeric(10,6),
  bucket text,
  observed_at timestamptz not null default now(),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.calibration_points is 'Confidence calibration observations linking predicted probabilities to realized outcomes.';
comment on column public.calibration_points.brier_error is 'Optional per-point calibration loss value for reliability reporting.';
comment on column public.calibration_points.outcome_status is 'pending until evaluation horizon matures, then success or failure.';

create index if not exists idx_calibration_points_user_observed
  on public.calibration_points(user_id, observed_at desc);
create index if not exists idx_calibration_points_symbol_observed
  on public.calibration_points(symbol, observed_at desc);
create index if not exists idx_calibration_points_model_bucket
  on public.calibration_points(model_name, bucket);
create index if not exists idx_calibration_points_outcome_status
  on public.calibration_points(user_id, outcome_status, prediction_timestamp desc);
create index if not exists idx_calibration_points_payload_gin
  on public.calibration_points using gin (payload);

-- -----------------------------------------------------------------------------
-- strategy_versions
-- -----------------------------------------------------------------------------
create table if not exists public.strategy_versions (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  strategy_key text not null,
  version text not null,
  status text not null default 'draft',
  is_active boolean not null default false,
  config_json jsonb not null default '{}'::jsonb,
  notes text,
  deployed_at timestamptz,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, strategy_key, version)
);

comment on table public.strategy_versions is 'Versioned strategy definitions with auditable configs and lifecycle status.';
comment on column public.strategy_versions.config_json is 'Normalized strategy parameters for reproducible execution and backtesting.';

create index if not exists idx_strategy_versions_user_key
  on public.strategy_versions(user_id, strategy_key);
create index if not exists idx_strategy_versions_user_active
  on public.strategy_versions(user_id, is_active, created_at desc);
create index if not exists idx_strategy_versions_payload_gin
  on public.strategy_versions using gin (payload);

-- -----------------------------------------------------------------------------
-- strategy_metrics
-- -----------------------------------------------------------------------------
create table if not exists public.strategy_metrics (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  strategy_version_id uuid references public.strategy_versions(id) on delete set null,
  metric_date date not null,
  requested_timeframe text not null,
  net_return_pct numeric(10,4) not null default 0,
  sharpe_ratio numeric(10,4) not null default 0,
  max_drawdown_pct numeric(10,4) not null default 0,
  win_rate_pct numeric(10,4) not null default 0,
  trades_count integer not null default 0,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.strategy_metrics is 'Daily/periodic strategy KPIs used in research and deployment gates.';
comment on column public.strategy_metrics.metric_date is 'Date bucket for metric aggregation and reporting.';

create index if not exists idx_strategy_metrics_user_date
  on public.strategy_metrics(user_id, metric_date desc);
create index if not exists idx_strategy_metrics_strategy_date
  on public.strategy_metrics(strategy_version_id, metric_date desc);
create index if not exists idx_strategy_metrics_payload_gin
  on public.strategy_metrics using gin (payload);

-- -----------------------------------------------------------------------------
-- portfolio_risk_snapshots (existing in earlier migration; ensure additive shape)
-- -----------------------------------------------------------------------------
create table if not exists public.portfolio_risk_snapshots (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  recommendation_id uuid references public.recommendations(id) on delete set null,
  symbol text,
  total_risk_score numeric(6,2) not null default 0,
  concentration_risk numeric(6,2) not null default 0,
  correlation_risk numeric(6,2) not null default 0,
  value_at_risk_pct numeric(10,4) not null default 0,
  expected_shortfall_pct numeric(10,4) not null default 0,
  max_potential_drawdown_pct numeric(10,4) not null default 0,
  portfolio_value numeric(18,6),
  free_cash numeric(18,6),
  invested_capital numeric(18,6),
  open_risk numeric(18,6),
  largest_position_concentration_pct numeric(10,4),
  positions_count integer,
  drawdown_pct numeric(10,4),
  volatility numeric(10,4),
  sector_exposure jsonb not null default '[]'::jsonb,
  currency_exposure jsonb not null default '[]'::jsonb,
  asset_class_exposure jsonb not null default '[]'::jsonb,
  risk_breaches jsonb not null default '[]'::jsonb,
  payload jsonb not null default '{}'::jsonb,
  snapshot_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.portfolio_risk_snapshots
  add column if not exists portfolio_id uuid references public.paper_portfolios(id) on delete set null;
alter table public.portfolio_risk_snapshots
  add column if not exists risk_regime text;
alter table public.portfolio_risk_snapshots
  add column if not exists leverage_pct numeric(10,4);
alter table public.portfolio_risk_snapshots
  add column if not exists liquidity_risk_score numeric(10,4);

comment on table public.portfolio_risk_snapshots is 'Historical risk snapshots persisted per user/portfolio/recommendation context.';
comment on column public.portfolio_risk_snapshots.portfolio_id is 'Optional owning portfolio for portfolio-level risk snapshots.';

create index if not exists idx_portfolio_risk_snapshots_user_snapshot
  on public.portfolio_risk_snapshots(user_id, snapshot_at desc);
create index if not exists idx_portfolio_risk_snapshots_portfolio_snapshot
  on public.portfolio_risk_snapshots(portfolio_id, snapshot_at desc);
create index if not exists idx_portfolio_risk_snapshots_payload_gin
  on public.portfolio_risk_snapshots using gin (payload);
create index if not exists idx_portfolio_risk_snapshots_risk_breaches_gin
  on public.portfolio_risk_snapshots using gin (risk_breaches);

-- -----------------------------------------------------------------------------
-- recommendation_history
-- -----------------------------------------------------------------------------
create table if not exists public.recommendation_history (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  recommendation_id uuid references public.recommendations(id) on delete set null,
  symbol text not null,
  old_rating numeric(10,4),
  new_rating numeric(10,4),
  old_edge_score numeric(10,4),
  new_edge_score numeric(10,4),
  old_action text,
  new_action text,
  old_status text,
  new_status text,
  data_quality_gate jsonb not null default '{}'::jsonb,
  model_version text,
  strategy_version text,
  change_reason text,
  changed_at timestamptz not null default now(),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.recommendation_history is 'Append-only history of recommendation changes for explainability and compliance.';
comment on column public.recommendation_history.change_reason is 'Human/system rationale describing why recommendation fields changed.';

create index if not exists idx_recommendation_history_user_changed
  on public.recommendation_history(user_id, changed_at desc);
create index if not exists idx_recommendation_history_recommendation_changed
  on public.recommendation_history(recommendation_id, changed_at desc);
create index if not exists idx_recommendation_history_payload_gin
  on public.recommendation_history using gin (payload);
create index if not exists idx_recommendation_history_gate_gin
  on public.recommendation_history using gin (data_quality_gate);

-- -----------------------------------------------------------------------------
-- order_intents
-- -----------------------------------------------------------------------------
create table if not exists public.order_intents (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  recommendation_id uuid references public.recommendations(id) on delete set null,
  portfolio_id uuid references public.paper_portfolios(id) on delete set null,
  strategy_version_id uuid references public.strategy_versions(id) on delete set null,
  symbol text not null,
  side text not null check (side in ('BUY', 'SELL')),
  direction text not null check (direction in ('LONG', 'SHORT')),
  intent_type text not null default 'planned',
  status text not null default 'pending',
  quantity numeric(18,6),
  notional_usd numeric(18,6),
  limit_price numeric(18,6),
  stop_loss numeric(18,6),
  take_profit numeric(18,6),
  requested_at timestamptz not null default now(),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.order_intents is 'Intent-level execution records before broker fill confirmation.';
comment on column public.order_intents.intent_type is 'Planned or immediate intent classification for market-hours-aware execution.';

create index if not exists idx_order_intents_user_requested
  on public.order_intents(user_id, requested_at desc);
create index if not exists idx_order_intents_symbol_status
  on public.order_intents(symbol, status, requested_at desc);
create index if not exists idx_order_intents_recommendation
  on public.order_intents(recommendation_id);
create index if not exists idx_order_intents_payload_gin
  on public.order_intents using gin (payload);

-- -----------------------------------------------------------------------------
-- order_fills
-- -----------------------------------------------------------------------------
create table if not exists public.order_fills (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  order_intent_id uuid not null references public.order_intents(id) on delete cascade,
  symbol text not null,
  side text not null check (side in ('BUY', 'SELL')),
  direction text not null check (direction in ('LONG', 'SHORT')),
  fill_quantity numeric(18,6) not null,
  fill_price numeric(18,6) not null,
  fee_amount numeric(18,6) not null default 0,
  fee_currency text not null default 'USD',
  venue text,
  liquidity_flag text,
  filled_at timestamptz not null default now(),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.order_fills is 'Executed fills linked to order intents for post-trade analytics.';
comment on column public.order_fills.liquidity_flag is 'Maker/taker or venue-specific liquidity marker when available.';

create index if not exists idx_order_fills_user_filled
  on public.order_fills(user_id, filled_at desc);
create index if not exists idx_order_fills_intent_filled
  on public.order_fills(order_intent_id, filled_at desc);
create index if not exists idx_order_fills_payload_gin
  on public.order_fills using gin (payload);

-- -----------------------------------------------------------------------------
-- slippage_events
-- -----------------------------------------------------------------------------
create table if not exists public.slippage_events (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  order_intent_id uuid references public.order_intents(id) on delete set null,
  order_fill_id uuid references public.order_fills(id) on delete set null,
  symbol text not null,
  expected_price numeric(18,6) not null,
  fill_price numeric(18,6) not null,
  slippage_bps numeric(12,4) not null,
  spread_bps numeric(12,4),
  event_time timestamptz not null default now(),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.slippage_events is 'Observed execution slippage events used for execution quality monitoring.';
comment on column public.slippage_events.slippage_bps is 'Signed slippage in basis points between intent and fill prices.';

create index if not exists idx_slippage_events_user_time
  on public.slippage_events(user_id, event_time desc);
create index if not exists idx_slippage_events_symbol_time
  on public.slippage_events(symbol, event_time desc);
create index if not exists idx_slippage_events_fill
  on public.slippage_events(order_fill_id);
create index if not exists idx_slippage_events_payload_gin
  on public.slippage_events using gin (payload);

-- -----------------------------------------------------------------------------
-- spread_snapshots
-- -----------------------------------------------------------------------------
create table if not exists public.spread_snapshots (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  symbol text not null,
  source text not null,
  bid numeric(18,6),
  ask numeric(18,6),
  mid numeric(18,6),
  spread_abs numeric(18,6),
  spread_bps numeric(12,4),
  snapshot_at timestamptz not null default now(),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.spread_snapshots is 'Bid/ask spread snapshots used for slippage modelling and execution constraints.';
comment on column public.spread_snapshots.source is 'Data source identifier used for provenance and trust ranking.';

create index if not exists idx_spread_snapshots_user_time
  on public.spread_snapshots(user_id, snapshot_at desc);
create index if not exists idx_spread_snapshots_symbol_time
  on public.spread_snapshots(symbol, snapshot_at desc);
create index if not exists idx_spread_snapshots_payload_gin
  on public.spread_snapshots using gin (payload);

-- -----------------------------------------------------------------------------
-- strategy_validations
-- -----------------------------------------------------------------------------
create table if not exists public.strategy_validations (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  strategy_version_id uuid not null references public.strategy_versions(id) on delete cascade,
  validation_type text not null,
  status text not null,
  score numeric(10,4),
  validated_at timestamptz not null default now(),
  details_json jsonb not null default '{}'::jsonb,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.strategy_validations is 'Validation outcomes for strategy versions (risk, robustness, compliance, etc.).';
comment on column public.strategy_validations.details_json is 'Structured validation artifacts and threshold checks.';

create index if not exists idx_strategy_validations_user_validated
  on public.strategy_validations(user_id, validated_at desc);
create index if not exists idx_strategy_validations_version_validated
  on public.strategy_validations(strategy_version_id, validated_at desc);
create index if not exists idx_strategy_validations_payload_gin
  on public.strategy_validations using gin (payload);

-- -----------------------------------------------------------------------------
-- approval_events
-- -----------------------------------------------------------------------------
create table if not exists public.approval_events (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  strategy_version_id uuid references public.strategy_versions(id) on delete set null,
  recommendation_id uuid references public.recommendations(id) on delete set null,
  order_intent_id uuid references public.order_intents(id) on delete set null,
  event_type text not null,
  actor_type text not null,
  decision text not null,
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.approval_events is 'Human/system approval trail for strategy deployment and execution intents.';
comment on column public.approval_events.actor_type is 'Origin of decision, e.g., user, policy_engine, risk_engine.';

create index if not exists idx_approval_events_user_occurred
  on public.approval_events(user_id, occurred_at desc);
create index if not exists idx_approval_events_decision
  on public.approval_events(decision, occurred_at desc);
create index if not exists idx_approval_events_metadata_gin
  on public.approval_events using gin (metadata);

-- -----------------------------------------------------------------------------
-- Ensure FK constraints exist additively for tables that may pre-exist
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'portfolio_risk_snapshots_user_id_fkey'
  ) then
    alter table public.portfolio_risk_snapshots
      add constraint portfolio_risk_snapshots_user_id_fkey
      foreign key (user_id) references auth.users(id) on delete cascade;
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'portfolio_risk_snapshots_recommendation_id_fkey'
  ) then
    alter table public.portfolio_risk_snapshots
      add constraint portfolio_risk_snapshots_recommendation_id_fkey
      foreign key (recommendation_id) references public.recommendations(id) on delete set null;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- updated_at trigger wiring (idempotent)
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_market_data_snapshots_updated_at') then
    create trigger trg_market_data_snapshots_updated_at
    before update on public.market_data_snapshots
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_calibration_points_updated_at') then
    create trigger trg_calibration_points_updated_at
    before update on public.calibration_points
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_strategy_versions_updated_at') then
    create trigger trg_strategy_versions_updated_at
    before update on public.strategy_versions
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_strategy_metrics_updated_at') then
    create trigger trg_strategy_metrics_updated_at
    before update on public.strategy_metrics
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_portfolio_risk_snapshots_updated_at') then
    create trigger trg_portfolio_risk_snapshots_updated_at
    before update on public.portfolio_risk_snapshots
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_recommendation_history_updated_at') then
    create trigger trg_recommendation_history_updated_at
    before update on public.recommendation_history
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_order_intents_updated_at') then
    create trigger trg_order_intents_updated_at
    before update on public.order_intents
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_order_fills_updated_at') then
    create trigger trg_order_fills_updated_at
    before update on public.order_fills
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_slippage_events_updated_at') then
    create trigger trg_slippage_events_updated_at
    before update on public.slippage_events
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_spread_snapshots_updated_at') then
    create trigger trg_spread_snapshots_updated_at
    before update on public.spread_snapshots
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_strategy_validations_updated_at') then
    create trigger trg_strategy_validations_updated_at
    before update on public.strategy_validations
    for each row execute function public.set_updated_at();
  end if;

  if not exists (select 1 from pg_trigger where tgname = 'trg_approval_events_updated_at') then
    create trigger trg_approval_events_updated_at
    before update on public.approval_events
    for each row execute function public.set_updated_at();
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Row-level security + owner-scoped policies
-- -----------------------------------------------------------------------------
alter table public.market_data_snapshots enable row level security;
alter table public.calibration_points enable row level security;
alter table public.strategy_metrics enable row level security;
alter table public.portfolio_risk_snapshots enable row level security;
alter table public.recommendation_history enable row level security;
alter table public.order_intents enable row level security;
alter table public.order_fills enable row level security;
alter table public.slippage_events enable row level security;
alter table public.spread_snapshots enable row level security;
alter table public.strategy_versions enable row level security;
alter table public.strategy_validations enable row level security;
alter table public.approval_events enable row level security;

do $$
declare
  t text;
  tables text[] := array[
    'market_data_snapshots',
    'calibration_points',
    'strategy_metrics',
    'portfolio_risk_snapshots',
    'recommendation_history',
    'order_intents',
    'order_fills',
    'slippage_events',
    'spread_snapshots',
    'strategy_versions',
    'strategy_validations',
    'approval_events'
  ];
begin
  foreach t in array tables loop
    if not exists (
      select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_owner_select'
    ) then
      execute format('create policy %I on public.%I for select using (auth.uid() = user_id);', t || '_owner_select', t);
    end if;

    if not exists (
      select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_owner_insert'
    ) then
      execute format('create policy %I on public.%I for insert with check (auth.uid() = user_id);', t || '_owner_insert', t);
    end if;

    if not exists (
      select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_owner_update'
    ) then
      execute format('create policy %I on public.%I for update using (auth.uid() = user_id) with check (auth.uid() = user_id);', t || '_owner_update', t);
    end if;

    if not exists (
      select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_owner_delete'
    ) then
      execute format('create policy %I on public.%I for delete using (auth.uid() = user_id);', t || '_owner_delete', t);
    end if;
  end loop;
end $$;

commit;

-- -----------------------------------------------------------------------------
-- Post-migration verification queries (run manually)
-- -----------------------------------------------------------------------------
-- 1) Tables/columns presence:
-- select table_name from information_schema.tables
-- where table_schema = 'public' and table_name in (
--   'market_data_snapshots','calibration_points','strategy_metrics','portfolio_risk_snapshots',
--   'recommendation_history','order_intents','order_fills','slippage_events','spread_snapshots',
--   'strategy_versions','strategy_validations','approval_events'
-- ) order by table_name;

-- 2) RLS enabled flags:
-- select c.relname as table_name, c.relrowsecurity as rls_enabled
-- from pg_class c
-- join pg_namespace n on n.oid = c.relnamespace
-- where n.nspname = 'public' and c.relname in (
--   'market_data_snapshots','calibration_points','strategy_metrics','portfolio_risk_snapshots',
--   'recommendation_history','order_intents','order_fills','slippage_events','spread_snapshots',
--   'strategy_versions','strategy_validations','approval_events'
-- ) order by c.relname;

-- 3) Owner policies coverage:
-- select tablename, policyname, cmd
-- from pg_policies
-- where schemaname = 'public'
--   and tablename in (
--     'market_data_snapshots','calibration_points','strategy_metrics','portfolio_risk_snapshots',
--     'recommendation_history','order_intents','order_fills','slippage_events','spread_snapshots',
--     'strategy_versions','strategy_validations','approval_events'
--   )
-- order by tablename, policyname;

-- 4) Trigger wiring:
-- select event_object_table as table_name, trigger_name
-- from information_schema.triggers
-- where trigger_schema = 'public' and trigger_name like 'trg_%_updated_at'
-- order by event_object_table;

-- 5) Foreign key integrity checks:
-- select conname, conrelid::regclass as table_name, confrelid::regclass as references_table
-- from pg_constraint
-- where contype = 'f'
--   and conrelid::regclass::text like 'public.%'
--   and conrelid::regclass::text in (
--     'public.market_data_snapshots','public.calibration_points','public.strategy_metrics','public.portfolio_risk_snapshots',
--     'public.recommendation_history','public.order_intents','public.order_fills','public.slippage_events','public.spread_snapshots',
--     'public.strategy_versions','public.strategy_validations','public.approval_events'
--   )
-- order by conrelid::regclass::text, conname;
