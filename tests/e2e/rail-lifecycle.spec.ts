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
    commitCount: number;
    minTotal: number;
    lpBps?: number;
    launched?: boolean;
    priceBps?: number;
    market?: PublicKey;
    winningSide?: number;
    settled?: boolean;
    payoutPool?: number;
    refunding?: boolean;
    voidGraceSecs?: number;
    voided?: boolean;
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
    commitCount: fields.commitCount,
    minTotal: new BN(fields.minTotal),
    lpBps: fields.lpBps ?? 5000,
    effectiveLpBps: fields.launched ? (fields.lpBps ?? 5000) : 0,
    allowlistLen: 0,
    allowlist: Array.from({ length: 8 }, () => PublicKey.default),
    launched: fields.launched ?? false,
    priceBps: fields.priceBps ?? 5000,
    market: fields.market ?? PublicKey.default,
    winningSide: fields.winningSide ?? 0,
    settled: fields.settled ?? false,
    payoutPool: new BN(fields.payoutPool ?? 0),
    claimedStake: new BN(0),
    paidOut: new BN(0),
    refunding: fields.refunding ?? false,
    voidGraceSecs: new BN(fields.voidGraceSecs ?? 3600),
    voided: fields.voided ?? false,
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
    resolved?: boolean;
    winningSide?: number;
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
    lZero: toI80F48(1_000_000),
    reserveYes: toI80F48(50_000_000),
    reserveNo: toI80F48(50_000_000),
    lastAccrualTs: new BN(fields.startTs),
    cumYesPerShare: new BN(0),
    cumNoPerShare: new BN(0),
    totalYesDistributed: new BN(0),
    totalNoDistributed: new BN(0),
    totalLpShares: new BN(0),
    resolved: fields.resolved ?? false,
    winningSide: fields.winningSide ?? 0,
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

interface MockChainState {
  accounts: Map<string, { dataB64: string; owner: string }>;
  tokenBalances: Map<string, number>;
  txCount: number;
  onSendTransaction?: () => Promise<void> | void;
}

async function installMockRpc(page: Page, state: MockChainState) {
  const mintB64 = buildMockMintBase64();

  await page.route("**/api/faucet", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });

  await page.route("**/api/rails/*/snapshot", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, deduplicated: false, degraded: false, snapshot: null }),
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
        const uiAmount = state.tokenBalances.get(pubkey) ?? 100;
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
        if (pubkey === DEVNET_USDC_MINT_STR) {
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
        const entry = state.accounts.get(pubkey);
        if (!entry) {
          return respond({ context: { slot: 100 }, value: null });
        }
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
        state.txCount += 1;
        await state.onSendTransaction?.();
        return respond(
          "5VERv8NMvzbJMEkV8xnrLkEaWRtSz9CosKDYjCJjBRnbJLgp8uirBgmQpjKhoR4tjF3ZpRzrFmBV6UjKdiSZkQUW",
        );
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
}

test("Phase 1: Verified Rail header, Share & QR popover, Opening Stake placement & locked position card", async ({
  page,
}) => {
  const client = createSdkClient();
  const user = Keypair.generate();
  const resolver = Keypair.generate().publicKey;
  const vaultPda = client.betVaultPda(501);
  const posPda = client.betPosition(vaultPda, user.publicKey);
  const now = Math.floor(Date.now() / 1000);

  const initialVaultB64 = await encodeBetVault(client, {
    authority: resolver,
    resolver,
    vaultId: 501,
    name: "RB|Snooker|R10|Ronnie O'Sullivan vs Judd Trump",
    commitEndTs: now + 1800,
    marketEndTs: now + 7200,
    yesTotal: 30_000_000,
    noTotal: 20_000_000,
    commitCount: 2,
    minTotal: 20_000_000,
  });

  const state: MockChainState = {
    accounts: new Map([
      [vaultPda.toBase58(), { dataB64: initialVaultB64, owner: PROGRAM_ID_STR }],
    ]),
    tokenBalances: new Map(),
    txCount: 0,
    onSendTransaction: async () => {
      const updatedVault = await encodeBetVault(client, {
        authority: resolver,
        resolver,
        vaultId: 501,
        name: "RB|Snooker|R10|Ronnie O'Sullivan vs Judd Trump",
        commitEndTs: now + 1800,
        marketEndTs: now + 7200,
        yesTotal: 45_000_000,
        noTotal: 20_000_000,
        commitCount: 3,
        minTotal: 20_000_000,
      });
      const updatedPos = await encodeBetPosition(client, {
        vault: vaultPda,
        owner: user.publicKey,
        yesAmount: 15_000_000,
        noAmount: 0,
      });
      state.accounts.set(vaultPda.toBase58(), { dataB64: updatedVault, owner: PROGRAM_ID_STR });
      state.accounts.set(posPda.toBase58(), { dataB64: updatedPos, owner: PROGRAM_ID_STR });
    },
  };

  await seedBurnerKeypair(page, user);
  await installMockRpc(page, state);

  await page.route(`**/api/rails/${vaultPda.toBase58()}/enrichment*`, async (route) => {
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
            displayName: "CueTV Official",
            role: "Watch-Party Broadcaster",
            xHandle: "@cuetv",
            avatarUrl: null,
            isActive: true,
          },
        },
        railMetadata: {
          betVaultPda: vaultPda.toBase58(),
          network: "devnet",
          streamUrl: null,
          venue: "York Barbican",
          scoreA: 5,
          scoreB: 4,
          raceTarget: 10,
          frameNote: null,
          updatedAt: new Date().toISOString(),
          updatedBy: resolver.toBase58(),
        },
        oddsSnapshots: [],
      }),
    });
  });

  await page.goto(`/rail/${vaultPda.toBase58()}`);

  // Verified Resolver identity & Match header
  await expect(page.getByRole("heading", { name: "Ronnie O'Sullivan vs Judd Trump" })).toBeVisible();
  await expect(page.getByText("Verified Resolver · CueTV Official")).toBeVisible();
  await expect(page.getByText(/Opening Stakes remain locked until settlement/i)).toBeVisible();
  await expect(page.getByText("Opening Stakes: $30.00 mUSDC")).toBeVisible();
  await expect(page.getByText("Opening Stakes: $20.00 mUSDC")).toBeVisible();

  // Compact Share & QR popover
  await page.getByRole("button", { name: "Share & QR" }).click();
  await expect(page.getByRole("heading", { name: "Share this Rail" })).toBeVisible();
  const qrImg = page.getByRole("img", { name: new RegExp(`QR code for Rail ${vaultPda.toBase58()}`) });
  await expect(qrImg).toBeVisible();
  await expect(qrImg).toHaveAttribute("src", /^data:image\/png;base64,/);
  await expect(page.getByRole("button", { name: "Copy Rail Link" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy Overlay URL" })).toBeVisible();
  await expect(page.getByRole("link", { name: /View on Solscan/i })).toHaveAttribute(
    "href",
    new RegExp(`solscan\\.io/account/${vaultPda.toBase58()}\\?cluster=devnet`),
  );
  await page.keyboard.press("Escape");

  // Place Opening Stake on Ronnie O'Sullivan
  await page.getByLabel(/Opening Stake Amount/i).fill("15");
  await page.getByRole("button", { name: /Lock Opening Stake on Ronnie O'Sullivan/i }).click();

  await expect(page.getByText(/Locked \$15\.00 mUSDC Opening Stake on Ronnie O'Sullivan/i)).toBeVisible();
  expect(state.txCount).toBe(1);
  await expect(page.getByText("Locked in Escrow")).toBeVisible();
  await expect(page.getByText("$15.00 mUSDC").first()).toBeVisible();
});

test("Phase 2: Community Rail warning, Launch Live Trading (creator/Resolver) & permissionless Refund Opening Stake", async ({
  page,
}) => {
  const client = createSdkClient();
  const creator = Keypair.generate();
  const launchVaultPda = client.betVaultPda(502);
  const refundVaultPda = client.betVaultPda(503);
  const refundPosPda = client.betPosition(refundVaultPda, creator.publicKey);
  const launchedMarketPda = Keypair.generate().publicKey;
  const now = Math.floor(Date.now() / 1000);

  const readyLaunchB64 = await encodeBetVault(client, {
    authority: creator.publicKey,
    resolver: creator.publicKey,
    vaultId: 502,
    name: "RB|9-Ball|R7|Fedor Gorst vs Joshua Filler",
    commitEndTs: now - 300,
    marketEndTs: now + 3600,
    yesTotal: 25_000_000,
    noTotal: 25_000_000,
    commitCount: 2,
    minTotal: 20_000_000,
  });

  const refundVaultB64 = await encodeBetVault(client, {
    authority: Keypair.generate().publicKey,
    resolver: Keypair.generate().publicKey,
    vaultId: 503,
    name: "RB|8-Ball|R5|Shane Van Boening vs Jayson Shaw",
    commitEndTs: now - 300,
    marketEndTs: now + 3600,
    yesTotal: 5_000_000,
    noTotal: 5_000_000,
    commitCount: 2,
    minTotal: 30_000_000,
  });

  const refundPosB64 = await encodeBetPosition(client, {
    vault: refundVaultPda,
    owner: creator.publicKey,
    yesAmount: 5_000_000,
    noAmount: 0,
  });

  const state: MockChainState = {
    accounts: new Map([
      [launchVaultPda.toBase58(), { dataB64: readyLaunchB64, owner: PROGRAM_ID_STR }],
      [refundVaultPda.toBase58(), { dataB64: refundVaultB64, owner: PROGRAM_ID_STR }],
      [refundPosPda.toBase58(), { dataB64: refundPosB64, owner: PROGRAM_ID_STR }],
    ]),
    tokenBalances: new Map(),
    txCount: 0,
    onSendTransaction: async () => {
      if (state.txCount === 1) {
        const launchedVault = await encodeBetVault(client, {
          authority: creator.publicKey,
          resolver: creator.publicKey,
          vaultId: 502,
          name: "RB|9-Ball|R7|Fedor Gorst vs Joshua Filler",
          commitEndTs: now - 300,
          marketEndTs: now + 3600,
          yesTotal: 25_000_000,
          noTotal: 25_000_000,
          commitCount: 2,
          minTotal: 20_000_000,
          launched: true,
          market: launchedMarketPda,
        });
        const marketB64 = await encodeMarket(client, {
          authority: launchVaultPda,
          marketId: 502,
          yesMint: Keypair.generate().publicKey,
          noMint: Keypair.generate().publicKey,
          startTs: now,
          endTs: now + 3600,
          name: "RB|9-Ball|R7|Fedor Gorst vs Joshua Filler",
        });
        state.accounts.set(launchVaultPda.toBase58(), {
          dataB64: launchedVault,
          owner: PROGRAM_ID_STR,
        });
        state.accounts.set(launchedMarketPda.toBase58(), {
          dataB64: marketB64,
          owner: PROGRAM_ID_STR,
        });
      } else {
        state.accounts.delete(refundPosPda.toBase58());
      }
    },
  };

  await seedBurnerKeypair(page, creator);
  await installMockRpc(page, state);

  // Empty enrichment -> Solana-only fallback & Community Rail warning
  await page.route("**/api/rails/*/enrichment*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        network: "devnet",
        pda: launchVaultPda.toBase58(),
        degraded: false,
        verifiedResolvers: {},
        railMetadata: null,
        oddsSnapshots: [],
      }),
    });
  });

  // 1. Launch Live Trading on Community Rail
  await page.goto(`/rail/${launchVaultPda.toBase58()}`);
  await expect(page.getByText("Community Rail — Unverified Resolver")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Phase 2 · Launch Live Trading" })).toBeVisible();
  await page.getByRole("button", { name: "Launch Live Trading" }).click();
  await expect(page.getByText("Live Trading launched on Solana.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Phase 3 · Live Trading Active" })).toBeVisible();

  // 2. Permissionless Refund Opening Stake when min pot not met
  await page.goto(`/rail/${refundVaultPda.toBase58()}`);
  await expect(page.getByRole("heading", { name: "Phase 2 · Refund Opening Stake" })).toBeVisible();
  await page.getByRole("button", { name: "Refund Opening Stake" }).click();
  await expect(page.getByText("Opening Stake refunded to your wallet.")).toBeVisible();
  expect(state.txCount).toBe(2);
});

test("Phase 4: Resolve Winner (Resolver-only), Settle Rail, and Claim Payout (Opening Stakes + Outcome Shares)", async ({
  page,
}) => {
  const client = createSdkClient();
  const resolver = Keypair.generate();
  const vaultPda = client.betVaultPda(504);
  const marketPda = Keypair.generate().publicKey;
  const yesMint = Keypair.generate().publicKey;
  const noMint = Keypair.generate().publicKey;
  const posPda = client.betPosition(vaultPda, resolver.publicKey);
  const yesAta = getAssociatedTokenAddressSync(yesMint, resolver.publicKey);
  const noAta = getAssociatedTokenAddressSync(noMint, resolver.publicKey);
  const now = Math.floor(Date.now() / 1000);

  const initialVaultB64 = await encodeBetVault(client, {
    authority: resolver.publicKey,
    resolver: resolver.publicKey,
    vaultId: 504,
    name: "RB|Snooker|R10|Mark Selby vs Kyren Wilson",
    commitEndTs: now - 7200,
    marketEndTs: now - 300,
    yesTotal: 40_000_000,
    noTotal: 60_000_000,
    commitCount: 4,
    minTotal: 20_000_000,
    launched: true,
    market: marketPda,
    voidGraceSecs: 3600,
  });

  const initialMarketB64 = await encodeMarket(client, {
    authority: vaultPda,
    marketId: 504,
    yesMint,
    noMint,
    startTs: now - 7200,
    endTs: now - 300,
    resolved: false,
    winningSide: 0,
    name: "RB|Snooker|R10|Mark Selby vs Kyren Wilson",
  });

  const posB64 = await encodeBetPosition(client, {
    vault: vaultPda,
    owner: resolver.publicKey,
    yesAmount: 10_000_000,
    noAmount: 0,
  });

  const state: MockChainState = {
    accounts: new Map([
      [vaultPda.toBase58(), { dataB64: initialVaultB64, owner: PROGRAM_ID_STR }],
      [marketPda.toBase58(), { dataB64: initialMarketB64, owner: PROGRAM_ID_STR }],
      [posPda.toBase58(), { dataB64: posB64, owner: PROGRAM_ID_STR }],
    ]),
    tokenBalances: new Map([
      [yesAta.toBase58(), 15],
      [noAta.toBase58(), 0],
    ]),
    txCount: 0,
    onSendTransaction: async () => {
      if (state.txCount === 1) {
        // After resolveBetVault -> market resolved to YES (1)
        const resolvedMarketB64 = await encodeMarket(client, {
          authority: vaultPda,
          marketId: 504,
          yesMint,
          noMint,
          startTs: now - 7200,
          endTs: now - 300,
          resolved: true,
          winningSide: 1,
          name: "RB|Snooker|R10|Mark Selby vs Kyren Wilson",
        });
        state.accounts.set(marketPda.toBase58(), {
          dataB64: resolvedMarketB64,
          owner: PROGRAM_ID_STR,
        });
      } else if (state.txCount === 2) {
        // After settleBetVault -> vault settled with 108 mUSDC payout pool
        const settledVaultB64 = await encodeBetVault(client, {
          authority: resolver.publicKey,
          resolver: resolver.publicKey,
          vaultId: 504,
          name: "RB|Snooker|R10|Mark Selby vs Kyren Wilson",
          commitEndTs: now - 7200,
          marketEndTs: now - 300,
          yesTotal: 40_000_000,
          noTotal: 60_000_000,
          commitCount: 4,
          minTotal: 20_000_000,
          launched: true,
          market: marketPda,
          winningSide: 1,
          settled: true,
          payoutPool: 108_000_000,
          voidGraceSecs: 3600,
        });
        state.accounts.set(vaultPda.toBase58(), {
          dataB64: settledVaultB64,
          owner: PROGRAM_ID_STR,
        });
      } else if (state.txCount === 3) {
        // After claimBet -> position closed
        state.accounts.delete(posPda.toBase58());
      } else if (state.txCount === 4) {
        // After claimWinnings -> winning YES shares burned
        state.tokenBalances.set(yesAta.toBase58(), 0);
      }
    },
  };

  await seedBurnerKeypair(page, resolver);
  await installMockRpc(page, state);
  await page.route("**/api/rails/*/enrichment*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        network: "devnet",
        pda: vaultPda.toBase58(),
        degraded: false,
        verifiedResolvers: {},
        railMetadata: null,
        oddsSnapshots: [],
      }),
    });
  });

  await page.goto(`/rail/${vaultPda.toBase58()}`);

  // 1. Resolve Winner (Resolver-only)
  await expect(page.getByRole("heading", { name: "Phase 4 · Resolve Match Winner" })).toBeVisible();
  await page.getByRole("button", { name: /Resolve Winner: Mark Selby/i }).click();
  await expect(page.getByText("Declared Mark Selby as the Match winner.")).toBeVisible();

  // 2. Settle Rail (permissionless)
  await expect(page.getByRole("heading", { name: "Phase 4 · Settle Rail" })).toBeVisible();
  await page.getByRole("button", { name: "Settle Rail" }).click();
  await expect(page.getByText(/Rail settled\. Opening Stake payouts/i)).toBeVisible();

  // 3. Claim Opening Stake Payout ($27.00 mUSDC) & Claim Outcome Share Payout ($15.00 mUSDC)
  await expect(page.getByRole("heading", { name: "Phase 4 · Claim Payout" })).toBeVisible();
  await expect(page.getByText(/Estimated Opening Stake payout: \$27\.00 mUSDC/i)).toBeVisible();
  await page.getByRole("button", { name: "Claim Opening Stake Payout" }).click();
  await expect(page.getByText("Opening Stake payout claimed.")).toBeVisible();

  await expect(page.getByText(/Winning Outcome Shares redeemable 1:1: \$15\.00 mUSDC/i)).toBeVisible();
  await page.getByRole("button", { name: "Claim Outcome Share Payout" }).click();
  await expect(page.getByText("Winning Outcome Shares redeemed for collateral.")).toBeVisible();
  expect(state.txCount).toBe(4);
});

test("Phase 4: Permissionless Void & Refund past void grace window + Claim Void Refund", async ({
  page,
}) => {
  const client = createSdkClient();
  const spectator = Keypair.generate();
  const absentResolver = Keypair.generate().publicKey;
  const vaultPda = client.betVaultPda(505);
  const marketPda = Keypair.generate().publicKey;
  const posPda = client.betPosition(vaultPda, spectator.publicKey);
  const now = Math.floor(Date.now() / 1000);

  const expiredPastGraceVaultB64 = await encodeBetVault(client, {
    authority: absentResolver,
    resolver: absentResolver,
    vaultId: 505,
    name: "RB|10-Ball|R9|Albin Ouschan vs Mario He",
    commitEndTs: now - 10_000,
    marketEndTs: now - 4_000,
    yesTotal: 20_000_000,
    noTotal: 20_000_000,
    commitCount: 2,
    minTotal: 20_000_000,
    launched: true,
    market: marketPda,
    voidGraceSecs: 1_800, // grace elapsed 2200s ago
  });

  const unresolvedMarketB64 = await encodeMarket(client, {
    authority: vaultPda,
    marketId: 505,
    yesMint: Keypair.generate().publicKey,
    noMint: Keypair.generate().publicKey,
    startTs: now - 10_000,
    endTs: now - 4_000,
    resolved: false,
    winningSide: 0,
    name: "RB|10-Ball|R9|Albin Ouschan vs Mario He",
  });

  const posB64 = await encodeBetPosition(client, {
    vault: vaultPda,
    owner: spectator.publicKey,
    yesAmount: 20_000_000,
    noAmount: 0,
  });

  const state: MockChainState = {
    accounts: new Map([
      [vaultPda.toBase58(), { dataB64: expiredPastGraceVaultB64, owner: PROGRAM_ID_STR }],
      [marketPda.toBase58(), { dataB64: unresolvedMarketB64, owner: PROGRAM_ID_STR }],
      [posPda.toBase58(), { dataB64: posB64, owner: PROGRAM_ID_STR }],
    ]),
    tokenBalances: new Map(),
    txCount: 0,
    onSendTransaction: async () => {
      if (state.txCount === 1) {
        const voidedVaultB64 = await encodeBetVault(client, {
          authority: absentResolver,
          resolver: absentResolver,
          vaultId: 505,
          name: "RB|10-Ball|R9|Albin Ouschan vs Mario He",
          commitEndTs: now - 10_000,
          marketEndTs: now - 4_000,
          yesTotal: 20_000_000,
          noTotal: 20_000_000,
          commitCount: 2,
          minTotal: 20_000_000,
          launched: true,
          market: marketPda,
          voidGraceSecs: 1_800,
          voided: true,
          payoutPool: 40_000_000,
        });
        state.accounts.set(vaultPda.toBase58(), {
          dataB64: voidedVaultB64,
          owner: PROGRAM_ID_STR,
        });
      } else if (state.txCount === 2) {
        state.accounts.delete(posPda.toBase58());
      }
    },
  };

  await seedBurnerKeypair(page, spectator);
  await installMockRpc(page, state);
  await page.route("**/api/rails/*/enrichment*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        network: "devnet",
        pda: vaultPda.toBase58(),
        degraded: false,
        verifiedResolvers: {},
        railMetadata: null,
        oddsSnapshots: [],
      }),
    });
  });

  await page.goto(`/rail/${vaultPda.toBase58()}`);

  // Spectator cannot Resolve Winner, but CAN trigger permissionless Void & Refund
  await expect(page.getByText("Awaiting Resolver decision")).toBeVisible();
  await expect(page.getByRole("button", { name: /Resolve Winner/i })).toHaveCount(0);
  await page.getByRole("button", { name: "Void & Refund" }).click();
  await expect(page.getByText(/Rail voided/i)).toBeVisible();

  // Claim Void Refund ($20.00 mUSDC)
  await expect(page.getByText(/Rail Voided — Pro-Rata Refund Available/i)).toBeVisible();
  await expect(page.getByText(/Estimated Opening Stake payout: \$20\.00 mUSDC/i)).toBeVisible();
  await page.getByRole("button", { name: "Claim Void Refund" }).click();
  await expect(page.getByText("Opening Stake payout claimed.")).toBeVisible();
  expect(state.txCount).toBe(2);
});
