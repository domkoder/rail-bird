# RailBird Human QA Guide — `#8`, `#9`, and `#10`

Manual QA checklist covering:

- **`#8`** — Live Mode (Mainnet), Wallet Standard Picker & `$10 USDC` Stake Cap
- **`#9`** — Chromeless OBS Stream Overlay (`/overlay/[pda]`)
- **`#10`** — Standalone Analytics Dashboard (`/analytics`), `GET /api/analytics` & Main Board Stats Bar

All checks below can be completed with **zero real money spent** (no Mainnet transactions need to be approved).

---

## Setup

```bash
yarn dev
```

- Open `http://localhost:3000` in a browser with at least one Solana Wallet Standard extension installed (e.g., **Phantom**, **Solflare**, or **Backpack**).
- Keep DevTools **Console** (check for zero hydration/runtime errors — verify hydration in an extension-free/incognito profile because browser extensions like Bitdefender/Grammarly inject attributes such as `bis_skin_checked` or `data-gr-ext-installed` before React hydrates) and **Network** tab (`api/` filter) open.

### Automated Pre-Check (Optional)

```bash
yarn test tests/unit/live-mode.test.ts tests/unit/obs-overlay.test.ts tests/unit/analytics.test.ts
yarn test:e2e tests/e2e/live-mode.spec.ts tests/e2e/obs-overlay.spec.ts tests/e2e/analytics.spec.ts
```

---

## Part 1: `#8` — Live Mode (Mainnet), Wallet Standard Picker & `$10` Stake Cap

### 1.1 Mode Toggling & Session Isolation (`/`)

- [* ] **Default Practice Mode:** Hard-refresh `/` and confirm:
  - Top-nav Mode switch defaults to **Practice**.
  - Burner balance (`$… mUSDC`) and short burner address appear.
  - **No** Live Mode disclosure banner is shown and **no** wallet popup triggers on load.
- [* ] **Switch to Live Mode:** Click **Live** in the top-nav Mode switch and confirm:
  - Practice Mode `$… mUSDC` token and burner button disappear immediately.
  - Top nav shows **Connect Wallet**.
  - Disclosure banner appears: **`Live Mode — Unaudited Software ($10 USDC Cap)`** with a **Connect Wallet** CTA.
  - Network tab switches RPC calls to `/api/rpc/mainnet` and enrichment to `/api/rails/enrichment?network=mainnet`.
- [ ] **Zero hydration warnings** in DevTools Console _(verify in an extension-free/incognito window if extensions inject `bis_skin_checked` / `data-gr-ext-installed` attributes)_.

### 1.2 Wallet Standard Picker (`Connect`, `Switch`, `Disconnect`)

- [* ] **Auto-detection:** Click **Connect Wallet** → modal titled **Connect a Solana Wallet** lists your installed Wallet Standard extensions under **Detected Solana Wallets** with a `$10 USDC` cap reminder.
  - _(Optional Incognito check with no extensions: shows **No Solana wallets detected** empty state with **Switch to Practice Mode** button.)_
- [ ] **Connect:** Select a wallet and approve → modal closes, top nav shows `$… USDC` and `<WalletName> · <shortAddress>`, and the banner's **Connect Wallet** button disappears.
- [ ] **Inspect:** Click the connected wallet button → modal shows **Live Mode Wallet**, **Connected**, **signMessage Ready** (or **No signMessage**), full public address, and Mainnet `SOL` + `USDC` balances.
- [ ] **Switch wallets** _(if 2+ extensions installed)_: Click a second wallet under **Switch Wallet** → top nav address and balance update cleanly.
- [* ] **Disconnect:** Click **Disconnect Wallet** → modal closes and top nav returns to **Connect Wallet**.

### 1.3 Clean Restoration Back to Practice Mode

- [* ] While connected in **Live**, click **Practice** in the top-nav Mode switch:
  - Live Mode disclosure banner disappears immediately.
  - Original Devnet burner address and `$… mUSDC` balance restore with no Mainnet balance/address leakage.
  - Network tab returns to `/api/rpc/devnet`.

### 1.4 `$10 USDC` Stake Cap Rejection (Zero Real Money Spent)

- [ ] **Opening Stakes cap:** Open a Mainnet Rail in **Opening Stakes Open** while connected in **Live Mode**:
  - Quick-stake buttons show `$2`, `$5`, `$10` (never `$25`).
  - Enter `15` → inline error appears (`Live Mode caps each Opening Stake at $10 USDC.`).
  - Click **Lock Opening Stake** → error banner appears and **wallet popup does NOT open**.
- [ ] **Live Trade Buy cap:** Open a Mainnet Rail in **Live Trading Active** while connected in **Live Mode**:
  - Buy quick-amount buttons show `$2`, `$5`, `$10`.
  - Enter `15` → inline cap error appears and **Buy … Outcome Shares** is **disabled**.
- [ ] **Custom cap override _(optional)_:** Restart with `NEXT_PUBLIC_LIVE_MODE_MAX_STAKE_USDC=5 yarn dev`, switch to **Live**, confirm banner says `($5 USDC Cap)`, quick-pick buttons clamp to `$2` and `$5`, and entering `6` is rejected.

### 1.5 `/create` & Resolver `signMessage` in Live Mode

- [ ] Visit `/create` and toggle to **Live**:
  - Disclosure banner is visible.
  - Disconnected CTA says **Connect Wallet**; connected CTA says **Create Rail on Mainnet**.
- [ ] _(Optional if you own a Mainnet Rail's Resolver key)_: Click **+1 Player A** in **Resolver Control Panel** → wallet prompts for `signMessage` (0 gas) and `POST /api/rails/[pda]/metadata` returns `200`.

---

## Part 2: `#9` — Chromeless OBS Stream Overlay (`/overlay/[pda]`)

### 2.1 Getting the Overlay URL from a Rail

- [* ] Open any Rail on `/` (e.g., in Practice Mode on Devnet) and click **Share & QR** in the Rail header.
- [* ] Confirm the popover displays:
  - Rail URL + Copy button
  - **OBS Overlay URL** (`/overlay/<pda>?network=devnet` or `?network=mainnet`) + Copy button
  - QR code pointing to the Rail URL.
- [* ] Click **Copy** on the OBS Overlay URL and open it in a new browser tab.

### 2.2 Chromeless Transparent Rendering

- [* ] Confirm the `/overlay/[pda]` page renders **without** the global `AppShellNav` top bar, wallet controls, footer, or navigation links.
- [* ] Inspect `<html>` and `<body>` in DevTools Elements → confirm background is **transparent** (`rgba(0, 0, 0, 0)`) so it composites cleanly over a video stream in OBS.
- [* ] Confirm the compact lower-third HUD card displays:
  - Match title, discipline, race label, and Rail lifecycle status badge
  - Both players with live implied odds percentages (`yesPct%` / `noPct%`) and odds source (`Live Odds` or `Opening Odds`)
  - Total escrowed pot (`$… mUSDC` or `$… USDC`)
  - Live frame score (if set by the Resolver) and Verified Resolver badge (if verified)
  - Scannable QR code pointing to `/rail/[pda]`.

### 2.3 Live Auto-Polling & Query Parameters

- [ ] Keep `/overlay/[pda]?network=devnet&pollMs=3000` open while inspecting DevTools Network tab:
  - Confirm RPC + `/api/rails/[pda]/enrichment` poll automatically every ~3 seconds (default is 10s when `pollMs` is omitted; clamped between `1000` and `60000`).
- [ ] In another tab on `/rail/[pda]`, update the live frame score (e.g., **+1 Player A**) or execute a **Live Trade** in Practice Mode:
  - Confirm the `/overlay/[pda]` tab reflects the updated score / odds / pot automatically without a manual page reload.
- [ ] **OBS Browser Source check _(optional)_:** Add the URL as a **Browser Source** in OBS Studio (`1920x1080` or `1280x720`, transparent background) and verify the HUD sits cleanly over a video source with legible contrast.

### 2.4 Error & Fallback Handling

- [* ] Visit `/overlay/not-a-valid-pda` → confirm a clean error card renders (no crash or blank white screen).
- [ ] Confirm `?network=mainnet` queries `/api/rpc/mainnet` and displays `USDC` instead of `mUSDC`.

---

## Part 3: `#10` — Main Board Stats Bar, `GET /api/analytics` & `/analytics` Dashboard

### 3.1 Main Board Compact Live Stats Bar (`/`)

- [* ] Visit `/` in **Practice Mode** and confirm the top Stats bar displays:
  - Header label **Live Practice Mode Traction** and a clickable **View Analytics** link (`href="/analytics"`).
  - **Active Rails** (with `X Live Trading · Y total` subtext) matching the actual on-chain Rails loaded on the board.
  - **Total Collateral Escrowed** (in `mUSDC`) matching the sum of escrowed pots across all Rails on the board, plus Opening Stake backer count.
  - **Recorded Live Trades** (with recorded trade volume in `mUSDC` when > 0, or `No recorded trades yet` / `Solana-only fallback active`).
- [* ] Switch to **Live Mode** on `/` → confirm the Stats bar updates to **Live Live Mode Traction** with Mainnet `USDC` totals (zero stale Practice Mode numbers).
- [ ] Verify top-nav **Main Board** and **Analytics** links highlight the active page.

### 3.2 `GET /api/analytics` Endpoint Verification

Run in a terminal while `yarn dev` is running:

```bash
# 1. Practice Mode (Devnet)
curl -s "http://localhost:3000/api/analytics?network=devnet" | jq '{network, enrichmentDegraded, kpis, disciplines: (.byDiscipline | length), topActiveRails: (.topActiveRails | length), recentLiveTrades: (.recentLiveTrades | length), verifiedResolvers: (.verifiedResolvers | length)}'

# 2. Live Mode (Mainnet)
curl -s "http://localhost:3000/api/analytics?network=mainnet" | jq '{network, enrichmentDegraded, kpis}'

# 3. Invalid network returns 400
curl -i -s "http://localhost:3000/api/analytics?network=testnet"
```

- [* ] Confirm `network=devnet` and `network=mainnet` return `200` with `cache-control: no-store` and real non-fabricated metrics.
- [* ] Confirm `network=testnet` returns `400` with `Invalid network. Expected 'devnet' or 'mainnet'.`.

### 3.3 Standalone `/analytics` Dashboard

- [ ] Click **Analytics** in the top nav (or **View Analytics** on `/`) to open `/analytics`.
- [* ] Confirm the header displays **RailBird Analytics**, mode token (`Practice Mode · mUSDC` or `Live Mode · USDC`), **Practice Mode / Live Mode** segmented control, and **Refresh** button.
- [* ] Confirm all **4 Headline KPI cards** render real data:
  - **Total Rails** (Verified · Community split)
  - **Active Rails** (Live Trading · Opening Stakes split)
  - **Total Collateral Escrowed** (Opening Stakes · settled count)
  - **Recorded Live Trades** (recorded volume)
- [* ] Confirm all **4 data tables** render cleanly (or show an informative `EmptyState` if empty on that network):
  1. **Rails & Volume by Discipline** (Discipline, Rails, Active, Live Trading, Escrowed Collateral, Recorded Live Trades, Recorded Trade Volume)
  2. **Most Active Rails** (only active non-completed Rails; clicking a Match Rail link navigates to `/rail/[pda]`)
  3. **Recent Recorded Live Trades** (Recorded time, Match Rail link, Action badge `Buy Player A` / `Buy Player B` / `Flip to …`, Trade Size, Implied Odds, and external Solscan TX link with `?cluster=devnet` in Practice Mode)
  4. **Verified Resolver Track Record** (Verified Resolver name + handle/pubkey, Role badge, Rails, Active, Settled, Voided / Refunded, Escrowed Collateral, Live Trades)
- [* ] **Mode switching on `/analytics`:** Toggle between **Practice Mode** and **Live Mode** using the dashboard segmented control:
  - Confirm Network tab fetches `/api/analytics?network=mainnet` and `/api/analytics?network=devnet`.
  - Confirm currency symbols (`mUSDC` vs `USDC`), disclosure banner (visible only in Live Mode), and Solscan links update accurately.
- [* ] **Solana-only fallback check _(optional)_:** Temporarily block Supabase env vars (or simulate `/api/analytics` returning `enrichmentDegraded: true`) and confirm the **Showing Solana-only totals** info banner appears while on-chain Rail counts, escrowed collateral, discipline breakdown, and active Rails remain live.
