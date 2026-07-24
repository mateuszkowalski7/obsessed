-- 20260724_paper_trading_mvp.sql
-- MVP paper trading lifecycle, automation audit, and benchmark time-series.
-- Additive only.

begin;

alter table public.paper_trades
  add column if not exists payload jsonb not null default '{}'::jsonb;

alter table public.paper_trades
  add column if not exists external_id text;

create table if not exists public.paper_positions (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  symbol text not null,
  direction text not null check (direction in ('LONG', 'SHORT')),
  status text not null default 'OPEN' check (status in ('OPEN', 'CLOSED')),
  open_trade_id uuid references public.paper_trades(id) on delete set null,
  close_trade_id uuid references public.paper_trades(id) on delete set null,
  open_time timestamptz not null default now(),
  close_time timestamptz,
  open_price numeric(18,6) not null,
  close_price numeric(18,6),
  quantity numeric(18,6) not null,
  entry_value numeric(18,6) not null,
  exit_value numeric(18,6),
  commission_paid numeric(18,6) not null default 0,
  slippage_paid numeric(18,6) not null default 0,
  pnl_nominal numeric(18,6),
  pnl_pct numeric(12,6),
  stop_loss numeric(18,6),
  take_profit numeric(18,6),
  entry_reason text,
  exit_reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.auto_trade_decisions (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  happened_at timestamptz not null default now(),
  instrument text not null,
  action text not null check (action in ('BUY', 'SELL', 'HOLD')),
  score numeric(10,4),
  seen_price numeric(18,6),
  executed_price numeric(18,6),
  reason text,
  no_buy_reason text,
  strategy_version text,
  dry_run boolean not null default false,
  data_source text,
  execution_status text not null default 'planned',
  trade_id uuid references public.paper_trades(id) on delete set null,
  idempotency_key text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.benchmark_series_points (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  series_name text not null,
  point_time timestamptz not null,
  value numeric(18,6) not null,
  symbol text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, series_name, point_time)
);

create table if not exists public.automation_cycles (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  cycle_type text not null,
  idempotency_key text not null,
  status text not null check (status in ('running', 'success', 'error', 'skipped')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  error_message text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, cycle_type, idempotency_key)
);

create index if not exists idx_paper_positions_user_status
  on public.paper_positions(user_id, status, open_time desc);
create index if not exists idx_auto_trade_decisions_user_time
  on public.auto_trade_decisions(user_id, happened_at desc);
create index if not exists idx_benchmark_series_user_name_time
  on public.benchmark_series_points(user_id, series_name, point_time desc);
create index if not exists idx_automation_cycles_user_type_started
  on public.automation_cycles(user_id, cycle_type, started_at desc);

alter table public.paper_positions enable row level security;
alter table public.auto_trade_decisions enable row level security;
alter table public.benchmark_series_points enable row level security;
alter table public.automation_cycles enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname='public' and tablename='paper_positions' and policyname='paper_positions_owner_select'
  ) then
    create policy paper_positions_owner_select on public.paper_positions
      for select using (auth.uid() = user_id);
  end if;
  if not exists (
    select 1 from pg_policies where schemaname='public' and tablename='paper_positions' and policyname='paper_positions_owner_write'
  ) then
    create policy paper_positions_owner_write on public.paper_positions
      for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname='public' and tablename='auto_trade_decisions' and policyname='auto_trade_decisions_owner_select'
  ) then
    create policy auto_trade_decisions_owner_select on public.auto_trade_decisions
      for select using (auth.uid() = user_id);
  end if;
  if not exists (
    select 1 from pg_policies where schemaname='public' and tablename='auto_trade_decisions' and policyname='auto_trade_decisions_owner_write'
  ) then
    create policy auto_trade_decisions_owner_write on public.auto_trade_decisions
      for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname='public' and tablename='benchmark_series_points' and policyname='benchmark_series_points_owner_select'
  ) then
    create policy benchmark_series_points_owner_select on public.benchmark_series_points
      for select using (auth.uid() = user_id);
  end if;
  if not exists (
    select 1 from pg_policies where schemaname='public' and tablename='benchmark_series_points' and policyname='benchmark_series_points_owner_write'
  ) then
    create policy benchmark_series_points_owner_write on public.benchmark_series_points
      for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname='public' and tablename='automation_cycles' and policyname='automation_cycles_owner_select'
  ) then
    create policy automation_cycles_owner_select on public.automation_cycles
      for select using (auth.uid() = user_id);
  end if;
  if not exists (
    select 1 from pg_policies where schemaname='public' and tablename='automation_cycles' and policyname='automation_cycles_owner_write'
  ) then
    create policy automation_cycles_owner_write on public.automation_cycles
      for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
end $$;

commit;
