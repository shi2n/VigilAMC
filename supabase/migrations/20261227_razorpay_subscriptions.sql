-- VigilAMC: Razorpay Subscriptions schema linked to Supabase auth.users
-- Run this migration in Supabase SQL Editor or via `supabase db push`.

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  razorpay_subscription_id text unique,
  razorpay_customer_id text,
  plan_tier text not null default 'basic'
    check (plan_tier in ('basic', 'pro', 'max', 'custom')),
  subscription_status text not null default 'inactive'
    check (subscription_status in ('inactive', 'active', 'past_due', 'halted', 'cancelled')),
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_subscriptions_user_id
  on public.subscriptions (user_id);

create index if not exists idx_subscriptions_razorpay_subscription_id
  on public.subscriptions (razorpay_subscription_id);

create index if not exists idx_subscriptions_status
  on public.subscriptions (subscription_status);

-- Keep updated_at fresh on every update
create or replace function public.set_subscriptions_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_subscriptions_updated_at on public.subscriptions;
create trigger trg_subscriptions_updated_at
  before update on public.subscriptions
  for each row
  execute function public.set_subscriptions_updated_at();

-- Row Level Security: users can read only their own subscription row;
-- server-side API routes & webhooks write via SUPABASE_SERVICE_ROLE_KEY.
alter table public.subscriptions enable row level security;

drop policy if exists "Users can view own subscription" on public.subscriptions;
create policy "Users can view own subscription"
  on public.subscriptions
  for select
  to authenticated
  using (auth.uid() = user_id);
