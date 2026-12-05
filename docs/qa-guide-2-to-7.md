# RailBird Human QA Guide (`#2`–`#7`)

Step-by-step manual QA checklist for `/`, `/create`, and `/rail/[pda]` covering everything shipped in **#2 through #7** against real Solana Devnet + Supabase.

## Setup

```bash
yarn dev
```

Open `http://localhost:3000` with DevTools Console + Network tab open to watch for any 4xx/5xx errors or hydration warnings.

---

## 1. Main Board & Shell — `/` (`#2`, `#3`)

- [* ] **No dark flash on load:** Hard-refresh `/` and confirm the light Astryx theme renders cleanly from first paint.
- [* ] **Practice Mode auto-onboarding:** Confirm top nav defaults to **Practice Mode**, creates a burner wallet automatically, and displays non-zero `SOL` and `mUSDC` balances.
- [* ] **Burner controls:** Click **Burner** → verify **Export Key**, **Import Key**, and **Reset Burner** work. Click **Top Up** and confirm balances refresh.
- [* ] **Mode toggle:** Switch `Practice Mode` ↔ `Live Mode` and verify the UI updates cleanly, then switch back to `Practice Mode`.
- [* ] **Verified vs Community separation:** Check that Verified Rails (if any on Devnet) show the **Verified Resolver** badge and live frame score when present, while permissionless Rails appear under **Community Rails** with an unverified trust badge.
- [ ] **No raw RPC errors:** Check Network tab — all Solana calls should go through `/api/rpc/devnet`, not directly to `api.devnet.solana.com`.

---

## 2. Create a Rail — `/create` (`#4`)

- [* ] **Presets:** Click through **Quick Hall Match**, **Stream / League Set**, and **Pro Watch-Party Final** — confirm discipline, race, min pot, LP %, and timers update for each.
- [* ] **64-byte Match title guard:** Enter very long player names and confirm the live byte counter flags overflow and blocks submission until shortened.
- [* ] **Stream URL validation:** Try a non-YouTube/Twitch URL (e.g. `https://example.com/live`) and confirm it's rejected. Then enter a real YouTube link (e.g. `https://www.youtube.com/watch?v=dQw4w9WgXcQ`) and a Venue (e.g. `York Barbican`).
- [* ] **Fast QA tip (Advanced toggle):** Open **Advanced**, set:
  - **Min Pot:** `10`
  - **Opening Stakes window:** `1` min
  - **Match duration:** `10` min _(on-chain pm-AMM requires at least 5 full minutes remaining when you click Launch)_
  - Leave Resolver blank (defaults to your burner so you can test Resolver controls).
- [* ] **Create & auto SOL top-up:** Click **Create Rail on Devnet**. Confirm:
  1. Auto Practice SOL top-up runs if your burner is below rent threshold.
  2. On-chain Rail creation succeeds and signed metadata saves to Supabase.
  3. Browser redirects to `/rail/[pda]`.

---

## 3. Rail Page: Pre-Match & Launch — `/rail/[pda]` (`#5`, `#7`)

- [ ] **Header & Share QR:** Verify Match title, discipline/race/phase tokens, Resolver label, Venue, and **Share & QR** popover (QR code renders, **Copy Rail Link**, **Copy OBS Overlay URL**, **View on Solscan**).
- [* ] **Stream Embed alongside trading:** Confirm the **Live Broadcast** YouTube iframe renders cleanly in the left watch-party column alongside the right-hand trading column.
- [* ] **Empty Odds History Chart:** Confirm **Odds History** shows `"No verified odds snapshots recorded yet."` gracefully before launch.
- [* ] **Phase 1 — Place Opening Stakes (both sides):**
  - Place `$10` Opening Stake on **Player A** → confirm **Your Locked Opening Stake** updates and states it stays locked in escrow until settlement.
  - Place `$10` Opening Stake on **Player B** → confirm Total Pot is `$20` (meets Min Pot `$10`) and both sides have stakes.
- [* ] **Phase 2 — Launch Live Trading:**
  - Wait for the 1-min Opening Stakes countdown to reach `Ended`.
  - Click **Launch Live Trading** → confirm tx succeeds, phase transitions to **Live Trading**, and **Odds History** updates to **Launch Only** (`1` snapshot with dashed reference line).
  - _(Optional refund check: create a second Rail with only 1 side staked, wait 1 min, and verify **Refund Opening Stake** works.)_

---

## 4. Rail Page: Live Trading — `/rail/[pda]` (`#6`)

- [* ] **Balance separation:** Confirm **Your Locked Opening Stake** (escrow) and **Tradeable Outcome Shares** (live tradeable + est. cash-out) are displayed as separate cards.
- [* ] **Buy:** Buy `$5` of **Player A** Outcome Shares → confirm live quote, fee/min-out preview, tx success with Solscan link, updated share balance, and a new snapshot plotted on **Odds History**.
- [ ] **0%-Fee Flip:** Switch to **Flip (0%)**, flip `2` Player A shares → Player B shares → confirm `0%` fee, tx success, both share balances update, and a `0%-Fee Flip` snapshot appears on **Odds History**.
- [ ] **Redeem Pair:** Switch to **Redeem Pair**, redeem `1` paired share → confirm `1:1` collateral payout at `0%` fee and updated balances.
- [ ] **Sell (Cash Out):** Switch to **Cash Out**, sell remaining shares for `mUSDC` → confirm cash-out quote, tx success, and updated `mUSDC` balance.

---

## 5. Rail Page: Watch-Party Controls, Fair Odds & Chart — `/rail/[pda]` (`#7`)

- [* ] **Resolver Control Panel (one-click score):** Click **+1 Player A** twice and **+1 Player B** once. Confirm:
  - Each click signs and saves without errors.
  - **Live Frame Scoreboard** updates immediately (e.g. `2–1`).
  - **Score-Implied Fair Odds** and **Fair Edge** badge appear and compare mathematical Fair Odds vs **Live Rail Price**.
- [* ] **Stream URL & Frame Note update:** Enter a Frame Note (e.g. `Frame 4 · Break of 65`), change Stream URL to a Twitch channel (e.g. `https://www.twitch.tv/snookerlive`), and click **Save Stream & Scoreboard** → confirm the iframe switches to the Twitch embed.
- [* ] **Validation guard:** Try saving an unplayable root URL (`https://www.youtube.com/`) and confirm it's rejected with a clear error banner.
- [* ] **Interactive Odds History Chart:** Hover/click earlier snapshot points on the SVG chart and confirm the readout header (Player A %, Player B %, event type, pot size) updates for each point.
- [* ] **Non-Resolver spectator view:** Open the same `/rail/[pda]` URL in an **Incognito window** → confirm a fresh spectator sees the Stream Embed, Live Frame Scoreboard, Fair Odds, and Odds History Chart, and does **not** see the **Resolver Control Panel**.

---

## 6. Rail Page: Settlement & Claims — `/rail/[pda]` (`#5`)

- [* ] **Phase 4 — Resolve Winner:** Once the 5-min Match window ends, confirm **Resolve Match Winner** appears for your Resolver burner (and is hidden in the Incognito spectator window). Select a winner and click **Resolve Winner**.
- [* ] **Settle Pool:** Click **Settle Pool** → confirm pool settles and unlocks Opening Stake claims.
- [* ] **Claim Payouts:** Click **Claim Opening Stake Payout** (and **Claim Outcome Share Payout** if you still hold winning shares) → confirm balances increase and Solscan tx links work.
