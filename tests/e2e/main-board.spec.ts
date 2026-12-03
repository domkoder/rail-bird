import { test, expect } from "@playwright/test";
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
  const resolver = Keypair.generate().publicKey;
  const snookerVaultPda = Keypair.generate().publicKey;
  const snookerMarketPda = Keypair.generate().publicKey;
  const nineBallVaultPda = Keypair.generate().publicKey;
  const nonRailBirdVaultPda = Keypair.generate().publicKey;

  // 1. Launched Snooker Rail: Opening Stakes 50/50 ($100 pot), but live pm-AMM pool shifted to 84% / 16%
  const snookerVaultData = await client.program.coder.accounts.encode("betVault", {
    authority: resolver,
    resolver,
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
    authority: resolver,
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

  // 2. Pre-match 9-Ball Rail: Opening Stakes Open (75% / 25%, $40 pot)
  const nineBallVaultData = await client.program.coder.accounts.encode("betVault", {
    authority: resolver,
    resolver,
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
    authority: resolver,
    resolver,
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

test("loads Main Board in Practice Mode with auto-funded burner, live pool odds, and filters", async ({
  page,
}) => {
  const fixtures = await buildMockRpcFixtures();
  let faucetCalls = 0;

  // Stub external Devnet faucet so tests are deterministic and offline-safe
  await page.route("**/api/faucet", async (route) => {
    faucetCalls += 1;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });

  // Stub Solana JSON-RPC proxy at the network boundary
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

  await page.goto("/");

  // 1. Defaults to Practice Mode with auto-funded burner wallet balances in top bar
  await expect(page.getByRole("heading", { name: "Cue-Sports Main Board" })).toBeVisible();
  await expect(
    page.getByRole("navigation").getByText("0.050 SOL · 100.00 mUSDC", { exact: true }),
  ).toBeVisible();
  expect(faucetCalls).toBeGreaterThanOrEqual(1);

  const snookerTitle = page.getByText("Ronnie O'Sullivan vs Judd Trump", { exact: true });
  const nineBallTitle = page.getByText("Fedor Gorst vs Joshua Filler", { exact: true });

  // 2. Renders RB| Rails with batch-fetched live pool odds (84%/16%, not stale 50%/50%) and hides non-RB vaults
  await expect(snookerTitle).toBeVisible();
  await expect(page.getByText("Ronnie O'Sullivan 84%", { exact: true })).toBeVisible();
  await expect(page.getByText("Judd Trump 16%", { exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: /Live Odds/ })).toBeVisible();

  await expect(nineBallTitle).toBeVisible();
  await expect(page.getByText("Fedor Gorst 75%", { exact: true })).toBeVisible();
  await expect(page.getByText("Joshua Filler 25%", { exact: true })).toBeVisible();
  await expect(page.getByText("Will BTC hit 200k?")).toHaveCount(0);

  // 3. Discipline filter works
  await page.getByRole("combobox", { name: "Discipline" }).click();
  await page.getByRole("option", { name: "Snooker" }).click();
  await expect(snookerTitle).toBeVisible();
  await expect(nineBallTitle).toHaveCount(0);
  await page.getByRole("button", { name: "Clear Filters" }).click();
  await expect(nineBallTitle).toBeVisible();

  // 4. Lifecycle status filter works
  await page.getByRole("radio", { name: "Opening Stakes" }).click();
  await expect(nineBallTitle).toBeVisible();
  await expect(snookerTitle).toHaveCount(0);

  await page.getByRole("radio", { name: "Live Trading" }).click();
  await expect(snookerTitle).toBeVisible();
  await expect(nineBallTitle).toHaveCount(0);

  await page.getByRole("button", { name: "Clear Filters" }).click();
  await expect(snookerTitle).toBeVisible();
  await expect(nineBallTitle).toBeVisible();

  // 5. Burner dialog exposes Top Up, Reset, Export, and Import controls
  await page.getByRole("button", { name: "Burner" }).click();
  await expect(page.getByRole("heading", { name: "Practice Mode Burner Wallet" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reveal Secret Key" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset Burner" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Import Key" })).toBeVisible();
});
