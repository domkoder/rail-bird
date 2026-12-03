# Solana as Sole Source of Truth with Authless Supabase Enrichment

Solana remains the sole source of truth for all financial state—**Opening Stakes**, live pool reserves and odds, **Outcome Share** balances, settlement outcomes, and void refunds. Supabase is used strictly as an authless enrichment and historical projection layer (`verified_resolvers`, `rail_metadata`, and `odds_snapshots`) with zero user accounts; all writes pass through Next.js API routes verified by Solana wallet signatures (matching the on-chain **Resolver**) or verified on-chain transactions.

## Considered Options

- **Zero-database (Solana + static config only):** Rejected because dynamic live frame scoreboards, arbitrary creator stream links, historical odds charts, and rich analytics cannot be cleanly served from Solana's 64-byte on-chain label and current-only pool reserves without hitting severe RPC indexing limits.
- **Full Supabase Auth + user accounts:** Rejected because login walls destroy RailBird's 1-click zero-setup **Practice Mode** onboarding and add unnecessary auth/profile complexity during a 5-day sprint.

## Consequences

- Every board, **Rail**, overlay, and analytics view must degrade gracefully to Solana-only data if a **Rail** has no Supabase row (for example, created directly on-chain or via CLI) or if Supabase is temporarily unreachable.
- Price snapshots in `odds_snapshots` must always be computed server-side from verified on-chain state rather than trusting client-supplied numbers.
