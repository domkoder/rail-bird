import { test, expect, type Page } from "@playwright/test";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { BN } from "@anchor-lang/core";
import {
  MintLayout,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { PmAmmClient } from "@pm-amm/sdk";
import bs58 from "bs58";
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

function buildMockMintBase64(): string {
  const buf = Buffer.alloc(MintLayout.span);
  MintLayout.encode(
    {
      mintAuthorityOption: 0,
      mintAuthority: PublicKey.default,
      supply: BigInt(1_000_000_000_000),
      decimals: 6,
      isInitialized: true,
      freezeAuthorityOption: 0,
      freezeAuthority: PublicKey.default,
    },
    buf,
  );
  return buf.toString("base64");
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
    yesTotal: number;
    noTotal: number;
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
    yesTotal: new BN(fields.yesTotal),
    noTotal: new BN(fields.noTotal),
    commitCount: 4,
    minTotal: new BN(20_000_000),
    lpBps: 5000,
    effectiveLpBps: 5000,
    allowlistLen: 0,
    allowlist: Array.from({ length: 8 }, () => PublicKey.default),
    launched: true,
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
    reserveYes?: number;
    reserveNo?: number;
    name: string;
  },
): Promise<string> {
  // Valid on-curve 50/50 reserves for lEff = 1_000_000 * sqrt(3600) = 60_000_000
  const raw = await client.program.coder.accounts.encode("market", {
    authority: fields.authority,
    marketId: new BN(fields.marketId),
    collateralMint: USDC_MINT,
    yesMint: fields.yesMint,
    noMint: fields.noMint,
    vault: Keypair.generate().publicKey,
    startTs: new BN(fields.startTs),
    endTs: new BN(fields.endTs),
    lZero: toI80F48(1_000_000),
    reserveYes: toI80F48(fields.reserveYes ?? 23_936_537),
    reserveNo: toI80F48(fields.reserveNo ?? 23_936_537),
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

async function encodeBetPosition(
  client: PmAmmClient,
  fields: {
    vault: PublicKey;
    owner: PublicKey;
    yesAmount: number;
    noAmount: number;
  },
): Promise<string> {
  const raw = await client.program.coder.accounts.encode("betPosition", {
    vault: fields.vault,
    owner: fields.owner,
    yesAmount: new BN(fields.yesAmount),
    noAmount: new BN(fields.noAmount),
    bump: 253,
  });
  return Buffer.from(raw).toString("base64");
}

async function seedBurnerKeypair(page: Page, keypair: Keypair) {
  const encoded = bs58.encode(keypair.secretKey);
  await page.addInitScript(
    ({ key, val }) => {
      window.localStorage.setItem(key, val);
    },
    { key: BURNER_STORAGE_KEY, val: encoded },
  );
}

test("Phase 3 Live Trading: Buy, 0%-Fee Flip, Cash Out, Redeem Pair, balance separation & snapshot recording", async ({
  page,
}) => {
  const client = createSdkClient();
  const trader = Keypair.generate();
  const resolver = Keypair.generate().publicKey;
  const vaultPda = client.betVaultPda(601);
  const marketPda = Keypair.generate().publicKey;
  const yesMint = Keypair.generate().publicKey;
  const noMint = Keypair.generate().publicKey;
  const posPda = client.betPosition(vaultPda, trader.publicKey);
  const usdcAta = getAssociatedTokenAddressSync(USDC_MINT, trader.publicKey);
  const yesAta = getAssociatedTokenAddressSync(yesMint, trader.publicKey);
  const noAta = getAssociatedTokenAddressSync(noMint, trader.publicKey);
  const now = Math.floor(Date.now() / 1000);
  const mintB64 = buildMockMintBase64();

  const vaultB64 = await encodeBetVault(client, {
    authority: resolver,
    resolver,
    vaultId: 601,
    name: "RB|Snooker|R10|Ronnie O'Sullivan vs Judd Trump",
    commitEndTs: now - 1200,
    marketEndTs: now + 3600,
    yesTotal: 50_000_000,
    noTotal: 50_000_000,
    market: marketPda,
  });

  const marketB64 = await encodeMarket(client, {
    authority: vaultPda,
    marketId: 601,
    yesMint,
    noMint,
    startTs: now,
    endTs: now + 3600,
    name: "RB|Snooker|R10|Ronnie O'Sullivan vs Judd Trump",
  });

  // User has a $25 locked Opening Stake on Ronnie O'Sullivan, separate from Outcome Shares
  const posB64 = await encodeBetPosition(client, {
    vault: vaultPda,
    owner: trader.publicKey,
    yesAmount: 25_000_000,
    noAmount: 0,
  });

  const accounts = new Map<string, { dataB64: string; owner: string }>([
    [vaultPda.toBase58(), { dataB64: vaultB64, owner: PROGRAM_ID_STR }],
    [marketPda.toBase58(), { dataB64: marketB64, owner: PROGRAM_ID_STR }],
    [posPda.toBase58(), { dataB64: posB64, owner: PROGRAM_ID_STR }],
  ]);

  const tokenBalances = new Map<string, number>([
    [usdcAta.toBase58(), 100],
    [yesAta.toBase58(), 12],
    [noAta.toBase58(), 4],
  ]);

  const recordedSnapshots: Array<{
    eventType: string;
    tradeSide: string | null;
    txSignature: string;
  }> = [];

  let txCount = 0;

  await seedBurnerKeypair(page, trader);

  await page.route("**/api/faucet", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });

  await page.route(`**/api/rails/${vaultPda.toBase58()}/snapshot`, async (route) => {
    const body = route.request().postDataJSON() as {
      eventType: string;
      tradeSide: string | null;
      txSignature: string;
    };
    recordedSnapshots.push({
      eventType: body.eventType,
      tradeSide: body.tradeSide,
      txSignature: body.txSignature,
    });
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        deduplicated: false,
        degraded: false,
        snapshot: {
          id: recordedSnapshots.length,
          betVaultPda: vaultPda.toBase58(),
          network: "devnet",
          capturedAt: new Date().toISOString(),
          probA: 0.56,
          potUsdc: 100,
          eventType: body.eventType,
          tradeSide: body.tradeSide,
          tradeAmountUsdc: 10,
          txSignature: body.txSignature,
        },
      }),
    });
  });

  await page.route(`**/api/rails/${vaultPda.toBase58()}/enrichment*`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        network: "devnet",
        pda: vaultPda.toBase58(),
        degraded: false,
        verifiedResolvers: {},
        railMetadata: null,
        oddsSnapshots: recordedSnapshots.map((s, idx) => ({
          id: idx + 1,
          betVaultPda: vaultPda.toBase58(),
          network: "devnet",
          capturedAt: new Date().toISOString(),
          probA: 0.5 + (idx + 1) * 0.03,
          potUsdc: 100,
          eventType: s.eventType,
          tradeSide: s.tradeSide,
          tradeAmountUsdc: 10,
          txSignature: s.txSignature,
        })),
      }),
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
        return respond({ context: { slot: 100 }, value: 200_000_000 });
      case "getTokenAccountBalance": {
        const pubkey = req.params?.[0] as string;
        const uiAmount = tokenBalances.get(pubkey) ?? 0;
        const raw = Math.round(uiAmount * 1_000_000);
        return respond({
          context: { slot: 100 },
          value: {
            amount: String(raw),
            decimals: 6,
            uiAmount,
            uiAmountString: String(uiAmount),
          },
        });
      }
      case "getAccountInfo": {
        const pubkey = req.params?.[0] as string;
        if (
          pubkey === DEVNET_USDC_MINT_STR ||
          pubkey === yesMint.toBase58() ||
          pubkey === noMint.toBase58()
        ) {
          return respond({
            context: { slot: 100 },
            value: {
              data: [mintB64, "base64"],
              executable: false,
              lamports: 1_461_600,
              owner: TOKEN_PROGRAM_ID.toBase58(),
              rentEpoch: 0,
            },
          });
        }
        const entry = accounts.get(pubkey);
        if (!entry) return respond({ context: { slot: 100 }, value: null });
        return respond({
          context: { slot: 100 },
          value: {
            data: [entry.dataB64, "base64"],
            executable: false,
            lamports: 1_000_000,
            owner: entry.owner,
            rentEpoch: 0,
          },
        });
      }
      case "getLatestBlockhash":
        return respond({
          context: { slot: 100 },
          value: {
            blockhash: "11111111111111111111111111111111",
            lastValidBlockHeight: 999999,
          },
        });
      case "sendTransaction": {
        txCount += 1;
        if (txCount === 1) {
          // After Buy: +16 YES shares, -10 mUSDC
          tokenBalances.set(usdcAta.toBase58(), 90);
          tokenBalances.set(yesAta.toBase58(), 28);
        } else if (txCount === 2) {
          // After 0%-Fee Flip (YES -> NO): -10 YES shares, +8.5 NO shares
          tokenBalances.set(yesAta.toBase58(), 18);
          tokenBalances.set(noAta.toBase58(), 12.5);
        } else if (txCount === 3) {
          // After Cash Out (YES -> mUSDC): -8 YES shares, +3.7 mUSDC
          tokenBalances.set(yesAta.toBase58(), 10);
          tokenBalances.set(usdcAta.toBase58(), 93.7);
        } else if (txCount === 4) {
          // After Redeem Pair (5 pairs): -5 YES, -5 NO, +5 mUSDC
          tokenBalances.set(yesAta.toBase58(), 5);
          tokenBalances.set(noAta.toBase58(), 7.5);
          tokenBalances.set(usdcAta.toBase58(), 98.7);
        }
        const sigBytes = new Uint8Array(64).fill(10 + txCount);
        return respond(bs58.encode(sigBytes));
      }
      case "getSignatureStatuses":
        return respond({
          context: { slot: 101 },
          value: [
            {
              slot: 101,
              confirmations: 1,
              err: null,
              confirmationStatus: "confirmed",
            },
          ],
        });
      default:
        return respond(null);
    }
  });

  await page.goto(`/rail/${vaultPda.toBase58()}`);

  // 1. Verify balance separation: Locked Opening Stake ($25) vs Tradeable Outcome Shares (12.00 / 4.00 + live cash-out)
  await expect(page.getByRole("heading", { name: "Your Locked Opening Stake" })).toBeVisible();
  await expect(page.getByText("Locked in Escrow", { exact: true })).toBeVisible();
  await expect(page.getByText("$25.00 mUSDC").first()).toBeVisible();

  await expect(page.getByRole("heading", { name: "Tradeable Outcome Shares" })).toBeVisible();
  await expect(page.getByText("Live Tradeable", { exact: true })).toBeVisible();
  await expect(page.getByText("12.00", { exact: true })).toBeVisible();
  await expect(page.getByText("4.00", { exact: true })).toBeVisible();
  await expect(page.getByText("Est. Cash-Out Value", { exact: true })).toBeVisible();
  await expect(
    page.getByText(/4\.00 paired shares can be redeemed 1:1/i),
  ).toBeVisible();

  // 2. Buy Outcome Shares (2% USDC-leg fee)
  await expect(page.getByRole("heading", { name: "Phase 3 · Live Trading Active" })).toBeVisible();
  await expect(page.getByText("2% ($0.20 mUSDC)")).toBeVisible();
  await expect(page.getByText(/Minimum Output \(1\.0% Slippage\)/i)).toBeVisible();
  await page.getByRole("button", { name: /Buy Ronnie O'Sullivan Outcome Shares/i }).click();
  await expect(
    page.getByText(/Bought ~.*Ronnie O'Sullivan Outcome Shares for \$10\.00 mUSDC/i),
  ).toBeVisible();
  expect(recordedSnapshots).toHaveLength(1);
  expect(recordedSnapshots[0]).toMatchObject({ eventType: "trade", tradeSide: "yes" });
  await expect(page.getByRole("heading", { name: "Verified Odds Timeline" })).toBeVisible();

  // 3. 0%-Fee Flip Side (YES -> NO)
  await page.getByRole("radio", { name: "Flip (0%)" }).click();
  await expect(page.getByText("0% Protocol Fee on Flip Side")).toBeVisible();
  await expect(page.getByText("0% (Free)")).toBeVisible();
  await page
    .getByRole("button", { name: /Flip Ronnie O'Sullivan → Judd Trump \(0% Fee\)/i })
    .click();
  await expect(
    page.getByText(/Flipped 10\.00 Ronnie O'Sullivan Shares → .*Judd Trump Shares at 0% fee/i),
  ).toBeVisible();
  expect(recordedSnapshots).toHaveLength(2);
  expect(recordedSnapshots[1]).toMatchObject({ eventType: "trade", tradeSide: "flip_no" });

  // 4. Sell / Cash Out Outcome Shares (2% USDC-leg fee)
  await page.getByRole("radio", { name: "Cash Out" }).click();
  await page.getByLabel(/Ronnie O'Sullivan Shares Amount/i).fill("8");
  await expect(page.getByText(/2% \(\$/i)).toBeVisible();
  await page
    .getByRole("button", { name: /Cash Out Ronnie O'Sullivan Outcome Shares/i })
    .click();
  await expect(
    page.getByText(/Cashed out 8\.00 Ronnie O'Sullivan Outcome Shares/i),
  ).toBeVisible();
  expect(recordedSnapshots).toHaveLength(3);
  expect(recordedSnapshots[2]).toMatchObject({ eventType: "trade", tradeSide: "yes" });

  // 5. Redeem Paired Shares 1:1 (0% fee, fixed 1:1 output without slippage)
  await page.getByRole("radio", { name: "Redeem Pair" }).click();
  await expect(page.getByText("1:1 Paired Share Redemption")).toBeVisible();
  await page.getByLabel("Paired Shares to Redeem").fill("5");
  await expect(page.getByText("Minimum Output (1:1 Fixed)")).toBeVisible();
  await page.getByRole("button", { name: "Redeem Paired Shares 1:1" }).click();
  await expect(
    page.getByText(/Redeemed 5\.00 paired Outcome Shares 1:1 for \$5\.00 mUSDC/i),
  ).toBeVisible();
  expect(txCount).toBe(4);
  expect(recordedSnapshots).toHaveLength(3);
});
