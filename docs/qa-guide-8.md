# RailBird Human QA Guide — `#8` (Live Mode, Wallet Standard Picker & `$10` Stake Cap)

Manual QA checklist for **Live Mode** across `/`, `/create`, and `/rail/[pda]`. Sections 1–4 require **zero real money spent** (no on-chain transactions need to be approved); Section 5 is optional if you want to verify a real Mainnet signature.

## Setup

```bash
yarn dev
```

- Open `http://localhost:3000` in a browser with at least one Solana Wallet Standard extension installed (e.g., **Phantom**, **Solflare**, or **Backpack** — having two installed lets you test wallet switching too).
- Open DevTools **Console** (watch for hydration warnings or uncaught errors) and **Network** tab (filter by `api/`).

---

## 1. Mode Toggling & Session Isolation (`/`)

- [ ] **Default Practice Mode:** Hard-refresh `/` and confirm:
  - Top nav Mode switch defaults to **Practice**.
  - Burner balance (`$… mUSDC`) and short burner address appear.
  - **No** Live Mode disclosure banner is shown.
  - **No** wallet extension popup triggers automatically on load.
- [ ] **Switch to Live Mode:** Click **Live** in the top-nav Mode switch and confirm:
  - Practice Mode `$… mUSDC` token and burner button disappear immediately (no brief flash of Devnet balances).
  - Top nav shows a **Connect Wallet** button.
  - Warning banner appears: **`Live Mode — Unaudited Software ($10 USDC Cap)`** with unaudited-software warning, `$10 USDC` per-action cap, and a **Connect Wallet** button.
  - Network tab shows RPC requests switching from `/api/rpc/devnet` to `/api/rpc/mainnet` (and `/api/rails/enrichment?network=mainnet`).
- [ ] **No hydration warnings:** Check DevTools Console — zero React hydration mismatch errors.

---

## 2. Wallet Standard Picker Modal (`Connect`, `Switch`, `Disconnect`)

- [ ] **Auto-detection:** Click **Connect Wallet** (in the top nav or banner) and confirm:
  - An Astryx modal opens titled **Connect a Solana Wallet** with the `$10 USDC` cap reminder banner.
  - Your installed Wallet Standard extensions (e.g., Phantom, Solflare, Backpack) are auto-detected and listed under **Detected Solana Wallets**.
  - *(Optional no-wallet check: open `/` in an Incognito window with no wallet extensions, switch to **Live**, click **Connect Wallet**, and confirm the **No Solana wallets detected** empty state appears with a **Switch to Practice Mode** button.)*
- [ ] **Connect:** Click an installed wallet and approve the connection prompt in the extension. Confirm:
  - Modal closes automatically.
  - Top nav updates to show your Mainnet USDC balance (`$… USDC`) and `<WalletName> · <shortAddress>`.
  - The **Connect Wallet** button in the disclosure banner disappears now that you're connected.
- [ ] **Inspect wallet state:** Click your connected wallet button in the top nav. Confirm the modal shows:
  - **Live Mode Wallet** header, wallet name, **Connected** badge, and **signMessage Ready** badge (or **No signMessage** if unsupported).
  - Full public address and Mainnet `SOL` + `USDC` balances.
- [ ] **Switch wallets** *(if 2+ extensions installed)*: Click a second wallet under **Switch Wallet**, approve it, and confirm the top nav address and balance update cleanly to the second wallet.
- [ ] **Disconnect:** Open the wallet modal and click **Disconnect Wallet**. Confirm:
  - Modal closes automatically.
  - Top nav returns to **Connect Wallet** with no stale Mainnet balance or address.

---

## 3. Clean Restoration Back to Practice Mode

- [ ] With a Live Mode wallet connected, click **Practice** in the top-nav Mode switch and confirm:
  - The Live Mode disclosure banner disappears immediately.
  - Your Devnet Practice Mode burner address and `$… mUSDC` balance restore cleanly (no Mainnet balance or address leaks into Practice Mode).
  - Network tab switches back to `/api/rpc/devnet`.
- [ ] Click your Practice burner button and verify your original Devnet burner address is unchanged.

---

## 4. `$10 USDC` Stake Cap Rejection (Zero Real Money Spent)

Test both **Opening Stakes** and **Live Trades** while connected in **Live Mode**:

- [ ] **Opening Stakes cap rejection:**
  1. Switch to **Live**, connect your wallet, and open any Mainnet Rail in **Opening Stakes Open** phase (or create one if testing on Mainnet).
  2. Confirm the **Live Mode — Unaudited Software ($10 USDC Cap)** banner is visible at the top of the Rail page.
  3. Confirm quick-stake buttons show `$2`, `$5`, `$10` (never `$25`).
  4. Type `15` into **Opening Stake Amount (USDC)**:
     - Confirm inline error appears immediately: `Live Mode caps each Opening Stake at $10 USDC.`
  5. Click **Lock Opening Stake**:
     - Confirm an **Action failed** error banner appears with the `$10 USDC` cap message.
     - **Critical:** Confirm your wallet extension popup **does NOT open**.
- [ ] **Live Trade Buy cap rejection:**
  1. Open a Mainnet Rail in **Live Trading Active** phase while connected in **Live Mode**.
  2. In **Buy** mode, confirm quick-amount buttons show `$2`, `$5`, `$10`.
  3. Type `15` into **Buy Amount (USDC)**:
     - Confirm error text appears immediately: `Live Mode caps each Buy at $10 USDC.`
     - Confirm the **Buy … Outcome Shares** button is **disabled** so no wallet signature prompt can ever be triggered.
- [ ] **Custom cap override check *(optional)*:**
  - Restart with `NEXT_PUBLIC_LIVE_MODE_MAX_STAKE_USDC=5 yarn dev`, switch to **Live**, and confirm the banner shows `($5 USDC Cap)`, quick-pick presets clamp to `$2` and `$5` (no `$10`), and entering `6` is rejected before any wallet prompt.

---

## 5. Live Mode `signMessage` & `/create` Wiring

- [ ] **Create Rail page (`/create`) in Live Mode:**
  1. Go to `/create` and toggle to **Live**.
  2. Confirm the **Live Mode — Unaudited Software ($10 USDC Cap)** banner is shown (no legacy "coming in #8" copy).
  3. When disconnected, confirm the primary CTA shows **Connect Wallet** and opens the Wallet Standard picker.
  4. When connected, confirm the CTA updates to **Create Rail on Mainnet** and is enabled (do not approve the wallet prompt unless you intend to pay real Mainnet rent).
- [ ] **Verified Resolver `signMessage` *(if your connected Mainnet wallet is the Resolver of a Mainnet Rail)*:**
  1. Open that Rail in **Live Mode** with your Resolver wallet connected.
  2. Click **+1 Player A** in the **Resolver Control Panel**.
  3. Confirm your Wallet Standard extension prompts for a **message signature** (`signMessage`, zero SOL gas fee).
  4. Approve the signature and confirm the **Live Frame Scoreboard** updates and `POST /api/rails/[pda]/metadata` returns `200`.
