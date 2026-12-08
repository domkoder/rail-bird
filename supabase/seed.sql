-- RailBird Flagship Verified Resolver Seed
--
-- Idempotent seed for public.verified_resolvers on both Practice Mode (devnet)
-- and Live Mode (mainnet).
--
-- Apply via Supabase SQL Editor, or run with the project service-role client:
--   npx supabase db push   # ensure migrations are applied first
--   psql "$SUPABASE_DB_URL" -f supabase/seed.sql

insert into public.verified_resolvers (
  pubkey,
  network,
  display_name,
  role,
  x_handle,
  is_active
)
values
  (
    '8Gd9MmYPjDTM95LbbfWn45tdFgzjng4wUkrkiWKWG2Ey',
    'devnet',
    'RailBird',
    'Verified',
    '@railbird_b',
    true
  ),
  (
    '8Gd9MmYPjDTM95LbbfWn45tdFgzjng4wUkrkiWKWG2Ey',
    'mainnet',
    'RailBird',
    'Verified',
    '@railbird_b',
    true
  ),
  (
    '4kDSX6pUkSMDXgKLMFVm1itSFfVDDcMQCSUb7cXsEFjP',
    'devnet',
    'RailBird',
    'Verified',
    '@railbird_b',
    true
  ),
  (
    '4kDSX6pUkSMDXgKLMFVm1itSFfVDDcMQCSUb7cXsEFjP',
    'mainnet',
    'RailBird',
    'Verified',
    '@railbird_b',
    true
  )
on conflict (pubkey, network) do update set
  display_name = excluded.display_name,
  role = excluded.role,
  x_handle = excluded.x_handle,
  is_active = excluded.is_active,
  updated_at = now();
