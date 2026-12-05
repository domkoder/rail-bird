-- Add optional off-chain Rail Title (tournament / competition / round) and created_at
-- for newest-first Main Board ordering.

alter table public.rail_metadata
  add column if not exists title text check (title is null or char_length(title) <= 160),
  add column if not exists created_at timestamptz not null default now();

-- Backfill created_at from updated_at for any pre-existing rows so historical ordering stays intact
update public.rail_metadata
set created_at = updated_at
where created_at > updated_at;

create index if not exists idx_rail_metadata_network_created
  on public.rail_metadata (network, created_at desc);
