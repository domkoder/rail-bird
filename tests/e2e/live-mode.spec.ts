import { test, expect, type Page } from "@playwright/test";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { BN } from "@anchor-lang/core";
import { PmAmmClient } from "@pm-amm/sdk";
import {
  DEVNET_USDC_MINT_STR,
  MAINNET_USDC_MINT_STR,
  PROGRAM_ID_STR,
} from "../../lib/network-constants";
import { formatShortKey } from "../../lib/match-format";

const PROGRAM_ID = new PublicKey(PROGRAM_ID_STR);
const DEVNET_USDC_MINT = new PublicKey(DEVNET_USDC_MINT_STR);
const MAINNET_USDC_MINT = new PublicKey(MAINNET_USDC_MINT_STR);

function nameBytes(raw: string): number[] {
  const buf = new Uint8Array(64);
  buf.set(new TextEncoder().encode(raw).slice(0, 64));
  return Array.from(buf);
}

function toI80F48(n: number): BN {
  return new BN((BigInt(Math.round(n)) << BigInt(48)).toString());
}

interface MockWalletSeed {
  name: string;
  address: string;
  publicKeyBytes: number[];
}

async function installMockWalletStandardWallets(page: Page, wallets: MockWalletSeed[]) {
  await page.addInitScript((seeds: MockWalletSeed[]) => {
    const win = window as unknown as {
      __mockWalletCalls?: {
        connect: string[];
        disconnect: string[];
        signTransaction: number;
        signMessage: number;
      };
    };
    win.__mockWalletCalls = {
      connect: [],
      disconnect: [],
      signTransaction: 0,
      signMessage: 0,
    };

    const icon =
      "data:image/svg+xml;base64," +
      btoa('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="10" fill="#7c3aed"/></svg>');

    const buildWallet = (seed: MockWalletSeed) => {
      let accounts: Array<{
        address: string;
        publicKey: Uint8Array;
        chains: readonly string[];
        features: readonly string[];
      }> = [];
      const listeners = new Set<(props: { accounts?: typeof accounts }) => void>();

      const emit = () => {
        for (const fn of listeners) {
          fn({ accounts });
        }
      };

      return {
        version: "1.0.0" as const,
        name: seed.name,
        icon,
        chains: ["solana:mainnet", "solana:devnet"] as const,
        get accounts() {
          return accounts;
        },
        features: {
          "standard:connect": {
            version: "1.0.0" as const,
            connect: async () => {
              win.__mockWalletCalls!.connect.push(seed.name);
              accounts = [
                {
                  address: seed.address,
                  publicKey: new Uint8Array(seed.publicKeyBytes),
                  chains: ["solana:mainnet", "solana:devnet"],
                  features: ["solana:signTransaction", "solana:signMessage"],
                },
              ];
              emit();
              return { accounts };
            },
          },
          "standard:disconnect": {
            version: "1.0.0" as const,
            disconnect: async () => {
              win.__mockWalletCalls!.disconnect.push(seed.name);
              accounts = [];
              emit();
            },
          },
          "standard:events": {
            version: "1.0.0" as const,
            on: (event: string, listener: (props: { accounts?: typeof accounts }) => void) => {
              if (event === "change") {
                listeners.add(listener);
              }
              return () => {
                listeners.delete(listener);
              };
            },
          },
          "solana:signTransaction": {
            version: "1.0.0" as const,
            supportedTransactionVersions: ["legacy", 0] as const,
            signTransaction: async (...inputs: Array<{ transaction: Uint8Array }>) => {
              win.__mockWalletCalls!.signTransaction += 1;
              return inputs.map((input) => ({ signedTransaction: input.transaction }));
            },
          },
          "solana:signMessage": {
            version: "1.0.0" as const,
            signMessage: async (...inputs: Array<{ message: Uint8Array }>) => {
              win.__mockWalletCalls!.signMessage += 1;
              return inputs.map((input) => ({
                signedMessage: input.message,
                signature: new Uint8Array(64).fill(7),
              }));
            },
          },
        },
      };
    };

    const mockWallets = seeds.map(buildWallet);

    const registerAll = (api: { register: (...w: unknown[]) => void }) => {
      api.register(...mockWallets);
    };

    window.addEventListener("wallet-standard:app-ready", (event: Event) => {
      const custom = event as CustomEvent<{ register: (...w: unknown[]) => void }>;
      if (custom.detail && typeof custom.detail.register === "function") {
        registerAll(custom.detail);
      }
    });

    try {
      window.dispatchEvent(
        new CustomEvent("wallet-standard:register-wallet", {
          detail: registerAll,
        }),
      );
    } catch {
      // App not ready yet; app-ready listener will register.
    }
  }, wallets);
}

async function buildLiveModeFixtures() {
  const devnetClient = PmAmmClient.readOnly(
    new Connection("https://api.devnet.solana.com"),
    PROGRAM_ID,
    DEVNET_USDC_MINT,
  );
  const mainnetClient = PmAmmClient.readOnly(
    new Connection("https://api.mainnet-beta.solana.com"),
    PROGRAM_ID,
    MAINNET_USDC_MINT,
  );

  const now = Math.floor(Date.now() / 1000);
  const phantomKeypair = Keypair.generate();
  const solflareKeypair = Keypair.generate();
  const devnetVaultPda = Keypair.generate().publicKey;
  const mainnetOpeningVaultPda = Keypair.generate().publicKey;
  const mainnetLiveVaultPda = Keypair.generate().publicKey;
  const mainnetLiveMarketPda = Keypair.generate().publicKey;

  const devnetVaultData = await devnetClient.program.coder.accounts.encode("betVault", {
    authority: phantomKeypair.publicKey,
    resolver: phantomKeypair.publicKey,
    vaultId: new BN(1),
    collateralMint: DEVNET_USDC_MINT,
    name: nameBytes("RB|9-Ball|R7|Devnet Player A vs Devnet Player B"),
    commitEndTs: new BN(now + 1800),
    marketEndTs: new BN(now + 7200),
    yesTotal: new BN(10_000_000),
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
    voidGraceSecs: new BN(3600),
    voided: false,
    bump: 255,
    reserved: new Array(54).fill(0),
  });

  const mainnetOpeningVaultData = await mainnetClient.program.coder.accounts.encode("betVault", {
    authority: phantomKeypair.publicKey,
    resolver: phantomKeypair.publicKey,
    vaultId: new BN(201),
    collateralMint: MAINNET_USDC_MINT,
    name: nameBytes("RB|Snooker|R10|Ronnie O'Sullivan vs Judd Trump"),
    commitEndTs: new BN(now + 1800),
    marketEndTs: new BN(now + 7200),
    yesTotal: new BN(20_000_000),
    noTotal: new BN(20_000_000),
    commitCount: 4,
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
    bump: 254,
    reserved: new Array(54).fill(0),
  });

  const mainnetLiveVaultData = await mainnetClient.program.coder.accounts.encode("betVault", {
    authority: phantomKeypair.publicKey,
    resolver: phantomKeypair.publicKey,
    vaultId: new BN(202),
    collateralMint: MAINNET_USDC_MINT,
    name: nameBytes("RB|9-Ball|R9|Fedor Gorst vs Joshua Filler"),
    commitEndTs: new BN(now - 600),
    marketEndTs: new BN(now + 3600),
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
    market: mainnetLiveMarketPda,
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

  const mainnetLiveMarketData = await mainnetClient.program.coder.accounts.encode("market", {
    authority: phantomKeypair.publicKey,
    marketId: new BN(202),
    collateralMint: MAINNET_USDC_MINT,
    yesMint: Keypair.generate().publicKey,
    noMint: Keypair.generate().publicKey,
    vault: Keypair.generate().publicKey,
    startTs: new BN(now - 600),
    endTs: new BN(now + 3600),
    lZero: toI80F48(1_000_000),
    reserveYes: toI80F48(23_936_537),
    reserveNo: toI80F48(23_936_537),
    lastAccrualTs: new BN(now),
    cumYesPerShare: new BN(0),
    cumNoPerShare: new BN(0),
    totalYesDistributed: new BN(0),
    totalNoDistributed: new BN(0),
    totalLpShares: new BN(0),
    resolved: false,
    winningSide: 0,
    bump: 252,
    name: nameBytes("RB|9-Ball|R9|Fedor Gorst vs Joshua Filler"),
    initialPriceBps: 5000,
    group: PublicKey.default,
    unclaimedExcessYes: new BN(0),
    unclaimedExcessNo: new BN(0),
  });

  return {
    phantom: {
      name: "Phantom",
      address: phantomKeypair.publicKey.toBase58(),
      publicKeyBytes: Array.from(phantomKeypair.publicKey.toBytes()),
    },
    solflare: {
      name: "Solflare",
      address: solflareKeypair.publicKey.toBase58(),
      publicKeyBytes: Array.from(solflareKeypair.publicKey.toBytes()),
    },
    devnetVaultPda: devnetVaultPda.toBase58(),
    devnetVaultB64: Buffer.from(devnetVaultData).toString("base64"),
    mainnetOpeningVaultPda: mainnetOpeningVaultPda.toBase58(),
    mainnetOpeningVaultB64: Buffer.from(mainnetOpeningVaultData).toString("base64"),
    mainnetLiveVaultPda: mainnetLiveVaultPda.toBase58(),
    mainnetLiveVaultB64: Buffer.from(mainnetLiveVaultData).toString("base64"),
    mainnetLiveMarketPda: mainnetLiveMarketPda.toBase58(),
    mainnetLiveMarketB64: Buffer.from(mainnetLiveMarketData).toString("base64"),
  };
}

type LiveFixtures = Awaited<ReturnType<typeof buildLiveModeFixtures>>;

async function stubNetworks(page: Page, fixtures: LiveFixtures) {
  let mainnetRpcCalls = 0;
  let signedMetadataPosts = 0;

  await page.route("**/api/faucet", async (route) => {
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
        return respond({ context: { slot: 100 }, value: 50_000_000 });
      case "getTokenAccountBalance":
        return respond({
          context: { slot: 100 },
          value: { amount: "100000000", decimals: 6, uiAmount: 100, uiAmountString: "100" },
        });
      case "getProgramAccounts":
        return respond([
          {
            pubkey: fixtures.devnetVaultPda,
            account: {
              data: [fixtures.devnetVaultB64, "base64"],
              executable: false,
              lamports: 1_000_000,
              owner: PROGRAM_ID_STR,
              rentEpoch: 0,
            },
          },
        ]);
      case "getAccountInfo": {
        const pk = req.params?.[0] as string;
        if (pk === fixtures.devnetVaultPda) {
          return respond({
            context: { slot: 100 },
            value: {
              data: [fixtures.devnetVaultB64, "base64"],
              executable: false,
              lamports: 1_000_000,
              owner: PROGRAM_ID_STR,
              rentEpoch: 0,
            },
          });
        }
        return respond({ context: { slot: 100 }, value: null });
      }
      case "getMultipleAccounts": {
        const pks = (req.params?.[0] as string[]) ?? [];
        return respond({ context: { slot: 100 }, value: pks.map(() => null) });
      }
      default:
        return respond(null);
    }
  });

  await page.route("**/api/rpc/mainnet", async (route) => {
    mainnetRpcCalls += 1;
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
        return respond({ context: { slot: 200 }, value: 250_000_000 }); // 0.250 SOL
      case "getTokenAccountBalance":
        return respond({
          context: { slot: 200 },
          value: { amount: "25000000", decimals: 6, uiAmount: 25, uiAmountString: "25" },
        });
      case "getProgramAccounts":
        return respond([
          {
            pubkey: fixtures.mainnetOpeningVaultPda,
            account: {
              data: [fixtures.mainnetOpeningVaultB64, "base64"],
              executable: false,
              lamports: 1_000_000,
              owner: PROGRAM_ID_STR,
              rentEpoch: 0,
            },
          },
          {
            pubkey: fixtures.mainnetLiveVaultPda,
            account: {
              data: [fixtures.mainnetLiveVaultB64, "base64"],
              executable: false,
              lamports: 1_000_000,
              owner: PROGRAM_ID_STR,
              rentEpoch: 0,
            },
          },
        ]);
      case "getAccountInfo": {
        const pk = req.params?.[0] as string;
        if (pk === fixtures.mainnetOpeningVaultPda) {
          return respond({
            context: { slot: 200 },
            value: {
              data: [fixtures.mainnetOpeningVaultB64, "base64"],
              executable: false,
              lamports: 1_000_000,
              owner: PROGRAM_ID_STR,
              rentEpoch: 0,
            },
          });
        }
        if (pk === fixtures.mainnetLiveVaultPda) {
          return respond({
            context: { slot: 200 },
            value: {
              data: [fixtures.mainnetLiveVaultB64, "base64"],
              executable: false,
              lamports: 1_000_000,
              owner: PROGRAM_ID_STR,
              rentEpoch: 0,
            },
          });
        }
        if (pk === fixtures.mainnetLiveMarketPda) {
          return respond({
            context: { slot: 200 },
            value: {
              data: [fixtures.mainnetLiveMarketB64, "base64"],
              executable: false,
              lamports: 1_000_000,
              owner: PROGRAM_ID_STR,
              rentEpoch: 0,
            },
          });
        }
        return respond({ context: { slot: 200 }, value: null });
      }
      case "getMultipleAccounts": {
        const pks = (req.params?.[0] as string[]) ?? [];
        const values = pks.map((pk) => {
          if (pk === fixtures.mainnetLiveMarketPda) {
            return {
              data: [fixtures.mainnetLiveMarketB64, "base64"],
              executable: false,
              lamports: 1_000_000,
              owner: PROGRAM_ID_STR,
              rentEpoch: 0,
            };
          }
          return null;
        });
        return respond({ context: { slot: 200 }, value: values });
      }
      default:
        return respond(null);
    }
  });

  await page.route("**/api/rails/enrichment*", async (route) => {
    const url = new URL(route.request().url());
    const net = url.searchParams.get("network") === "mainnet" ? "mainnet" : "devnet";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        network: net,
        degraded: false,
        verifiedResolvers: {
          [fixtures.phantom.address]: {
            pubkey: fixtures.phantom.address,
            network: net,
            displayName: "Mainnet Official Desk",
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

  await page.route("**/api/rails/*/metadata", async (route) => {
    signedMetadataPosts += 1;
    const body = route.request().postDataJSON() as {
      network: string;
      signer: string;
      scoreA: number | null;
      scoreB: number | null;
      raceTarget: number | null;
    };
    const pda = route.request().url().split("/api/rails/")[1]?.split("/metadata")[0] ?? "";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        metadata: {
          betVaultPda: pda,
          network: body.network,
          title: null,
          streamUrl: null,
          venue: null,
          scoreA: body.scoreA,
          scoreB: body.scoreB,
          raceTarget: body.raceTarget,
          frameNote: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          updatedBy: body.signer,
        },
      }),
    });
  });

  return {
    getMainnetRpcCalls: () => mainnetRpcCalls,
    getSignedMetadataPosts: () => signedMetadataPosts,
  };
}

test("toggles Practice Mode <-> Live Mode with disclosure banner, Wallet Standard picker, switch/disconnect, and clean Practice restoration", async ({
  page,
}) => {
  const fixtures = await buildLiveModeFixtures();
  await installMockWalletStandardWallets(page, [fixtures.phantom, fixtures.solflare]);
  const { getMainnetRpcCalls } = await stubNetworks(page, fixtures);

  await page.goto("/");

  // 1. Starts in Practice Mode with Devnet burner mUSDC balance
  await expect(page.getByRole("heading", { name: "Cue-Sports Main Board" })).toBeVisible();
  await expect(page.getByText("$100.00 mUSDC")).toBeVisible();
  await expect(
    page.getByText("Live Mode — Unaudited Software ($10 USDC Cap)"),
  ).toHaveCount(0);

  // 2. Toggle to Live Mode -> switches to Mainnet RPC, clears burner UI, shows disclosure banner + Connect Wallet
  await page.getByRole("radiogroup", { name: "Mode" }).getByRole("radio", { name: "Live" }).click();
  await expect(
    page.getByText("Live Mode — Unaudited Software ($10 USDC Cap)"),
  ).toBeVisible();
  await expect(page.getByText("$100.00 mUSDC")).toHaveCount(0);
  await expect(
    page.getByRole("navigation").getByRole("button", { name: "Connect Wallet" }),
  ).toBeVisible();
  await expect(
    page.getByText("Ronnie O'Sullivan vs Judd Trump", { exact: true }),
  ).toBeVisible();
  expect(getMainnetRpcCalls()).toBeGreaterThan(0);

  // 3. Open Wallet Standard picker modal and connect Phantom
  await page.getByRole("navigation").getByRole("button", { name: "Connect Wallet" }).click();
  await expect(page.getByRole("heading", { name: "Connect a Solana Wallet" })).toBeVisible();
  await expect(page.getByText("Phantom", { exact: true })).toBeVisible();
  await expect(page.getByText("Solflare", { exact: true })).toBeVisible();

  await page.getByText("Phantom", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "Connect a Solana Wallet" })).toHaveCount(0);
  await expect(
    page.getByRole("navigation").getByText("$25.00 USDC", { exact: true }),
  ).toBeVisible();
  const phantomNavBtn = page
    .getByRole("navigation")
    .getByRole("button", { name: `Phantom · ${formatShortKey(fixtures.phantom.address)}` });
  await expect(phantomNavBtn).toBeVisible();

  // 4. Re-open modal, verify signMessage readiness, and switch to Solflare
  await phantomNavBtn.click();
  await expect(page.getByRole("heading", { name: "Live Mode Wallet" })).toBeVisible();
  await expect(page.getByText("Resolver Scoring Ready")).toBeVisible();
  await page.getByText("Solflare", { exact: true }).click();
  const solflareNavBtn = page
    .getByRole("navigation")
    .getByRole("button", { name: `Solflare · ${formatShortKey(fixtures.solflare.address)}` });
  await expect(solflareNavBtn).toBeVisible();

  // 5. Disconnect cleanly
  await solflareNavBtn.click();
  await page.getByRole("button", { name: "Disconnect Wallet" }).click();
  await expect(
    page.getByRole("navigation").getByRole("button", { name: "Connect Wallet" }),
  ).toBeVisible();

  // 6. Switch back to Practice Mode -> restores Devnet burner without stale Mainnet state
  await page.getByRole("radiogroup", { name: "Mode" }).getByRole("radio", { name: "Practice" }).click();
  await expect(
    page.getByText("Live Mode — Unaudited Software ($10 USDC Cap)"),
  ).toHaveCount(0);
  await expect(page.getByText("$100.00 mUSDC")).toBeVisible();
  await expect(page.getByText("$25.00 USDC")).toHaveCount(0);
});

test("rejects >$10 USDC on Opening Stakes and Live Trades before wallet signing and supports Mainnet Resolver signMessage", async ({
  page,
}) => {
  const fixtures = await buildLiveModeFixtures();
  await installMockWalletStandardWallets(page, [fixtures.phantom]);
  const { getSignedMetadataPosts } = await stubNetworks(page, fixtures);

  // 1. Open Mainnet Opening Stakes Rail
  await page.goto(`/rail/${fixtures.mainnetOpeningVaultPda}`);
  await page.getByRole("radiogroup", { name: "Mode" }).getByRole("radio", { name: "Live" }).click();
  await expect(
    page.getByText("Live Mode — Unaudited Software ($10 USDC Cap)"),
  ).toBeVisible();

  // Connect Phantom (also the Rail's Resolver)
  await page.getByRole("navigation").getByRole("button", { name: "Connect Wallet" }).click();
  await page.getByText("Phantom", { exact: true }).click();
  await expect(
    page.getByRole("navigation").getByText("$25.00 USDC", { exact: true }),
  ).toBeVisible();

  // Enter $15 into Opening Stake (> $10 cap) and submit -> rejected before wallet signature prompt
  const openingInput = page.getByLabel("Opening Stake Amount (USDC)");
  await openingInput.fill("15");
  await expect(
    page.getByText("Live Mode caps each Opening Stake at $10 USDC.").first(),
  ).toBeVisible();
  await page.getByRole("button", { name: /Lock Opening Stake on Ronnie O'Sullivan/ }).click();
  await expect(page.getByText("Action failed")).toBeVisible();

  let walletCalls = await page.evaluate(
    () =>
      (
        window as unknown as {
          __mockWalletCalls: { signTransaction: number; signMessage: number };
        }
      ).__mockWalletCalls,
  );
  expect(walletCalls.signTransaction).toBe(0);

  // Mainnet Verified Resolver updates live frame score via Wallet Standard signMessage
  await page.getByRole("button", { name: "+1 Ronnie O'Sullivan" }).click();
  await expect(page.getByText("Updated frame score (+1 Ronnie O'Sullivan): 1–0.")).toBeVisible();
  walletCalls = await page.evaluate(
    () =>
      (
        window as unknown as {
          __mockWalletCalls: { signTransaction: number; signMessage: number };
        }
      ).__mockWalletCalls,
  );
  expect(walletCalls.signMessage).toBeGreaterThanOrEqual(1);
  expect(getSignedMetadataPosts()).toBeGreaterThanOrEqual(1);

  // 2. Open Mainnet Live Trading Rail in Live Mode (persists across nav) and verify $10 Buy cap rejection
  await page.goto(`/rail/${fixtures.mainnetLiveVaultPda}`);
  await expect(
    page.getByRole("radiogroup", { name: "Mode" }).getByRole("radio", { name: "Live" }),
  ).toBeChecked();
  await expect(
    page.getByRole("navigation").getByText("$25.00 USDC", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Phase 3 · Live Trading Active" })).toBeVisible();

  // Enter $15 into Live Trade Buy (> $10 cap) -> shows cap error & disables Buy before wallet prompt
  const buyInput = page.getByLabel("Buy Amount (USDC)");
  await buyInput.fill("15");
  await expect(page.getByText("Live Mode caps each Buy at $10 USDC.").first()).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Buy Fedor Gorst Outcome Shares" }),
  ).toBeDisabled();

  walletCalls = await page.evaluate(
    () =>
      (
        window as unknown as {
          __mockWalletCalls: { signTransaction: number; signMessage: number };
        }
      ).__mockWalletCalls,
  );
  expect(walletCalls.signTransaction).toBe(0);
});
