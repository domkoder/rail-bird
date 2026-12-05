import { describe, expect, it, vi } from "vitest";
import { BN } from "@anchor-lang/core";
import { Keypair, Transaction } from "@solana/web3.js";
import type { MarketAccount } from "@pm-amm/sdk";
import {
  DEFAULT_LIVE_MODE_MAX_STAKE_USDC,
  getLiveModeQuickAmounts,
  resolveLiveModeMaxStakeUsdc,
  validateOpeningStakeAmount,
} from "@/lib/rail-lifecycle";
import { buildLiveTradeQuote } from "@/lib/live-trading";
import {
  MAINNET_USDC_MINT_STR,
  PROGRAM_ID_STR,
  createWalletSigningClient,
} from "@/lib/solana-config";

function toI80F48(n: number): BN {
  return new BN((BigInt(Math.round(n)) << BigInt(48)).toString());
}

function makeLiveMarket(now = 1_700_000_000): MarketAccount {
  return {
    reserveYes: toI80F48(23_936_537),
    reserveNo: toI80F48(23_936_537),
    lZero: toI80F48(1_000_000),
    endTs: new BN(now + 3600),
    lastAccrualTs: new BN(now),
    resolved: false,
    winningSide: 0,
  } as unknown as MarketAccount;
}

describe("resolveLiveModeMaxStakeUsdc", () => {
  it("defaults to $10 when unset or invalid and parses valid positive overrides", () => {
    expect(DEFAULT_LIVE_MODE_MAX_STAKE_USDC).toBe(10);
    expect(resolveLiveModeMaxStakeUsdc(undefined)).toBe(10);
    expect(resolveLiveModeMaxStakeUsdc("")).toBe(10);
    expect(resolveLiveModeMaxStakeUsdc("abc")).toBe(10);
    expect(resolveLiveModeMaxStakeUsdc("0")).toBe(10);
    expect(resolveLiveModeMaxStakeUsdc("-5")).toBe(10);
    expect(resolveLiveModeMaxStakeUsdc("Infinity")).toBe(10);
    expect(resolveLiveModeMaxStakeUsdc("25")).toBe(25);
    expect(resolveLiveModeMaxStakeUsdc("5.5")).toBe(5.5);

    expect(getLiveModeQuickAmounts(10)).toEqual([2, 5, 10]);
    expect(getLiveModeQuickAmounts(5)).toEqual([2, 5]);
    expect(getLiveModeQuickAmounts(2)).toEqual([2]);
    expect(getLiveModeQuickAmounts(3)).toEqual([2, 3]);
  });
});

describe("Live Mode stake-cap validation", () => {
  const NOW = 1_700_000_000;

  it("enforces the configured per-action USDC cap on Opening Stakes before balance checks", () => {
    // Exact $10 default cap is allowed when funded
    expect(
      validateOpeningStakeAmount({
        rawAmount: "10",
        walletUsdcBalance: 10,
        isLiveMode: true,
      }),
    ).toEqual({ ok: true, amountUsdc: 10 });

    // $10.01 rejected for exceeding cap even when balance is $0
    const overDefault = validateOpeningStakeAmount({
      rawAmount: "10.01",
      walletUsdcBalance: 0,
      isLiveMode: true,
    });
    expect(overDefault.ok).toBe(false);
    if (!overDefault.ok) {
      expect(overDefault.error).toContain("$10");
    }

    // Custom configured cap ($25) allows $20 and rejects $26
    expect(
      validateOpeningStakeAmount({
        rawAmount: "20",
        walletUsdcBalance: 50,
        isLiveMode: true,
        maxStakeUsdc: 25,
      }),
    ).toEqual({ ok: true, amountUsdc: 20 });

    const overCustom = validateOpeningStakeAmount({
      rawAmount: "26",
      walletUsdcBalance: 50,
      isLiveMode: true,
      maxStakeUsdc: 25,
    });
    expect(overCustom.ok).toBe(false);
    if (!overCustom.ok) {
      expect(overCustom.error).toContain("$25");
    }

    // Practice Mode is not capped at $10
    expect(
      validateOpeningStakeAmount({
        rawAmount: "75",
        walletUsdcBalance: 100,
        isLiveMode: false,
      }),
    ).toEqual({ ok: true, amountUsdc: 75 });
  });

  it("enforces the configured per-action USDC cap on Live Trade buys without blocking exits", () => {
    const market = makeLiveMarket(NOW);

    // Exact $10 buy allowed in Live Mode
    const atCap = buildLiveTradeQuote({
      market,
      mode: "buy",
      side: "yes",
      rawAmount: "10",
      walletUsdcBalance: 10,
      userYesShares: 0,
      userNoShares: 0,
      isLiveMode: true,
      now: NOW,
    });
    expect(atCap.ok).toBe(true);

    // $10.01 buy rejected for cap even with $0 balance
    const overCap = buildLiveTradeQuote({
      market,
      mode: "buy",
      side: "no",
      rawAmount: "10.01",
      walletUsdcBalance: 0,
      userYesShares: 0,
      userNoShares: 0,
      isLiveMode: true,
      now: NOW,
    });
    expect(overCap.ok).toBe(false);
    if (!overCap.ok) {
      expect(overCap.error).toContain("$10");
    }

    // Custom configured cap ($15) allows $12 and rejects $16
    const withinCustom = buildLiveTradeQuote({
      market,
      mode: "buy",
      side: "yes",
      rawAmount: "12",
      walletUsdcBalance: 20,
      userYesShares: 0,
      userNoShares: 0,
      isLiveMode: true,
      maxStakeUsdc: 15,
      now: NOW,
    });
    expect(withinCustom.ok).toBe(true);

    const overCustom = buildLiveTradeQuote({
      market,
      mode: "buy",
      side: "yes",
      rawAmount: "16",
      walletUsdcBalance: 20,
      userYesShares: 0,
      userNoShares: 0,
      isLiveMode: true,
      maxStakeUsdc: 15,
      now: NOW,
    });
    expect(overCustom.ok).toBe(false);
    if (!overCustom.ok) {
      expect(overCustom.error).toContain("$15");
    }

    // Cash Out (sell) and Redeem Pair are NOT blocked by the buy cap so users can always exit
    const cashOutAboveCap = buildLiveTradeQuote({
      market,
      mode: "sell",
      side: "yes",
      rawAmount: "25",
      walletUsdcBalance: 0,
      userYesShares: 30,
      userNoShares: 0,
      isLiveMode: true,
      now: NOW,
    });
    expect(cashOutAboveCap.ok).toBe(true);

    const redeemAboveCap = buildLiveTradeQuote({
      market,
      mode: "redeem",
      side: "yes",
      rawAmount: "15",
      walletUsdcBalance: 0,
      userYesShares: 20,
      userNoShares: 20,
      isLiveMode: true,
      now: NOW,
    });
    expect(redeemAboveCap.ok).toBe(true);
  });
});

describe("createWalletSigningClient", () => {
  it("configures Mainnet RPC, program ID, USDC mint, and sequential signAllTransactions fallback", async () => {
    const signer = Keypair.generate();
    const signSpy = vi.fn();

    const client = createWalletSigningClient("mainnet", {
      publicKey: signer.publicKey,
      signTransaction: async (tx) => {
        signSpy(tx);
        return tx;
      },
    });

    expect(client.programId.toBase58()).toBe(PROGRAM_ID_STR);
    expect(client.collateralMint.toBase58()).toBe(MAINNET_USDC_MINT_STR);
    expect(client.connection.rpcEndpoint).toContain("/api/rpc/mainnet");

    const provider = client.program.provider as {
      wallet: {
        publicKey: { toBase58(): string };
        signAllTransactions: (txs: Transaction[]) => Promise<Transaction[]>;
      };
    };
    expect(provider.wallet.publicKey.toBase58()).toBe(signer.publicKey.toBase58());

    const tx1 = new Transaction();
    const tx2 = new Transaction();
    const signed = await provider.wallet.signAllTransactions([tx1, tx2]);
    expect(signed).toHaveLength(2);
    expect(signSpy).toHaveBeenCalledTimes(2);
  });
});
