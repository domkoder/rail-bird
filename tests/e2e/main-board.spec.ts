import { test, expect, type Page } from "@playwright/test";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { BN } from "@anchor-lang/core";
import { PmAmmClient } from "@pm-amm/sdk";
import {
  DEVNET_USDC_MINT_STR,
  PROGRAM_ID_STR,
} from "../../lib/network-constants";

const PROGRAM_ID = new PublicKey(PROGRAM_ID_STR);
const USDC_MINT = new PublicKey(DEVNET_USDC_MINT_STR);

function nameBytes(raw: string): number[] {
  const buf = new Uint8Array(64);
  buf.set(new TextEncoder().encode(raw).slice(0, 64));
  return Array.from(buf);
}

function toI80F48(n: number): BN {
  return new BN((BigInt(Math.round(n)) << BigInt(48)).toString());
}

async function buildMockRpcFixtures() {
  const client = PmAmmClient.readOnly(
    new Connection("https://api.devnet.solana.com"),
    PROGRAM_ID,
    USDC_MINT,
  );
  const now = Math.floor(Date.now() / 1000);
  const verifiedResolver = Keypair.generate().publicKey;
  const communityResolver = Keypair.generate().publicKey;
  const snookerVaultPda = Keypair.generate().publicKey;
  const snookerMarketPda = Keypair.generate().publicKey;
  const nineBallVaultPda = Keypair.generate().publicKey;
  const nonRailBirdVaultPda = Keypair.generate().publicKey;

  // 1. Launched Snooker Rail: Opening Stakes 50/50 ($100 pot), live pm-AMM pool shifted to 84% / 16%
  const snookerVaultData = await client.program.coder.accounts.encode("betVault", {
    authority: verifiedResolver,
    resolver: verifiedResolver,
    vaultId: new BN(101),
    collateralMint: USDC_MINT,
    name: nameBytes("RB|Snooker|R10|Ronnie O'Sullivan vs Judd Trump"),
    commitEndTs: new BN(now - 600),
    marketEndTs: new BN(now + 3600),
    yesTotal: new BN(50_000_000),
    noTotal: new BN(50_000_000),
    commitCount: 4,
    minTotal: new BN(20_000_000),
    lpBps: 5000,
    effectiveLpBps: 5000,
    allowlistLen: 0,
    allowlist: Array.from({ length: 8 }, () => PublicKey.default),
    launched: true,
    priceBps: 5000,
    market: snookerMarketPda,
    winningSide: 0,
    settled: false,
    payoutPool: new BN(0),
    claimedStake: new BN(0),
    paidOut: new BN(0),
    refunding: false,
    voidGraceSecs: new BN(86400),
    voided: false,
    bump: 255,
    reserved: new Array(54).fill(0),
  });

  // Live pm-AMM pool reserves: (y - x) / lEff = (80M - 20M) / (1M * sqrt(3600)) = +1.0 => Phi(1.0) ≈ 84%
  const snookerMarketData = await client.program.coder.accounts.encode("market", {
    authority: verifiedResolver,
    marketId: new BN(101),
    collateralMint: USDC_MINT,
    yesMint: Keypair.generate().publicKey,
    noMint: Keypair.generate().publicKey,
    vault: Keypair.generate().publicKey,
    startTs: new BN(now - 600),
    endTs: new BN(now + 3600),
    lZero: toI80F48(1_000_000),
    reserveYes: toI80F48(20_000_000),
    reserveNo: toI80F48(80_000_000),
    lastAccrualTs: new BN(now),
    cumYesPerShare: new BN(0),
    cumNoPerShare: new BN(0),
    totalYesDistributed: new BN(0),
    totalNoDistributed: new BN(0),
    totalLpShares: new BN(0),
    resolved: false,
    winningSide: 0,
    bump: 254,
    name: nameBytes("RB|Snooker|R10|Ronnie O'Sullivan vs Judd Trump"),
    initialPriceBps: 5000,
    group: PublicKey.default,
    unclaimedExcessYes: new BN(0),
    unclaimedExcessNo: new BN(0),
  });

  // 2. Pre-match 9-Ball Rail: Opening Stakes Open (75% / 25%, $40 pot), unverified community resolver
  const nineBallVaultData = await client.program.coder.accounts.encode("betVault", {
    authority: communityResolver,
    resolver: communityResolver,
    vaultId: new BN(102),
    collateralMint: USDC_MINT,
    name: nameBytes("RB|9-Ball|R7|Fedor Gorst vs Joshua Filler"),
    commitEndTs: new BN(now + 1800),
    marketEndTs: new BN(now + 7200),
    yesTotal: new BN(30_000_000),
    noTotal: new BN(10_000_000),
    commitCount: 2,
    minTotal: new BN(10_000_000),
    lpBps: 5000,
    effectiveLpBps: 0,
    allowlistLen: 0,
    allowlist: Array.from({ length: 8 }, () => PublicKey.default),
    launched: false,
    priceBps: 0,
    market: PublicKey.default,
    winningSide: 0,
    settled: false,
    payoutPool: new BN(0),
    claimedStake: new BN(0),
    paidOut: new BN(0),
    refunding: false,
    voidGraceSecs: new BN(86400),
    voided: false,
    bump: 253,
    reserved: new Array(54).fill(0),
  });

  // 3. Non-RailBird Bet Vault (must NOT appear on Main Board)
  const nonRailBirdVaultData = await client.program.coder.accounts.encode("betVault", {
    authority: verifiedResolver,
    resolver: verifiedResolver,
    vaultId: new BN(103),
    collateralMint: USDC_MINT,
    name: nameBytes("Will BTC hit 200k?"),
    commitEndTs: new BN(now + 1800),
    marketEndTs: new BN(now + 7200),
    yesTotal: new BN(10_000_000),
    noTotal: new BN(10_000_000),
    commitCount: 1,
    minTotal: new BN(10_000_000),
    lpBps: 5000,
    effectiveLpBps: 0,
    allowlistLen: 0,
    allowlist: Array.from({ length: 8 }, () => PublicKey.default),
    launched: false,
    priceBps: 0,
    market: PublicKey.default,
    winningSide: 0,
    settled: false,
    payoutPool: new BN(0),
    claimedStake: new BN(0),
    paidOut: new BN(0),
    refunding: false,
    voidGraceSecs: new BN(86400),
    voided: false,
    bump: 252,
    reserved: new Array(54).fill(0),
  });

  return {
    verifiedResolver: verifiedResolver.toBase58(),
    communityResolver: communityResolver.toBase58(),
    snookerVaultPda: snookerVaultPda.toBase58(),
    snookerMarketPda: snookerMarketPda.toBase58(),
    nineBallVaultPda: nineBallVaultPda.toBase58(),
    nonRailBirdVaultPda: nonRailBirdVaultPda.toBase58(),
    snookerVaultB64: Buffer.from(snookerVaultData).toString("base64"),
    snookerMarketB64: Buffer.from(snookerMarketData).toString("base64"),
    nineBallVaultB64: Buffer.from(nineBallVaultData).toString("base64"),
    nonRailBirdVaultB64: Buffer.from(nonRailBirdVaultData).toString("base64"),
  };
}

type MockFixtures = Awaited<ReturnType<typeof buildMockRpcFixtures>>;

async function stubSolanaAndFaucet(page: Page, fixtures: MockFixtures) {
  let faucetCalls = 0;

  await page.route("**/api/faucet", async (route) => {
    faucetCalls += 1;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });

  await page.route("**/api/rpc/devnet", async (route) => {
    const req = route.request().postDataJSON() as {
      id: number;
      method: string;
      params?: unknown[];
    };

    const respond = (result: unknown) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ jsonrpc: "2.0", id: req.id, result }),
      });

    switch (req.method) {
      case "getBalance":
        return respond({
          context: { slot: 100 },
          value: faucetCalls > 0 ? 50_000_000 : 0, // 0.050 SOL after faucet
        });
      case "getTokenAccountBalance":
        return respond({
          context: { slot: 100 },
          value: {
            amount: faucetCalls > 0 ? "100000000" : "0",
            decimals: 6,
            uiAmount: faucetCalls > 0 ? 100 : 0,
            uiAmountString: faucetCalls > 0 ? "100" : "0",
          },
        });
      case "getProgramAccounts":
        return respond([
          {
            pubkey: fixtures.snookerVaultPda,
            account: {
              data: [fixtures.snookerVaultB64, "base64"],
              executable: false,
              lamports: 1_000_000,
              owner: PROGRAM_ID_STR,
              rentEpoch: 0,
            },
          },
          {
            pubkey: fixtures.nineBallVaultPda,
            account: {
              data: [fixtures.nineBallVaultB64, "base64"],
              executable: false,
              lamports: 1_000_000,
              owner: PROGRAM_ID_STR,
              rentEpoch: 0,
            },
          },
          {
            pubkey: fixtures.nonRailBirdVaultPda,
            account: {
              data: [fixtures.nonRailBirdVaultB64, "base64"],
              executable: false,
              lamports: 1_000_000,
              owner: PROGRAM_ID_STR,
              rentEpoch: 0,
            },
          },
        ]);
      case "getMultipleAccounts": {
        const pubkeys = (req.params?.[0] as string[]) ?? [];
        const accounts = pubkeys.map((pk) =>
          pk === fixtures.snookerMarketPda
            ? {
                data: [fixtures.snookerMarketB64, "base64"],
                executable: false,
                lamports: 1_000_000,
                owner: PROGRAM_ID_STR,
                rentEpoch: 0,
              }
            : null,
        );
        return respond({ context: { slot: 100 }, value: accounts });
      }
      default:
        return respond(null);
    }
  });

  return { getFaucetCalls: () => faucetCalls };
}

test("separates Verified Rails from Community Rails with Resolver badges, live scores, and trust warning", async ({
  page,
}) => {
  const fixtures = await buildMockRpcFixtures();
  const { getFaucetCalls } = await stubSolanaAndFaucet(page, fixtures);

  await page.route("**/api/rails/enrichment*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        network: "devnet",
        degraded: false,
        verifiedResolvers: {
          [fixtures.verifiedResolver]: {
            pubkey: fixtures.verifiedResolver,
            network: "devnet",
            displayName: "RailBird Watch-Party Desk",
            role: "Official Watch-Party",
            xHandle: "@railbird_live",
            avatarUrl: null,
            isActive: true,
          },
        },
        railMetadata: {
          [fixtures.snookerVaultPda]: {
            betVaultPda: fixtures.snookerVaultPda,
            network: "devnet",
            streamUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            venue: "York Barbican",
            scoreA: 6,
            scoreB: 4,
            raceTarget: 10,
            frameNote: "Mid-session interval",
            updatedAt: "2026-12-06T15:00:00.000Z",
            updatedBy: fixtures.verifiedResolver,
          },
        },
        oddsSnapshots: {},
      }),
    });
  });

  await page.goto("/");

  // 1. Defaults to Practice Mode with auto-funded burner wallet balances in top bar
  await expect(page.getByRole("heading", { name: "Cue-Sports Main Board" })).toBeVisible();
  await expect(
    page.getByRole("navigation").getByText("$100.00 mUSDC", { exact: true }),
  ).toBeVisible();
  expect(getFaucetCalls()).toBeGreaterThanOrEqual(1);

  const snookerTitle = page.getByText("Ronnie O'Sullivan vs Judd Trump", { exact: true });
  const nineBallTitle = page.getByText("Fedor Gorst vs Joshua Filler", { exact: true });

  // 2. Default Verified Rails tab shows Verified Rail with human display name, role badge, handle, live score, and live pool odds
  await expect(snookerTitle).toBeVisible();
  await expect(page.getByText("RailBird Watch-Party Desk", { exact: true })).toBeVisible();
  await expect(page.getByText("Official Watch-Party", { exact: true })).toBeVisible();
  await expect(page.getByText("@railbird_live", { exact: true })).toBeVisible();
  await expect(page.getByText("Score 6–4 (Race to 10)", { exact: true })).toBeVisible();
  await expect(page.getByText("Ronnie O'Sullivan 84%", { exact: true })).toBeVisible();
  await expect(page.getByText("Judd Trump 16%", { exact: true })).toBeVisible();
  await expect(page.getByText("Live Odds", { exact: true })).toBeVisible();

  // Community Rail and non-RailBird vault are NOT shown on Verified Rails tab
  await expect(nineBallTitle).toHaveCount(0);
  await expect(page.getByText("Will BTC hit 200k?")).toHaveCount(0);
  await expect(
    page.getByText("Community Rails — Verify Resolver Before Staking"),
  ).toHaveCount(0);

  // 3. Switching to Community Rails tab displays trust warning and unverified Community Rail
  await page.getByRole("tab", { name: /Community Rails/ }).click();
  await expect(
    page.getByText("Community Rails — Verify Resolver Before Staking", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(/verify who controls the Resolver key/i),
  ).toBeVisible();
  await expect(nineBallTitle).toBeVisible();
  await expect(page.getByText(/Unverified Resolver ·/)).toBeVisible();
  await expect(page.getByText("Fedor Gorst 75%", { exact: true })).toBeVisible();
  await expect(page.getByText("Joshua Filler 25%", { exact: true })).toBeVisible();
  await expect(snookerTitle).toHaveCount(0);

  // 4. Filters work on the active tab
  await page.getByRole("combobox", { name: "Discipline" }).click();
  await page.getByRole("option", { name: "Snooker" }).click();
  await expect(nineBallTitle).toHaveCount(0);
  await page.getByRole("button", { name: "Clear Filters" }).first().click();
  await expect(nineBallTitle).toBeVisible();

  // 5. Switch back to Verified Rails tab and verify burner dialog controls
  await page.getByRole("tab", { name: /Verified Rails/ }).click();
  await expect(snookerTitle).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "$100.00 mUSDC" }).click();
  await expect(page.getByRole("heading", { name: "Practice Mode Burner Wallet" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reveal Secret Key" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset Burner" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Import Key" })).toBeVisible();
});

test("renders cleanly from Solana alone when Supabase enrichment is unavailable", async ({
  page,
}) => {
  const fixtures = await buildMockRpcFixtures();
  await stubSolanaAndFaucet(page, fixtures);

  // Simulate Supabase enrichment endpoint failure / degraded mode
  await page.route("**/api/rails/enrichment*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        network: "devnet",
        degraded: true,
        verifiedResolvers: {},
        railMetadata: {},
        oddsSnapshots: {},
      }),
    });
  });

  await page.goto("/");

  // Default Verified Rails tab degrades cleanly and points user to live on-chain Community Rails
  await expect(
    page.getByRole("heading", { name: "No Verified Rails found in Practice Mode" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "View Community Rails (2)" }).click();

  // Both Solana Rails render cleanly without metadata or score badges, with trust warning visible
  await expect(
    page.getByText("Community Rails — Verify Resolver Before Staking", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Ronnie O'Sullivan vs Judd Trump", { exact: true })).toBeVisible();
  await expect(page.getByText("Ronnie O'Sullivan 84%", { exact: true })).toBeVisible();
  await expect(page.getByText("Fedor Gorst vs Joshua Filler", { exact: true })).toBeVisible();
  await expect(page.getByText("Fedor Gorst 75%", { exact: true })).toBeVisible();
  await expect(page.getByText(/^Score /)).toHaveCount(0);
  await expect(page.getByText("Will BTC hit 200k?")).toHaveCount(0);
});

test("prerenders / without Next.js unstable current-time client errors", async ({ page }) => {
  const fixtures = await buildMockRpcFixtures();
  await stubSolanaAndFaucet(page, fixtures);
  await page.route("**/api/rails/enrichment*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        network: "devnet",
        degraded: false,
        verifiedResolvers: {
          [fixtures.verifiedResolver]: {
            pubkey: fixtures.verifiedResolver,
            network: "devnet",
            displayName: "RailBird Watch-Party Desk",
            role: "Official Watch-Party",
            xHandle: "@railbird_live",
            avatarUrl: null,
            isActive: true,
          },
        },
        railMetadata: {},
        oddsSnapshots: {},
      }),
    });
  });

  const unstableTimeErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (
      text.includes("blocking-prerender-current-time-client") ||
      text.includes("Next.js encountered the unstable value")
    ) {
      unstableTimeErrors.push(text);
    }
  });
  page.on("pageerror", (err) => {
    if (
      err.message.includes("blocking-prerender-current-time-client") ||
      err.message.includes("Next.js encountered the unstable value")
    ) {
      unstableTimeErrors.push(err.message);
    }
  });

  await page.goto("/", { waitUntil: "load" });
  await expect(page.getByRole("heading", { name: "Cue-Sports Main Board" })).toBeVisible();
  await page.waitForTimeout(1000);
  expect(unstableTimeErrors).toEqual([]);
});
