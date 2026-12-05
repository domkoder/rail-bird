import { test, expect } from "@playwright/test";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { BN } from "@anchor-lang/core";
import { PmAmmClient } from "@pm-amm/sdk";
import { DEVNET_USDC_MINT_STR, PROGRAM_ID_STR } from "../../lib/network-constants";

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

async function buildBoardFixtures() {
  const client = PmAmmClient.readOnly(
    new Connection("https://api.devnet.solana.com"),
    PROGRAM_ID,
    USDC_MINT,
  );
  const now = Math.floor(Date.now() / 1000);
  const verifiedResolver = Keypair.generate().publicKey;
  const snookerVaultPda = Keypair.generate().publicKey;
  const snookerMarketPda = Keypair.generate().publicKey;

  const snookerVaultData = await client.program.coder.accounts.encode("betVault", {
    authority: verifiedResolver,
    resolver: verifiedResolver,
    vaultId: new BN(501),
    collateralMint: USDC_MINT,
    name: nameBytes("RB|Snooker|R10|Ronnie O'Sullivan vs Judd Trump"),
    commitEndTs: new BN(now - 600),
    marketEndTs: new BN(now + 3600),
    yesTotal: new BN(60_000_000),
    noTotal: new BN(40_000_000),
    commitCount: 5,
    minTotal: new BN(20_000_000),
    lpBps: 5000,
    effectiveLpBps: 5000,
    allowlistLen: 0,
    allowlist: Array.from({ length: 8 }, () => PublicKey.default),
    launched: true,
    priceBps: 6000,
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

  const snookerMarketData = await client.program.coder.accounts.encode("market", {
    authority: verifiedResolver,
    marketId: new BN(501),
    collateralMint: USDC_MINT,
    yesMint: Keypair.generate().publicKey,
    noMint: Keypair.generate().publicKey,
    vault: Keypair.generate().publicKey,
    startTs: new BN(now - 600),
    endTs: new BN(now + 3600),
    lZero: toI80F48(1_000_000),
    reserveYes: toI80F48(30_000_000),
    reserveNo: toI80F48(70_000_000),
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
    initialPriceBps: 6000,
    group: PublicKey.default,
    unclaimedExcessYes: new BN(0),
    unclaimedExcessNo: new BN(0),
  });

  return {
    verifiedResolver: verifiedResolver.toBase58(),
    snookerVaultPda: snookerVaultPda.toBase58(),
    snookerMarketPda: snookerMarketPda.toBase58(),
    snookerVaultB64: Buffer.from(snookerVaultData).toString("base64"),
    snookerMarketB64: Buffer.from(snookerMarketData).toString("base64"),
  };
}

test("Main Board Stats bar renders real aggregated metrics and links to /analytics", async ({
  page,
}) => {
  const fixtures = await buildBoardFixtures();

  await page.route("**/api/faucet", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    }),
  );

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
        return respond({ context: { slot: 100 }, value: 50_000_000 });
      case "getTokenAccountBalance":
        return respond({
          context: { slot: 100 },
          value: { amount: "100000000", decimals: 6, uiAmount: 100, uiAmountString: "100" },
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

  await page.route("**/api/rails/enrichment*", (route) =>
    route.fulfill({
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
        oddsSnapshots: {
          [fixtures.snookerVaultPda]: [
            {
              id: 1,
              betVaultPda: fixtures.snookerVaultPda,
              network: "devnet",
              capturedAt: "2026-12-05T14:00:00.000Z",
              probA: 0.6,
              potUsdc: 100,
              eventType: "launch",
              tradeSide: null,
              tradeAmountUsdc: null,
              txSignature: "sig-launch-1",
            },
            {
              id: 2,
              betVaultPda: fixtures.snookerVaultPda,
              network: "devnet",
              capturedAt: "2026-12-05T14:10:00.000Z",
              probA: 0.66,
              potUsdc: 120,
              eventType: "trade",
              tradeSide: "yes",
              tradeAmountUsdc: 20,
              txSignature: "sig-trade-2",
            },
            {
              id: 3,
              betVaultPda: fixtures.snookerVaultPda,
              network: "devnet",
              capturedAt: "2026-12-05T14:20:00.000Z",
              probA: 0.71,
              potUsdc: 135,
              eventType: "trade",
              tradeSide: "flip_yes",
              tradeAmountUsdc: 15,
              txSignature: "sig-trade-3",
            },
          ],
        },
      }),
    }),
  );

  await page.goto("/");

  await expect(page.getByText("Active Rails", { exact: true })).toBeVisible();
  await expect(page.getByText("Total Collateral Escrowed", { exact: true })).toBeVisible();
  await expect(page.getByText("Recorded Live Trades", { exact: true })).toBeVisible();
  await expect(page.getByText("$100.00 mUSDC").first()).toBeVisible();
  await expect(page.getByText("$35.00 mUSDC volume")).toBeVisible();
  await expect(page.getByRole("link", { name: "View Analytics" })).toHaveAttribute(
    "href",
    "/analytics",
  );
});

test("/analytics renders KPIs, discipline breakdown, active Rails, Live Trades, Verified Resolver track record, and switches between Practice Mode and Live Mode", async ({
  page,
}) => {
  await page.route("**/api/faucet", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    }),
  );

  await page.route("**/api/rpc/*", (route) => {
    const req = route.request().postDataJSON() as { id: number; method: string };
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: req.id,
        result:
          req.method === "getBalance"
            ? { context: { slot: 1 }, value: 0 }
            : { context: { slot: 1 }, value: null },
      }),
    });
  });

  await page.route("**/api/analytics*", async (route) => {
    const url = new URL(route.request().url());
    const network = url.searchParams.get("network") ?? "devnet";

    if (network === "mainnet") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          network: "mainnet",
          generatedAt: "2026-12-05T18:00:00.000Z",
          enrichmentDegraded: true,
          kpis: {
            totalRails: 1,
            activeRails: 1,
            liveTradingRails: 0,
            openingStakesRails: 1,
            settledRails: 0,
            verifiedRails: 0,
            communityRails: 1,
            totalEscrowedUsdc: 18,
            totalOpeningBackers: 3,
            recordedLiveTrades: 0,
            recordedTradeVolumeUsdc: 0,
          },
          byDiscipline: [
            {
              discipline: "9-Ball",
              totalRails: 1,
              activeRails: 1,
              liveTradingRails: 0,
              escrowedUsdc: 18,
              recordedLiveTrades: 0,
              recordedTradeVolumeUsdc: 0,
            },
          ],
          topActiveRails: [
            {
              pda: "MainnetRailPda11111111111111111111111111111",
              title: "US Open Quarterfinal",
              matchTitle: "Fedor Gorst vs Joshua Filler",
              discipline: "9-Ball",
              race: "Race to 9",
              statusKey: "opening-stakes",
              statusLabel: "Opening Stakes Open",
              statusTone: "warning",
              tier: "community",
              resolverPubkey: "MainnetRes111111111111111111111111111111111",
              resolverName: null,
              escrowedUsdc: 18,
              commitCount: 3,
              recordedLiveTrades: 0,
              recordedTradeVolumeUsdc: 0,
              yesPct: 55,
              noPct: 45,
            },
          ],
          recentLiveTrades: [],
          verifiedResolvers: [],
        }),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        network: "devnet",
        generatedAt: "2026-12-05T18:00:00.000Z",
        enrichmentDegraded: false,
        kpis: {
          totalRails: 3,
          activeRails: 2,
          liveTradingRails: 1,
          openingStakesRails: 1,
          settledRails: 1,
          verifiedRails: 2,
          communityRails: 1,
          totalEscrowedUsdc: 245.5,
          totalOpeningBackers: 10,
          recordedLiveTrades: 3,
          recordedTradeVolumeUsdc: 50.25,
        },
        byDiscipline: [
          {
            discipline: "Snooker",
            totalRails: 2,
            activeRails: 1,
            liveTradingRails: 1,
            escrowedUsdc: 200.5,
            recordedLiveTrades: 3,
            recordedTradeVolumeUsdc: 50.25,
          },
        ],
        topActiveRails: [
          {
            pda: "RailSnookerLive1111111111111111111111111111",
            title: "UK Championship Final",
            matchTitle: "Ronnie O'Sullivan vs Judd Trump",
            discipline: "Snooker",
            race: "Race to 10",
            statusKey: "live-trading",
            statusLabel: "Live Trading",
            statusTone: "positive",
            tier: "verified",
            resolverPubkey: "ResA111111111111111111111111111111111111111",
            resolverName: "RailBird Watch-Party Desk",
            escrowedUsdc: 120.5,
            commitCount: 5,
            recordedLiveTrades: 2,
            recordedTradeVolumeUsdc: 35.25,
            yesPct: 62,
            noPct: 38,
          },
        ],
        recentLiveTrades: [
          {
            id: 3,
            betVaultPda: "RailSnookerLive1111111111111111111111111111",
            matchTitle: "Ronnie O'Sullivan vs Judd Trump",
            railTitle: "UK Championship Final",
            discipline: "Snooker",
            capturedAt: "2026-12-05T13:30:00.000Z",
            tradeSide: "yes",
            tradeAmountUsdc: 25,
            probA: 0.62,
            potUsdc: 145.5,
            txSignature: "5xTradeSig111111111111111111111111111111111111",
          },
        ],
        verifiedResolvers: [
          {
            pubkey: "ResA111111111111111111111111111111111111111",
            displayName: "RailBird Watch-Party Desk",
            role: "Official Watch-Party",
            xHandle: "@railbird_live",
            totalRails: 2,
            activeRails: 1,
            settledRails: 1,
            voidedOrRefundingRails: 0,
            escrowedUsdc: 200.5,
            recordedLiveTrades: 3,
          },
        ],
      }),
    });
  });

  await page.goto("/analytics");

  await expect(page.getByRole("heading", { name: "RailBird Analytics" })).toBeVisible();
  await expect(page.getByText("$245.50 mUSDC")).toBeVisible();
  await expect(page.getByText("$50.25 mUSDC recorded volume")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Rails & Volume by Discipline" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Most Active Rails" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recent Recorded Live Trades" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Verified Resolver Track Record" }),
  ).toBeVisible();

  await expect(
    page.getByRole("link", { name: "Ronnie O'Sullivan vs Judd Trump" }).first(),
  ).toBeVisible();
  await expect(page.getByText("Buy Player A", { exact: true })).toBeVisible();
  await expect(page.getByText("RailBird Watch-Party Desk", { exact: true })).toBeVisible();
  await expect(page.getByText("Official Watch-Party", { exact: true })).toBeVisible();

  // Switch to Live Mode via dashboard mode selector and verify Solana-only fallback banner + Mainnet data
  await page.getByRole("radio", { name: "Live Mode" }).click();
  await expect(page.getByText("Showing Solana-only totals", { exact: true })).toBeVisible();
  await expect(page.getByText("$18.00 USDC").first()).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Fedor Gorst vs Joshua Filler" }),
  ).toBeVisible();
});
