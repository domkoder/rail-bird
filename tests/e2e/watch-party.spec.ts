import { test, expect, type Page } from "@playwright/test";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { BN } from "@anchor-lang/core";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { PmAmmClient } from "@pm-amm/sdk";
import { ed25519 } from "@noble/curves/ed25519";
import bs58 from "bs58";
import {
  DEVNET_USDC_MINT_STR,
  PROGRAM_ID_STR,
} from "../../lib/network-constants";
import { buildRailMetadataSignMessage } from "../../lib/metadata-signing";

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
    yesTotal: new BN(50_000_000),
    noTotal: new BN(50_000_000),
    commitCount: 6,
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
    lpMint: Keypair.generate().publicKey,
    liquidityL: toI80F48(1_000_000),
    startTs: new BN(fields.startTs),
    endTs: new BN(fields.endTs),
    reserveYes: new BN(23_936_537),
    reserveNo: new BN(23_936_537),
    resolved: false,
    winningSide: 0,
    feeRateBps: 200,
    totalFees: new BN(0),
    isDynamic: true,
    poolYes: new BN(23_936_537),
    poolNo: new BN(23_936_537),
    totalCollateral: new BN(50_000_000),
    name: nameBytes(fields.name),
    bump: 254,
    reserved: new Array(64).fill(0),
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

test("Watch-Party Terminal: stream embed, Fair Odds edge, interactive Odds Chart & signed Resolver score update", async ({
  page,
}) => {
  const client = createSdkClient();
  const resolver = Keypair.generate();
  const vaultPda = client.betVaultPda(701);
  const marketPda = Keypair.generate().publicKey;
  const yesMint = Keypair.generate().publicKey;
  const noMint = Keypair.generate().publicKey;
  const usdcAta = getAssociatedTokenAddressSync(USDC_MINT, resolver.publicKey);
  const now = Math.floor(Date.now() / 1000);

  const vaultB64 = await encodeBetVault(client, {
    authority: resolver.publicKey,
    resolver: resolver.publicKey,
    vaultId: 701,
    name: "RB|Snooker|R10|Ronnie O'Sullivan vs Judd Trump",
    commitEndTs: now - 1200,
    marketEndTs: now + 3600,
    market: marketPda,
  });

  const marketB64 = await encodeMarket(client, {
    authority: vaultPda,
    marketId: 701,
    yesMint,
    noMint,
    startTs: now,
    endTs: now + 3600,
    name: "RB|Snooker|R10|Ronnie O'Sullivan vs Judd Trump",
  });

  const accounts = new Map<string, { dataB64: string; owner: string }>([
    [vaultPda.toBase58(), { dataB64: vaultB64, owner: PROGRAM_ID_STR }],
    [marketPda.toBase58(), { dataB64: marketB64, owner: PROGRAM_ID_STR }],
  ]);

  let currentMetadata = {
    betVaultPda: vaultPda.toBase58(),
    network: "devnet" as const,
    streamUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    venue: "York Barbican",
    scoreA: 8,
    scoreB: 7,
    raceTarget: 10,
    frameNote: "Frame 16 · O'Sullivan leads",
    updatedAt: "2026-12-04T12:00:00.000Z",
    updatedBy: resolver.publicKey.toBase58(),
  };

  const snapshots = [
    {
      id: 1,
      betVaultPda: vaultPda.toBase58(),
      network: "devnet",
      capturedAt: "2026-12-04T11:00:00.000Z",
      probA: 0.5,
      potUsdc: 100,
      eventType: "launch",
      tradeSide: null,
      tradeAmountUsdc: null,
      txSignature: "sig-launch-1",
    },
    {
      id: 2,
      betVaultPda: vaultPda.toBase58(),
      network: "devnet",
      capturedAt: "2026-12-04T11:30:00.000Z",
      probA: 0.62,
      potUsdc: 115,
      eventType: "trade",
      tradeSide: "yes",
      tradeAmountUsdc: 15,
      txSignature: "sig-trade-2",
    },
    {
      id: 3,
      betVaultPda: vaultPda.toBase58(),
      network: "devnet",
      capturedAt: "2026-12-04T11:55:00.000Z",
      probA: 0.5,
      potUsdc: 120,
      eventType: "trade",
      tradeSide: "flip_no",
      tradeAmountUsdc: 5,
      txSignature: "sig-flip-3",
    },
  ];

  let verifiedSignedUpdates = 0;

  await seedBurnerKeypair(page, resolver);

  await page.route("**/api/faucet", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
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
        verifiedResolvers: {
          [resolver.publicKey.toBase58()]: {
            pubkey: resolver.publicKey.toBase58(),
            network: "devnet",
            displayName: "RailBird Official",
            role: "UK Championship Watch-Party",
            xHandle: "@railbird_xyz",
            avatarUrl: null,
            isActive: true,
          },
        },
        railMetadata: currentMetadata,
        oddsSnapshots: snapshots,
      }),
    });
  });

  await page.route(`**/api/rails/${vaultPda.toBase58()}/metadata`, async (route) => {
    const body = route.request().postDataJSON() as {
      network: "devnet" | "mainnet";
      signer: string;
      signature: string;
      timestamp: number;
      streamUrl: string | null;
      venue: string | null;
      scoreA: number | null;
      scoreB: number | null;
      raceTarget: number | null;
      frameNote: string | null;
    };

    // Cryptographically verify the browser actually produced a valid ed25519 signature
    const msg = buildRailMetadataSignMessage({
      pda: vaultPda.toBase58(),
      network: body.network,
      timestamp: body.timestamp,
      streamUrl: body.streamUrl,
      venue: body.venue,
      scoreA: body.scoreA,
      scoreB: body.scoreB,
      raceTarget: body.raceTarget,
      frameNote: body.frameNote,
    });
    const isValidSig = ed25519.verify(
      bs58.decode(body.signature),
      new TextEncoder().encode(msg),
      resolver.publicKey.toBytes(),
    );
    expect(isValidSig).toBe(true);
    expect(body.signer).toBe(resolver.publicKey.toBase58());

    verifiedSignedUpdates += 1;
    currentMetadata = {
      betVaultPda: vaultPda.toBase58(),
      network: "devnet",
      streamUrl: body.streamUrl ?? "",
      venue: body.venue ?? "",
      scoreA: body.scoreA ?? 0,
      scoreB: body.scoreB ?? 0,
      raceTarget: body.raceTarget ?? 10,
      frameNote: body.frameNote ?? "",
      updatedAt: new Date().toISOString(),
      updatedBy: body.signer,
    };

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        degraded: false,
        metadata: currentMetadata,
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

    if (method === "getBalance") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ jsonrpc: "2.0", id, result: { context: { slot: 1 }, value: 500_000_000 } }),
      });
      return;
    }

    if (method === "getTokenAccountBalance") {
      const ata = String(params[0] ?? "");
      const uiAmount = ata === usdcAta.toBase58() ? 100 : 0;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          jsonrpc: "2.0",
          id,
          result: {
            context: { slot: 1 },
            value: {
              amount: String(uiAmount * 1_000_000),
              decimals: 6,
              uiAmount,
              uiAmountString: String(uiAmount),
            },
          },
        }),
      });
      return;
    }

    if (method === "getAccountInfo") {
      const addr = String(params[0] ?? "");
      const acc = accounts.get(addr);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          jsonrpc: "2.0",
          id,
          result: {
            context: { slot: 1 },
            value: acc
              ? {
                  data: [acc.dataB64, "base64"],
                  executable: false,
                  lamports: 2_000_000,
                  owner: acc.owner,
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

  await page.goto(`/rail/${vaultPda.toBase58()}`);

  // 1. Stream Embed renders cleanly alongside Live Trade terminal
  await expect(page.getByRole("heading", { name: "Live Broadcast" })).toBeVisible();
  const iframe = page.locator("iframe[title*=\"Ronnie O'Sullivan vs Judd Trump\"]");
  await expect(iframe).toBeVisible();
  await expect(iframe).toHaveAttribute(
    "src",
    "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
  );
  await expect(page.getByRole("heading", { name: "Phase 3 · Live Trading" })).toBeVisible();

  // 2. Scoreboard & Score-Implied Fair Odds + Edge badge (8-7 Race to 10 => Fair Prob A = 68.75% vs 50% pool)
  await expect(page.getByRole("heading", { name: "Live Frame Scoreboard" })).toBeVisible();
  await expect(page.getByText("Score-Implied Fair Odds", { exact: true })).toBeVisible();
  await expect(page.getByText("Fair Edge: Ronnie O'Sullivan +18.8%")).toBeVisible();

  // 3. Interactive Odds History Chart renders with 3 snapshots & allows selecting points
  await expect(page.getByRole("heading", { name: "Odds History" })).toBeVisible();
  await expect(page.getByText("3 Snapshots")).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Odds history chart for Ronnie O'Sullivan vs Judd Trump" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Live Trade: Ronnie O'Sullivan 62%/ }).click();
  await expect(page.getByText("Pot: $115.00 mUSDC")).toBeVisible();

  // 4. Resolver Control Panel one-click +1 frame score update (8-7 -> 9-7 => Fair Prob A = 87.5%, Edge +37.5%)
  await expect(page.getByRole("heading", { name: "Resolver Control Panel" })).toBeVisible();
  await page.getByRole("button", { name: "+1 Ronnie O'Sullivan" }).click();

  await expect(page.getByText("Updated frame score (+1 Ronnie O'Sullivan): 9–7.")).toBeVisible();
  await expect(page.getByText("Fair Edge: Ronnie O'Sullivan +37.5%")).toBeVisible();
  expect(verifiedSignedUpdates).toBe(1);

  // 5. Resolver updates Stream URL to Twitch -> embed updates to player.twitch.tv
  await page.getByLabel("Livestream URL (YouTube or Twitch)").fill("https://www.twitch.tv/snookerlive");
  await page.getByRole("button", { name: "Save Stream & Scoreboard" }).click();
  await expect(page.getByText("Watch-party stream & scoreboard saved.")).toBeVisible();
  await expect(iframe).toHaveAttribute(
    "src",
    /https:\/\/player\.twitch\.tv\/\?channel=snookerlive&parent=/,
  );
  expect(verifiedSignedUpdates).toBe(2);
});

test("Watch-Party Terminal: non-Resolver hides control panel and Odds Chart handles empty state gracefully", async ({
  page,
}) => {
  const client = createSdkClient();
  const spectator = Keypair.generate();
  const resolver = Keypair.generate().publicKey;
  const vaultPda = client.betVaultPda(702);
  const marketPda = Keypair.generate().publicKey;
  const yesMint = Keypair.generate().publicKey;
  const noMint = Keypair.generate().publicKey;
  const now = Math.floor(Date.now() / 1000);

  const vaultB64 = await encodeBetVault(client, {
    authority: resolver,
    resolver,
    vaultId: 702,
    name: "RB|9-Ball|R9|Shane Van Boening vs Joshua Filler",
    commitEndTs: now - 600,
    marketEndTs: now + 3600,
    market: marketPda,
  });

  const marketB64 = await encodeMarket(client, {
    authority: vaultPda,
    marketId: 702,
    yesMint,
    noMint,
    startTs: now,
    endTs: now + 3600,
    name: "RB|9-Ball|R9|Shane Van Boening vs Joshua Filler",
  });

  const accounts = new Map<string, { dataB64: string; owner: string }>([
    [vaultPda.toBase58(), { dataB64: vaultB64, owner: PROGRAM_ID_STR }],
    [marketPda.toBase58(), { dataB64: marketB64, owner: PROGRAM_ID_STR }],
  ]);

  await seedBurnerKeypair(page, spectator);

  await page.route("**/api/faucet", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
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

    if (method === "getBalance") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ jsonrpc: "2.0", id, result: { context: { slot: 1 }, value: 500_000_000 } }),
      });
      return;
    }

    if (method === "getTokenAccountBalance") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          jsonrpc: "2.0",
          id,
          result: {
            context: { slot: 1 },
            value: { amount: "50000000", decimals: 6, uiAmount: 50, uiAmountString: "50" },
          },
        }),
      });
      return;
    }

    if (method === "getAccountInfo") {
      const addr = String(params[0] ?? "");
      const acc = accounts.get(addr);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          jsonrpc: "2.0",
          id,
          result: {
            context: { slot: 1 },
            value: acc
              ? {
                  data: [acc.dataB64, "base64"],
                  executable: false,
                  lamports: 2_000_000,
                  owner: acc.owner,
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

  await page.goto(`/rail/${vaultPda.toBase58()}`);

  await expect(page.getByRole("heading", { name: "Odds History" })).toBeVisible();
  await expect(page.getByText("No verified odds snapshots recorded yet.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Resolver Control Panel" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Live Broadcast" })).toHaveCount(0);
});
