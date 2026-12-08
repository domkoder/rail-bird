# RailBird

Live, escrowed prediction markets for head-to-head cue sports on Solana. Spectators can place **Opening Stakes** before break-off, execute **Live Trades** (Buy, Cash Out, and 0%-fee Flip of **Outcome Shares**) as frames unfold, watch embedded livestreams alongside live frame scoreboards and Score-Implied Fair Odds, embed chromeless OBS overlays, and inspect protocol metrics.

- **Live App:** [rail-bird-mocha.vercel.app](https://rail-bird-mocha.vercel.app/)
- **Landing Page:** [rail-bird-landing.vercel.app](https://rail-bird-landing.vercel.app/)
- **X:** [@railbird_b](https://x.com/railbird_b)
- **Repository:** [github.com/domkoder/rail-bird](https://github.com/domkoder/rail-bird)

## Architecture

- **Frontend:** Next.js 16.5 (App Router), React 19, TypeScript, and [Astryx](https://astryx.design) components/themes.
- **On-Chain Source of Truth (Solana):** Predict's Bet Vault v2 & Paradigm's dynamic time-decaying pm-AMM via `@pm-amm/sdk`. All collateral escrow, **Opening Stakes**, **Live Trades**, current odds, and final settlement live on Solana. All browser RPC calls are proxied through `/api/rpc/[network]` to avoid public RPC rate limits.
- **Authless Enrichment Layer (Supabase):** Stores `verified_resolvers`, `rail_metadata` (title, stream URL, venue, live frame scoreboard), and `odds_snapshots` (verified historical odds). There are no user accounts—writes are authorized by Solana wallet signatures matching the on-chain **Resolver** or by verified on-chain transactions. See [docs/adr/0002-solana-source-of-truth-supabase-enrichment.md](docs/adr/0002-solana-source-of-truth-supabase-enrichment.md).
- **Domain Terminology:** All UI, code, and docs follow [GLOSSARY.md](GLOSSARY.md) (**Match**, **Rail**, **Opening Stake**, **Outcome Share**, **Live Trade**, **Resolver**, **Verified Resolver**, **Verified Rail**, **Community Rail**, **Practice Mode**, **Live Mode**).

### App Routes

| Route | Purpose |
| --- | --- |
| `/` | Main Rail Board (Verified & Community Rails, filter tabs, live stats bar) |
| `/create` | Guided Rail creation (discipline presets, race length, stream URL, venue) |
| `/rail/[pda]` | Watch-Party Terminal (stream embed, Resolver scoreboard, Fair Odds, odds chart, Opening Stakes, Live Trading, settlement/void/claim) |
| `/overlay/[pda]` | Chromeless OBS Stream Overlay (`1280×180` transparent broadcast widget) |
| `/analytics` | Standalone Protocol Analytics Dashboard (TVL, volume, active Rails, Verified Resolver activity) |

### API Routes

- `POST /api/rpc/[network]` — Server-side Solana JSON-RPC proxy (`devnet` / `mainnet`)
- `POST /api/faucet` — Practice Mode mUSDC faucet proxy
- `POST /api/practice-topup` — Practice Mode server-assisted Devnet SOL rent top-up
- `GET /api/rails/enrichment` & `GET /api/rails/[pda]/enrichment` — Read Verified Resolver & Rail metadata enrichment
- `POST /api/rails/[pda]/metadata` — Resolver-signed Rail metadata & scoreboard updates
- `POST /api/rails/[pda]/snapshot` — Transaction-verified odds snapshot recording
- `GET /api/analytics` — Aggregated on-chain + enriched protocol metrics

## Practice Mode vs. Live Mode

- **Practice Mode (default):** Zero-setup play-money mode backed by Solana Devnet. On first visit, RailBird creates a local burner wallet, funds play-money mUSDC via `/api/faucet`, and tops up Devnet SOL via `/api/practice-topup` when needed to create a Rail. Burner keys can be exported, imported, or reset from the top bar.
- **Live Mode (opt-in):** Real-money mode backed by Solana Mainnet USDC. Connects via Wallet Standard (Phantom, Solflare, Backpack, Coinbase, Jupiter, etc.) with an explicit unaudited-software risk disclosure and a per-action USDC stake cap (`NEXT_PUBLIC_LIVE_MODE_MAX_STAKE_USDC`, default `$10`).

## Environment Variables

Create `.env.local` at the repository root:

| Variable | Required | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | For enrichment | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | For enrichment | Supabase public anon key (or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) |
| `SUPABASE_SERVICE_ROLE_KEY` | For enrichment writes | Server-only Supabase service-role key (or `SUPABASE_SECRET_KEY`) |
| `SOLANA_DEVNET_RPC_URL` | Recommended | Server-side Solana Devnet RPC endpoint (falls back to public Devnet RPC) |
| `SOLANA_MAINNET_RPC_URL` | For Live Mode | Server-side Solana Mainnet RPC endpoint |
| `PRACTICE_SPONSOR_SECRET_KEY` | For Practice Mode create | Base58 or JSON-array Devnet sponsor keypair used by `/api/practice-topup` |
| `NEXT_PUBLIC_LIVE_MODE_MAX_STAKE_USDC` | Optional | Per-action Live Mode stake cap in USDC (default `10`) |
| `DEVNET_FAUCET_URL` | Optional | Override upstream Devnet mUSDC faucet URL (or `NEXT_PUBLIC_DEVNET_FAUCET_URL`) |
| `RAILBIRD_URL` / `RAILBIRD_NETWORK` | Smoke check only | Target URL and network (`devnet` \| `mainnet`) for `yarn smoke:enrichment` |

## Database Setup & Verified Resolver Seeding

1. Apply Supabase migrations in `supabase/migrations/`:
   ```bash
   npx supabase db push
   ```
2. Seed the flagship **Verified Resolver** profiles (`supabase/seed.sql`, idempotent `ON CONFLICT (pubkey, network) DO UPDATE` for both `devnet` and `mainnet`):
   ```bash
   psql "$SUPABASE_DB_URL" -f supabase/seed.sql
   ```
   *(Or paste [supabase/seed.sql](supabase/seed.sql) into the Supabase SQL Editor.)*

## Getting Started & Verification

```bash
yarn install
yarn dev                  # Start Next.js dev server on http://localhost:3000
```

### Verification Commands

```bash
yarn typecheck            # TypeScript check (tsc --noEmit)
yarn lint                 # ESLint
yarn test                 # Vitest unit & route integration suite
yarn test:e2e             # Playwright E2E suite (board, terminal, overlay, analytics, Live Mode)
yarn quickstart:devnet       # Live Solana Devnet CLI smoke test (@pm-amm/sdk createBetVault + betCommit)
yarn smoke:enrichment        # Verify live Supabase enrichment (degraded: false) against a running dev server
yarn build                   # Production Next.js build
yarn astryx doctor --built app # Astryx component & theme compliance check
```

## Static Landing Page & Chalkboard

The standalone marketing site and **Chalkboard** (X post generator) live in [landing/](landing/) with zero build step. See [landing/README.md](landing/README.md) for local preview and Vercel deployment instructions.
