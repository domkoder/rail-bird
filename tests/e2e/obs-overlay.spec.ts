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
const BURNER_STORAGE_KEY = "railbird_practice_burner_v1";

function nameBytes(raw: string): number[] {
  const buf = new Uint8Array(64);
  buf.set(new TextEncoder().encode(raw).slice(0, 64));
  return Array.from(buf);
}

function toI80F48(n: number): BN {
  return new BN((BigInt(Math.round(n)) << BigInt(48)).toString());
}

function createSdkClient(): PmAmmClient {
  return PmAmmClient.readOnly(
    new Connection("https://api.devnet.solana.com"),
    PROGRAM_ID,
    USDC_MINT,
  );
}

async function encodeBetVault(
  client: PmAmmClient,
  fields: {
    authority: PublicKey;
    resolver: PublicKey;
    vaultId: number;
    name: string;
    commitEndTs: number;
    marketEndTs: number;
    yesTotalMicro: number;
    noTotalMicro: number;
    launched: boolean;
    market: PublicKey;
  },
): Promise<string> {
  const raw = await client.program.coder.accounts.encode("betVault", {
    authority: fields.authority,
    resolver: fields.resolver,
    vaultId: new BN(fields.vaultId),
    collateralMint: USDC_MINT,
    name: nameBytes(fields.name),
    commitEndTs: new BN(fields.commitEndTs),
    marketEndTs: new BN(fields.marketEndTs),
    yesTotal: new BN(fields.yesTotalMicro),
    noTotal: new BN(fields.noTotalMicro),
    commitCount: 6,
    minTotal: new BN(20_000_000),
    lpBps: 5000,
    effectiveLpBps: 5000,
    allowlistLen: 0,
    allowlist: Array.from({ length: 8 }, () => PublicKey.default),
    launched: fields.launched,
    priceBps: 5000,
    market: fields.market,
    winningSide: 0,
    settled: false,
    payoutPool: new BN(0),
    claimedStake: new BN(0),
    paidOut: new BN(0),
    refunding: false,
    voidGraceSecs: new BN(3600),
    voided: false,
    bump: 255,
    reserved: new Array(54).fill(0),
  });
  return Buffer.from(raw).toString("base64");
}

async function encodeMarket(
  client: PmAmmClient,
  fields: {
    authority: PublicKey;
    marketId: number;
    yesMint: PublicKey;
    noMint: PublicKey;
    startTs: number;
    endTs: number;
    reserveYes: number;
    reserveNo: number;
    lZero: number;
    name: string;
  },
): Promise<string> {
  const raw = await client.program.coder.accounts.encode("market", {
    authority: fields.authority,
    marketId: new BN(fields.marketId),
    collateralMint: USDC_MINT,
    yesMint: fields.yesMint,
    noMint: fields.noMint,
    vault: Keypair.generate().publicKey,
    startTs: new BN(fields.startTs),
    endTs: new BN(fields.endTs),
    lZero: toI80F48(fields.lZero),
    reserveYes: toI80F48(fields.reserveYes),
    reserveNo: toI80F48(fields.reserveNo),
    lastAccrualTs: new BN(fields.startTs),
    cumYesPerShare: new BN(0),
    cumNoPerShare: new BN(0),
    totalYesDistributed: new BN(0),
    totalNoDistributed: new BN(0),
    totalLpShares: new BN(0),
    resolved: false,
    winningSide: 0,
    bump: 254,
    name: nameBytes(fields.name),
    initialPriceBps: 5000,
    group: PublicKey.default,
    unclaimedExcessYes: new BN(0),
    unclaimedExcessNo: new BN(0),
  });
  return Buffer.from(raw).toString("base64");
}

test("OBS Stream Overlay renders transparent chromeless layout without wallet providers and auto-refreshes live odds & score", async ({
  page,
}) => {
  const client = createSdkClient();
  const resolver = Keypair.generate().publicKey;
  const vaultPda = client.betVaultPda(901);
  const marketPda = Keypair.generate().publicKey;
  const yesMint = Keypair.generate().publicKey;
  const noMint = Keypair.generate().publicKey;
  const now = Math.floor(Date.now() / 1000);

  const vaultB64 = await encodeBetVault(client, {
    authority: resolver,
    resolver,
    vaultId: 901,
    name: "RB|Snooker|R10|Ronnie O'Sullivan vs Judd Trump",
    commitEndTs: now - 1200,
    marketEndTs: now + 3600,
    yesTotalMicro: 50_000_000,
    noTotalMicro: 50_000_000,
    launched: true,
    market: marketPda,
  });

  // Initial market: balanced reserves => 50% / 50%
  const initialMarketB64 = await encodeMarket(client, {
    authority: vaultPda,
    marketId: 901,
    yesMint,
    noMint,
    startTs: now,
    endTs: now + 3600,
    lZero: 1_000,
    reserveYes: 100_000,
    reserveNo: 100_000,
    name: "RB|Snooker|R10|Ronnie O'Sullivan vs Judd Trump",
  });

  // Updated market on poll 2+: reserveNo > reserveYes => ~84% / 16% (Phi(1) ≈ 0.8413)
  // At 3600s left, lEff = lZero * sqrt(3600) = 60,000 -> (y - x) / lEff = 60,000 / 60,000 = 1.0
  const updatedMarketB64 = await encodeMarket(client, {
    authority: vaultPda,
    marketId: 901,
    yesMint,
    noMint,
    startTs: now,
    endTs: now + 3600,
    lZero: 1_000,
    reserveYes: 70_000,
    reserveNo: 130_000,
    name: "RB|Snooker|R10|Ronnie O'Sullivan vs Judd Trump",
  });

  let serveUpdatedSnapshot = false;
  let faucetCalls = 0;
  let walletRpcCalls = 0;

  await page.route("**/api/faucet", async (route) => {
    faucetCalls += 1;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
  });

  await page.route(`**/api/rails/${vaultPda.toBase58()}/enrichment*`, async (route) => {
    const isUpdated = serveUpdatedSnapshot;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        network: "devnet",
        pda: vaultPda.toBase58(),
        degraded: false,
        verifiedResolvers: {
          [resolver.toBase58()]: {
            pubkey: resolver.toBase58(),
            network: "devnet",
            displayName: "RailBird Official",
            role: "UK Championship Watch-Party",
            xHandle: "@railbird_xyz",
            avatarUrl: null,
            isActive: true,
          },
        },
        railMetadata: {
          betVaultPda: vaultPda.toBase58(),
          network: "devnet",
          title: "UK Championship Final · O'Sullivan vs Trump",
          streamUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          venue: "York Barbican",
          scoreA: isUpdated ? 9 : 8,
          scoreB: 7,
          raceTarget: 10,
          frameNote: isUpdated ? "Frame 17 · On the hill" : "Frame 16 · O'Sullivan leads",
          updatedAt: new Date().toISOString(),
          updatedBy: resolver.toBase58(),
        },
        oddsSnapshots: [],
      }),
    });
  });

  await page.route("**/api/rpc/devnet", async (route) => {
    const req = route.request().postDataJSON() as {
      id: number;
      method: string;
      params?: unknown[];
    };
    const { id, method, params = [] } = req;

    if (method === "getBalance" || method === "getTokenAccountBalance") {
      walletRpcCalls += 1;
    }

    if (method === "getAccountInfo") {
      const addr = String(params[0] ?? "");
      let dataB64: string | null = null;
      if (addr === vaultPda.toBase58()) {
        dataB64 = vaultB64;
      } else if (addr === marketPda.toBase58()) {
        dataB64 = serveUpdatedSnapshot ? updatedMarketB64 : initialMarketB64;
      }

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          jsonrpc: "2.0",
          id,
          result: {
            context: { slot: 1 },
            value: dataB64
              ? {
                  data: [dataB64, "base64"],
                  executable: false,
                  lamports: 2_000_000,
                  owner: PROGRAM_ID_STR,
                  rentEpoch: 0,
                }
              : null,
          },
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ jsonrpc: "2.0", id, result: null }),
    });
  });

  await page.goto(`/overlay/${vaultPda.toBase58()}?pollMs=1000`);

  // 1. Broadcast content renders cleanly
  await expect(
    page.getByRole("heading", { name: "UK Championship Final · O'Sullivan vs Trump" }),
  ).toBeVisible();
  await expect(page.getByText("Snooker", { exact: true })).toBeVisible();
  await expect(page.getByText("Race to 10", { exact: true })).toBeVisible();
  await expect(page.getByText("Verified Resolver · RailBird Official")).toBeVisible();
  await expect(page.getByText("8–7", { exact: true })).toBeVisible();
  await expect(page.getByText("Frame 16 · O'Sullivan leads")).toBeVisible();
  await expect(page.getByText("$100.00 mUSDC")).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");

  // 2. Scannable QR code renders
  const qrImg = page.getByRole("img", {
    name: "Scan to trade UK Championship Final · O'Sullivan vs Trump on RailBird",
  });
  await expect(qrImg).toBeVisible();
  await expect(qrImg).toHaveAttribute("src", /^data:image\/png;base64,/);

  // 3. Chromeless transparent OBS layout & zero wallet dependencies
  const bgColors = await page.evaluate(() => ({
    htmlBg: getComputedStyle(document.documentElement).backgroundColor,
    bodyBg: getComputedStyle(document.body).backgroundColor,
    burnerStored: window.localStorage.getItem("railbird_practice_burner_v1"),
  }));
  expect(bgColors.htmlBg).toBe("rgba(0, 0, 0, 0)");
  expect(bgColors.bodyBg).toBe("rgba(0, 0, 0, 0)");
  expect(bgColors.burnerStored).toBeNull();
  expect(faucetCalls).toBe(0);
  expect(walletRpcCalls).toBe(0);
  await expect(page.locator("nav")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Connect Wallet/i })).toHaveCount(0);

  // 4. Lightweight polling interval automatically refreshes odds and frame score
  serveUpdatedSnapshot = true;
  await expect(page.getByText("9–7", { exact: true })).toBeVisible({ timeout: 5_000 });
  await expect(page.getByText("Frame 17 · On the hill")).toBeVisible();
  await expect(page.getByText("84%", { exact: true })).toBeVisible();
  await expect(page.getByText("16%", { exact: true })).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "84");

  // Verify no burner wallet was created even after polling
  const burnerAfterPoll = await page.evaluate((key) => window.localStorage.getItem(key), BURNER_STORAGE_KEY);
  expect(burnerAfterPoll).toBeNull();
});

test("OBS Stream Overlay degrades cleanly to Solana-only state when Supabase enrichment fails", async ({
  page,
}) => {
  const client = createSdkClient();
  const resolver = Keypair.generate().publicKey;
  const vaultPda = client.betVaultPda(902);
  const now = Math.floor(Date.now() / 1000);

  const vaultB64 = await encodeBetVault(client, {
    authority: resolver,
    resolver,
    vaultId: 902,
    name: "RB|9-Ball|R9|Shane Van Boening vs Joshua Filler",
    commitEndTs: now + 1800,
    marketEndTs: now + 7200,
    yesTotalMicro: 60_000_000,
    noTotalMicro: 40_000_000,
    launched: false,
    market: PublicKey.default,
  });

  await page.route(`**/api/rails/${vaultPda.toBase58()}/enrichment*`, async (route) => {
    await route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ error: "Supabase unavailable" }),
    });
  });

  await page.route("**/api/rpc/devnet", async (route) => {
    const req = route.request().postDataJSON() as {
      id: number;
      method: string;
      params?: unknown[];
    };
    const { id, method, params = [] } = req;

    if (method === "getAccountInfo") {
      const addr = String(params[0] ?? "");
      const isVault = addr === vaultPda.toBase58();
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          jsonrpc: "2.0",
          id,
          result: {
            context: { slot: 1 },
            value: isVault
              ? {
                  data: [vaultB64, "base64"],
                  executable: false,
                  lamports: 2_000_000,
                  owner: PROGRAM_ID_STR,
                  rentEpoch: 0,
                }
              : null,
          },
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ jsonrpc: "2.0", id, result: null }),
    });
  });

  await page.goto(`/overlay/${vaultPda.toBase58()}`);

  await expect(
    page.getByRole("heading", { name: "Shane Van Boening vs Joshua Filler" }),
  ).toBeVisible();
  await expect(page.getByText("9-Ball", { exact: true })).toBeVisible();
  await expect(page.getByText("Race to 9", { exact: true })).toBeVisible();
  await expect(page.getByText("60%", { exact: true })).toBeVisible();
  await expect(page.getByText("40%", { exact: true })).toBeVisible();
  await expect(page.getByText("$100.00 mUSDC")).toBeVisible();
  await expect(page.getByText("Opening Odds")).toBeVisible();
  await expect(page.getByText(/Verified Resolver/)).toHaveCount(0);
  await expect(page.getByText("Frame Score")).toHaveCount(0);

  const qrImg = page.getByRole("img", {
    name: "Scan to trade Shane Van Boening vs Joshua Filler on RailBird",
  });
  await expect(qrImg).toBeVisible();
  await expect(qrImg).toHaveAttribute("src", /^data:image\/png;base64,/);
});
