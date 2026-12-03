-- RailBird Authless Supabase Enrichment Schema (ADR-0002)
-- Solana remains the sole source of truth for all financial state.
-- Zero user accounts or Supabase Auth; public read-only via RLS, server-only writes.

create table if not exists public.verified_resolvers (
  pubkey text not null,
  network text not null check (network in ('devnet', 'mainnet')),
  display_name text not null check (char_length(trim(display_name)) > 0),
  role text not null check (char_length(trim(role)) > 0),
  x_handle text,
  avatar_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (pubkey, network)
);

create index if not exists idx_verified_resolvers_network_active
  on public.verified_resolvers (network, is_active);

create table if not exists public.rail_metadata (
  bet_vault_pda text not null,
  network text not null check (network in ('devnet', 'mainnet')),
  stream_url text,
  venue text,
  score_a integer check (score_a is null or score_a >= 0),
  score_b integer check (score_b is null or score_b >= 0),
  race_target integer check (race_target is null or race_target > 0),
  frame_note text,
  updated_at timestamptz not null default now(),
  updated_by text,
  primary key (bet_vault_pda, network)
);

create index if not exists idx_rail_metadata_network_updated
  on public.rail_metadata (network, updated_at desc);

create table if not exists public.odds_snapshots (
  id bigint generated always as identity primary key,
  bet_vault_pda text not null,
  network text not null check (network in ('devnet', 'mainnet')),
  captured_at timestamptz not null default now(),
  prob_a double precision not null check (prob_a >= 0 and prob_a <= 1),
  pot_usdc double precision not null check (pot_usdc >= 0),
  event_type text not null check (event_type in ('launch', 'trade', 'resolve')),
  trade_side text check (trade_side is null or trade_side in ('yes', 'no', 'flip_yes', 'flip_no')),
  trade_amount_usdc double precision check (trade_amount_usdc is null or trade_amount_usdc >= 0),
  tx_signature text not null unique
);

create index if not exists idx_odds_snapshots_rail_time
  on public.odds_snapshots (bet_vault_pda, network, captured_at asc, id asc);

create index if not exists idx_odds_snapshots_network_time
  on public.odds_snapshots (network, captured_at desc, id desc);

-- Row Level Security: public read, server-only write (no anon/authenticated writes)
alter table public.verified_resolvers enable row level security;
alter table public.rail_metadata enable row level security;
alter table public.odds_snapshots enable row level security;

revoke insert, update, delete, truncate on public.verified_resolvers from anon, authenticated;
revoke insert, update, delete, truncate on public.rail_metadata from anon, authenticated;
revoke insert, update, delete, truncate on public.odds_snapshots from anon, authenticated;

grant select on public.verified_resolvers to anon, authenticated;
grant select on public.rail_metadata to anon, authenticated;
grant select on public.odds_snapshots to anon, authenticated;

drop policy if exists "Public read verified_resolvers" on public.verified_resolvers;
create policy "Public read verified_resolvers"
  on public.verified_resolvers
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Public read rail_metadata" on public.rail_metadata;
create policy "Public read rail_metadata"
  on public.rail_metadata
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Public read odds_snapshots" on public.odds_snapshots;
create policy "Public read odds_snapshots"
  on public.odds_snapshots
  for select
  to anon, authenticated
  using (true);
