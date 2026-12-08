# Hackathon Video Research Audit: Live Devnet Metrics, `pm-AMM` Thesis & Architecture Proof Points

*Captured: 2026-12-08 (UTC) · Primary sources: live `rail-bird-mocha.vercel.app` APIs, `@pm-amm/sdk` integration in `domkoder/rail-bird` (`4f0067f`), `docs/adr/0002-solana-source-of-truth-supabase-enrichment.md`, and Predict `pm-AMM` / Paradigm specification.*

---

## 1. Live Devnet On-Chain & Protocol State

Queried live from `GET https://rail-bird-mocha.vercel.app/api/analytics?network=devnet` (`generatedAt: 2026-12-08T12:42:04.555Z`):

| Metric | Live Devnet Value | Notes for Videos |
| --- | --- | --- |
| `enrichmentDegraded` | `false` | Live Supabase enrichment is healthy |
| Total **Rails** | `7` | `4` Verified Rails, `3` Community Rails |
| Active **Rails** | `4` | All `4` currently in `ready-to-launch` (`liveTradingRails: 0`) |
| Settled **Rails** | `1` | `FILLER vs VAN BOENING` (9-Ball) |
| Total Escrowed Collateral | `$70 mUSDC` | Across `7` Opening Stake backers |
| Recorded **Live Trades** | `1` | `$10 mUSDC` volume on `FILLER vs VAN BOENING` |
| Verified **Resolvers** | `3` | `RailBird Watch-Party Desk` (`@railbird_live`, 4 Rails) + 2 `@railbird_b` keys |

> **Critical Staging Takeaway (for ticket #23):** Right now `liveTradingRails: 0` and 3 of the 4 active Rails have `$0` escrowed. Before recording the Product Demo and Pitch videos, we **must** stage at least one active **Live Trading** Hero **Rail** on Devnet with Opening Stakes on both sides, multiple Live Trades (including a 0%-fee **Flip**), live frame scoreboard updates, and odds-history snapshots so the terminal, odds chart, and `/analytics` look alive on camera.

### Verifiable Solana Devnet Addresses & Explorer Links

- **Program ID (Predict Bet Vault v2 + `pm-AMM`)** (`lib/network-constants.ts#L3`):
  `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`
  https://explorer.solana.com/address/GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y?cluster=devnet
- **Devnet mUSDC Mint** (`lib/network-constants.ts#L4`):
  `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ`
- **Mainnet USDC Mint (Live Mode)** (`lib/network-constants.ts#L5`):
  `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`
- **Verified Live Trade Transaction (`FILLER vs VAN BOENING`, `$10 mUSDC` YES Buy, `probA: 0.6455`, pot `$50`)**:
  `2CWzjWp6aUhof5pfcw52564Q71EJXQwnWtLdQj2HJ4z4wV1hJNZBYi6s4RBzgAjWXzeHaME6AmHrUpxBs6fhiis1`
  https://explorer.solana.com/tx/2CWzjWp6aUhof5pfcw52564Q71EJXQwnWtLdQj2HJ4z4wV1hJNZBYi6s4RBzgAjWXzeHaME6AmHrUpxBs6fhiis1?cluster=devnet
- **Sample Existing Verified Rail PDAs**:
  - `AwpKHHUKbDie1MqZLg68Hb1WrrqxNfnbXV4yG8N8iibK` — *Fedor Gorst vs Ko Ping Chung* (9-Ball, R15, Atlantic City, score 6–4, YouTube `IP-wATw-cus`)
  - `DYVhGahnJ9ap1hb4xjDTkNSzSgW47FvERhwPiMoCTydj` — *Ronnie O'Sullivan vs Judd Trump* (Snooker, R10)
  - `6sWf8WnwSxFWzdea8hMSfpvymMwbQqku4Biz5aXoz3zM` — *FILLER vs VAN BOENING* (9-Ball, settled)

---

## 2. Why `pm-AMM` + Bet Vault v2 Beats Every Alternative for Live Cue Sports

### The Core Math (verified against `lib/pm-amm-helpers.ts`)

1. **Gaussian Binary-Outcome Invariant** (`lib/pm-amm-helpers.ts#L34-L45`, `#L96-L135`):
   $$(y - x)\cdot \Phi\!\left(\frac{y - x}{L}\right) + L\cdot \phi\!\left(\frac{y - x}{L}\right) - y = 0$$
   - Live YES **Outcome Share** price: $P = \Phi\!\left(\frac{y - x}{L_{\text{eff}}}\right)$ (`lib/pm-amm-helpers.ts#L44`).
2. **Dynamic Time-Decaying Liquidity** (`lib/pm-amm-helpers.ts#L38-L42`):
   $$L_{\text{eff}}(t) = L_0 \cdot \sqrt{\max(T - t, 1)}$$
   Reserves $x, y$ scale by $L_{\text{eff}} / L_{\text{last}}$ as the **Match** approaches expiry $T$. This keeps expected **Loss-Versus-Rebalancing (LVR)** flat across the entire **Match** instead of letting arbitrageurs drain liquidity providers right before the deciding frame.
3. **Fee Structure** (`lib/pm-amm-helpers.ts#L5, #L151-L157` & `lib/live-trading.ts#L7, #L93-L128, #L177`):
   - **Buy / Cash Out (USDC leg)**: `2%` (`200 bps`).
   - **Flip (`yesToNo` / `noToYes`)**: **`0%` fee** — spectators can switch players directly on a momentum swing without paying double USDC fees.
   - **Redeem Pair**: **`0%` fee**, `1:1` collateral redemption for paired YES+NO **Outcome Shares** prior to settlement.

### Comparison Table (for the Technical Deep-Dive & Pitch)

| Mechanism | Why it fails for live cue-sports watch-parties | Why RailBird + `pm-AMM` wins |
| --- | --- | --- |
| **Order Book (CLOB)** | Thin watch-party crowds (20–500 viewers) have no institutional market makers; spreads blow out and resting bids get picked off after every break-and-run. | Continuous two-sided liquidity from frame 1 to hill-hill via the Gaussian invariant—zero market-maker bots required. |
| **Constant-Product AMM (`x·y=k`)** | Designed for unbounded prices ($[0,\infty)$); LPs suffer catastrophic LVR as binary outcome tokens snap to `$0` or `$1` near expiry. | Purpose-built for $[0, 1]$ binary **Outcome Shares** with $\sqrt{T - t}$ dynamic liquidity decay that bounds LVR. |
| **Static LMSR** | Requires a subsidized market maker to absorb worst-case loss and does not decay liquidity toward match expiry. | Predict's Bet Vault v2 converts pre-match **Opening Stakes** directly into initial `pm-AMM` liquidity (requires two-sided 1%–99% odds & minimum pot, `lib/rail-lifecycle.ts#L94-L100`)—no external LP subsidizer needed. |
| **Parimutuel Pools** | Locks spectators in until final settlement—zero live odds discovery, zero cashing out after a 3-rack run, zero flipping sides. | Combines pre-match **Opening Stakes** with live **Outcome Share** trading, **0%-fee Flip**, and **0%-fee Redeem Pair**. |

---

## 3. Architecture Proof Points & Exact Code References (for Technical Video)

1. **Solana Sole Source of Truth + Authless Supabase Enrichment** (`docs/adr/0002-solana-source-of-truth-supabase-enrichment.md`):
   - All escrow, **Opening Stakes**, live reserves/odds, **Outcome Share** balances, settlement, and **Void & Refund** live on Solana.
   - Zero user accounts / login walls: **Resolver** scoreboard & stream updates are authorized by deterministic Ed25519 Solana wallet signatures (`lib/metadata-signing.ts#L20-L34`), and `odds_snapshots` are verified server-side against on-chain transactions (`lib/rail-snapshot-write.ts`). Every view degrades gracefully to Solana-only data if Supabase is unavailable.
2. **Deterministic Score-Implied Fair Odds** (`lib/fair-odds.ts#L93-L197`):
   - Exact $O(b)$ dynamic programming (`dp[i][j] = 0.5 * dp[i-1][j] + 0.5 * dp[i][j-1]`, `#L138-L155`) computes the theoretical Race-to-N win probability from live frame scores, then `computeFairOddsEdge` (`#L176-L197`) surfaces mispricing (> `±1.0` percentage point) against the live `pm-AMM` pool price.
3. **Permissionless Trust & Safety**:
   - **Void & Refund** (`lib/rail-lifecycle.ts#L108, #L206-L212`): Any wallet can trigger permissionless cancellation & pro-rata refund of **Opening Stakes** once `now >= marketEndTs + voidGraceSecs` if the **Resolver** fails to declare a winner.
   - **Browser RPC Proxy + HTTP Confirmation** (`lib/solana-config.ts#L82-L125`): All browser RPC calls route through `/api/rpc/[network]` with custom `getSignatureStatuses` HTTP polling so Anchor/`@pm-amm/sdk` confirmations never hang on dead WebSocket upgrades.
4. **Zero-Friction Practice Mode vs. Guardrailed Live Mode**:
   - **Practice Mode (Devnet)**: Local burner wallet + `/api/faucet` mUSDC + server-sponsored `0.08 SOL` Devnet rent top-up (`lib/practice-topup.ts#L151-L168`, 60s TOCTOU-safe rate limit) so any judge or spectator trades on-chain in < 10 seconds.
   - **Live Mode (Mainnet)**: Wallet Standard + unaudited-software disclosure + `$10` per-action USDC cap (`lib/rail-lifecycle.ts#L4, #L15-L17, #L312-L317` & `lib/live-trading.ts#L138-L144`).
