import { describe, expect, it } from "vitest";
import { BN } from "@anchor-lang/core";
import type { MarketAccount } from "@pm-amm/sdk";
import {
  buildLiveTradeQuote,
  estimateOutcomeShareCashOut,
} from "@/lib/live-trading";

function toI80F48(n: number): BN {
  return new BN((BigInt(Math.round(n)) << BigInt(48)).toString());
}

function makeMarket(
  overrides: Partial<{
    reserveYes: number;
    reserveNo: number;
    lZero: number;
    endTs: number;
    lastAccrualTs: number;
    resolved: boolean;
    winningSide: number;
  }> = {},
): MarketAccount {
  const now = 1_700_000_000;
  // Valid on-curve 50/50 reserves for lEff = 1_000_000 * sqrt(3600) = 60_000_000:
  // x = y = lEff * phi(0) ≈ 23_936_537
  return {
    reserveYes: toI80F48(overrides.reserveYes ?? 23_936_537),
    reserveNo: toI80F48(overrides.reserveNo ?? 23_936_537),
    lZero: toI80F48(overrides.lZero ?? 1_000_000),
    endTs: new BN(overrides.endTs ?? now + 3600),
    lastAccrualTs: new BN(overrides.lastAccrualTs ?? now),
    resolved: overrides.resolved ?? false,
    winningSide: overrides.winningSide ?? 0,
  } as unknown as MarketAccount;
}

describe("buildLiveTradeQuote", () => {
  const NOW = 1_700_000_000;

  it("quotes Buy (usdcToYes & usdcToNo) with 2% USDC fee, average price, and slippage floor", () => {
    const market = makeMarket();
    const res = buildLiveTradeQuote({
      market,
      mode: "buy",
      side: "yes",
      rawAmount: "10",
      slippageBps: 100,
      walletUsdcBalance: 50,
      userYesShares: 0,
      userNoShares: 0,
      isLiveMode: false,
      now: NOW,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.quote.direction).toBe("usdcToYes");
    expect(res.quote.feeBps).toBe(200);
    expect(res.quote.feeUsdc).toBeCloseTo(0.2, 6);
    expect(res.quote.estimatedOut).toBeGreaterThan(10);
    expect(res.quote.minOutMicro).toBe(
      Math.floor((res.quote.estimatedOutMicro * 9900) / 10_000),
    );
    expect(res.quote.avgPriceUsdcPerShare).toBeCloseTo(
      10 / res.quote.estimatedOut,
      5,
    );
    expect(res.quote.snapshotTradeSide).toBe("yes");
    expect(res.quote.snapshotTradeAmountUsdc).toBe(10);
  });

  it("quotes Sell / Cash Out (yesToUsdc & noToUsdc) with 2% USDC-leg fee and validates share balance", () => {
    const market = makeMarket();
    const tooMuch = buildLiveTradeQuote({
      market,
      mode: "sell",
      side: "yes",
      rawAmount: "20",
      slippageBps: 100,
      walletUsdcBalance: 0,
      userYesShares: 10,
      userNoShares: 0,
      isLiveMode: false,
      now: NOW,
    });
    expect(tooMuch.ok).toBe(false);

    const res = buildLiveTradeQuote({
      market,
      mode: "sell",
      side: "no",
      rawAmount: "10",
      slippageBps: 100,
      walletUsdcBalance: 0,
      userYesShares: 0,
      userNoShares: 12,
      isLiveMode: false,
      now: NOW,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.quote.direction).toBe("noToUsdc");
    expect(res.quote.feeBps).toBe(200);
    expect(res.quote.feeUsdc).toBeGreaterThan(0);
    expect(res.quote.estimatedOut).toBeGreaterThan(0);
    expect(res.quote.estimatedOut).toBeLessThan(5);
    expect(res.quote.avgPriceUsdcPerShare).toBeCloseTo(
      res.quote.estimatedOut / 10,
      5,
    );
    expect(res.quote.snapshotTradeSide).toBe("no");
  });

  it("quotes 0%-fee Flip Side (yesToNo & noToYes) with zero protocol fee", () => {
    const market = makeMarket();
    const flipToNo = buildLiveTradeQuote({
      market,
      mode: "flip",
      side: "yes", // flipping FROM yes TO no
      rawAmount: "8",
      slippageBps: 100,
      walletUsdcBalance: 0,
      userYesShares: 10,
      userNoShares: 0,
      isLiveMode: false,
      now: NOW,
    });
    expect(flipToNo.ok).toBe(true);
    if (!flipToNo.ok) return;
    expect(flipToNo.quote.direction).toBe("yesToNo");
    expect(flipToNo.quote.feeBps).toBe(0);
    expect(flipToNo.quote.feeUsdc).toBe(0);
    expect(flipToNo.quote.estimatedOut).toBeGreaterThan(0);
    expect(flipToNo.quote.snapshotTradeSide).toBe("flip_no");

    const flipToYes = buildLiveTradeQuote({
      market,
      mode: "flip",
      side: "no", // flipping FROM no TO yes
      rawAmount: "8",
      slippageBps: 100,
      walletUsdcBalance: 0,
      userYesShares: 0,
      userNoShares: 10,
      isLiveMode: false,
      now: NOW,
    });
    expect(flipToYes.ok).toBe(true);
    if (!flipToYes.ok) return;
    expect(flipToYes.quote.direction).toBe("noToYes");
    expect(flipToYes.quote.feeBps).toBe(0);
    expect(flipToYes.quote.feeUsdc).toBe(0);
    expect(flipToYes.quote.snapshotTradeSide).toBe("flip_yes");
  });

  it("quotes 1:1 paired share redemption (redeemPair) at 0% fee and caps at min(yes, no)", () => {
    const market = makeMarket();
    const overPair = buildLiveTradeQuote({
      market,
      mode: "redeem",
      side: "yes",
      rawAmount: "6",
      slippageBps: 100,
      walletUsdcBalance: 0,
      userYesShares: 10,
      userNoShares: 5,
      isLiveMode: false,
      now: NOW,
    });
    expect(overPair.ok).toBe(false);

    const valid = buildLiveTradeQuote({
      market,
      mode: "redeem",
      side: "yes",
      rawAmount: "5",
      slippageBps: 100,
      walletUsdcBalance: 0,
      userYesShares: 10,
      userNoShares: 5,
      isLiveMode: false,
      now: NOW,
    });
    expect(valid.ok).toBe(true);
    if (!valid.ok) return;
    expect(valid.quote.direction).toBeNull();
    expect(valid.quote.feeBps).toBe(0);
    expect(valid.quote.feeUsdc).toBe(0);
    expect(valid.quote.estimatedOut).toBe(5);
    expect(valid.quote.minOut).toBe(5);
    expect(valid.quote.avgPriceUsdcPerShare).toBe(1);
  });

  it("enforces Live Mode $10 buy cap and rejects expired markets", () => {
    const market = makeMarket();
    const overCap = buildLiveTradeQuote({
      market,
      mode: "buy",
      side: "yes",
      rawAmount: "15",
      slippageBps: 100,
      walletUsdcBalance: 100,
      userYesShares: 0,
      userNoShares: 0,
      isLiveMode: true,
      now: NOW,
    });
    expect(overCap.ok).toBe(false);

    const expired = buildLiveTradeQuote({
      market,
      mode: "buy",
      side: "yes",
      rawAmount: "5",
      slippageBps: 100,
      walletUsdcBalance: 100,
      userYesShares: 0,
      userNoShares: 0,
      isLiveMode: false,
      now: NOW + 7200,
    });
    expect(expired.ok).toBe(false);
  });
});

describe("estimateOutcomeShareCashOut", () => {
  const NOW = 1_700_000_000;

  it("computes live cash-out estimates via pm-AMM sell quotes and redeemable pairs", () => {
    const market = makeMarket();
    const val = estimateOutcomeShareCashOut(market, 12, 5, NOW);

    expect(val.yesCashOutUsdc).toBeGreaterThan(0);
    expect(val.yesCashOutUsdc).toBeLessThan(6);
    expect(val.noCashOutUsdc).toBeGreaterThan(0);
    expect(val.noCashOutUsdc).toBeLessThan(2.5);
    expect(val.totalCashOutUsdc).toBeCloseTo(
      val.yesCashOutUsdc + val.noCashOutUsdc,
      6,
    );
    expect(val.redeemablePairs).toBe(5);
    expect(val.canRedeemPairs).toBe(true);
  });

  it("values winning shares 1:1 and losing shares at $0 when resolved", () => {
    const resolvedYes = makeMarket({ resolved: true, winningSide: 1 });
    const val = estimateOutcomeShareCashOut(resolvedYes, 12, 5, NOW);
    expect(val.yesCashOutUsdc).toBe(12);
    expect(val.noCashOutUsdc).toBe(0);
    expect(val.totalCashOutUsdc).toBe(12);
  });
});
