import { describe, expect, it } from "vitest";
import { BN } from "@anchor-lang/core";
import type { MarketAccount } from "@pm-amm/sdk";
import {
  deriveRailOdds,
  marketState,
  minOutput,
  quoteSwap,
} from "@/lib/pm-amm-helpers";

function toI80F48(n: number): BN {
  return new BN((BigInt(Math.round(n)) << BigInt(48)).toString());
}

function makeMarket(overrides: Partial<{
  reserveYes: number;
  reserveNo: number;
  lZero: number;
  endTs: number;
  lastAccrualTs: number;
  resolved: boolean;
  winningSide: number;
}> = {}): MarketAccount {
  const now = 1_700_000_000;
  return {
    reserveYes: toI80F48(overrides.reserveYes ?? 50_000_000),
    reserveNo: toI80F48(overrides.reserveNo ?? 50_000_000),
    lZero: toI80F48(overrides.lZero ?? 1_000_000),
    endTs: new BN(overrides.endTs ?? now + 3600),
    lastAccrualTs: new BN(overrides.lastAccrualTs ?? now),
    resolved: overrides.resolved ?? false,
    winningSide: overrides.winningSide ?? 0,
  } as unknown as MarketAccount;
}

describe("Live pool price derivation (pm-AMM)", () => {
  const NOW = 1_700_000_000;

  it("derives 50% price when YES and NO reserves are equal", () => {
    const market = makeMarket({ reserveYes: 50_000_000, reserveNo: 50_000_000 });
    const state = marketState(market, NOW);

    expect(state.price).toBeCloseTo(0.5, 5);
    expect(state.expired).toBe(false);
    expect(state.resolved).toBe(false);
    expect(state.winner).toBeNull();
    expect(state.secondsLeft).toBe(3600);
  });

  it("derives higher YES price when NO reserves exceed YES reserves", () => {
    // lEff = 1_000_000 * sqrt(3600) = 60_000_000
    // (y - x) / lEff = (80M - 20M) / 60M = +1.0 => Phi(1.0) ≈ 0.84134
    const market = makeMarket({
      reserveYes: 20_000_000,
      reserveNo: 80_000_000,
      lZero: 1_000_000,
      endTs: NOW + 3600,
      lastAccrualTs: NOW,
    });
    const state = marketState(market, NOW);

    expect(state.price).toBeCloseTo(0.84134, 4);
  });

  it("returns 1.0 when Player A (YES) wins and 0.0 when Player B (NO) wins", () => {
    const yesWin = marketState(makeMarket({ resolved: true, winningSide: 1 }), NOW);
    const noWin = marketState(makeMarket({ resolved: true, winningSide: 2 }), NOW);

    expect(yesWin.price).toBe(1);
    expect(yesWin.winner).toBe("yes");
    expect(noWin.price).toBe(0);
    expect(noWin.winner).toBe("no");
  });

  it("derives live pool odds for launched Rails instead of stale Opening Stake ratios", () => {
    const market = makeMarket({
      reserveYes: 20_000_000,
      reserveNo: 80_000_000,
      lZero: 1_000_000,
      endTs: NOW + 3600,
      lastAccrualTs: NOW,
    });
    // Opening Stakes were 50/50, but live pool shifted to ~84% YES
    const odds = deriveRailOdds(
      { launched: true, yesTotal: new BN(50_000_000), noTotal: new BN(50_000_000) },
      market,
      NOW,
    );

    expect(odds.source).toBe("live-pool");
    expect(odds.yesPct).toBe(84);
    expect(odds.noPct).toBe(16);
  });

  it("falls back to Opening Stake ratios for pre-match Rails and 50/50 when empty", () => {
    const preMatch = deriveRailOdds(
      { launched: false, yesTotal: new BN(75_000_000), noTotal: new BN(25_000_000) },
      null,
      NOW,
    );
    expect(preMatch).toMatchObject({ source: "opening-stakes", yesPct: 75, noPct: 25 });

    const empty = deriveRailOdds(
      { launched: false, yesTotal: new BN(0), noTotal: new BN(0) },
      null,
      NOW,
    );
    expect(empty).toMatchObject({ source: "opening-stakes", yesPct: 50, noPct: 50 });
  });

  it("quotes all six swap directions with 2% USDC-leg fees, 0%-fee Flips, slippage floor, and rejects expired/resolved markets", () => {
    // Valid on-curve 50/50 reserves for lEff = 1_000_000 * sqrt(3600) = 60_000_000:
    // x = y = lEff * phi(0) ≈ 23_936_537
    const market = makeMarket({
      reserveYes: 23_936_537,
      reserveNo: 23_936_537,
      lZero: 1_000_000,
      endTs: NOW + 3600,
      lastAccrualTs: NOW,
    });

    // 1. Buy Player A (usdcToYes): 2% fee on USDC input
    const buyYes = quoteSwap(market, "usdcToYes", 10_000_000, NOW);
    expect(buyYes.fee).toBe(200_000); // 2% of 10 USDC
    expect(buyYes.out).toBeGreaterThan(10_000_000);
    expect(buyYes.avgPrice).toBeCloseTo(buyYes.out / 10_000_000, 6);
    expect(minOutput(buyYes, 100)).toBe(Math.floor((buyYes.out * 9900) / 10000));
    expect(minOutput(buyYes, 50)).toBe(Math.floor((buyYes.out * 9950) / 10000));

    // 2. Buy Player B (usdcToNo): symmetric at 50/50 reserves, 2% fee on USDC input
    const buyNo = quoteSwap(market, "usdcToNo", 10_000_000, NOW);
    expect(buyNo.fee).toBe(200_000);
    expect(buyNo.out).toBe(buyYes.out);

    // 3. Sell / Cash Out Player A (yesToUsdc): 2% fee on gross USDC output
    const sellYes = quoteSwap(market, "yesToUsdc", 10_000_000, NOW);
    expect(sellYes.out).toBeGreaterThan(0);
    expect(sellYes.out).toBeLessThan(5_000_000); // 10 shares at ~0.50 minus curve impact & 2% fee
    expect(sellYes.fee).toBeGreaterThan(0);
    expect(sellYes.fee).toBe(Math.floor(((sellYes.out + sellYes.fee) * 200) / 10_000));
    expect(minOutput(sellYes, 100)).toBe(Math.floor((sellYes.out * 9900) / 10000));

    // 4. Sell / Cash Out Player B (noToUsdc): symmetric at 50/50 reserves
    const sellNo = quoteSwap(market, "noToUsdc", 10_000_000, NOW);
    expect(sellNo.fee).toBe(sellYes.fee);
    expect(sellNo.out).toBe(sellYes.out);

    // 5. 0%-fee Flip Side A -> B (yesToNo)
    const flipYesToNo = quoteSwap(market, "yesToNo", 10_000_000, NOW);
    expect(flipYesToNo.fee).toBe(0);
    expect(flipYesToNo.out).toBeGreaterThan(0);
    expect(flipYesToNo.out).toBeLessThan(10_000_000); // curve price impact on 50/50 pool
    expect(minOutput(flipYesToNo, 100)).toBe(Math.floor((flipYesToNo.out * 9900) / 10000));

    // 6. 0%-fee Flip Side B -> A (noToYes): symmetric at 50/50 reserves
    const flipNoToYes = quoteSwap(market, "noToYes", 10_000_000, NOW);
    expect(flipNoToYes.fee).toBe(0);
    expect(flipNoToYes.out).toBe(flipYesToNo.out);

    // Reject expired market
    expect(() => quoteSwap(market, "usdcToYes", 10_000_000, NOW + 7200)).toThrow(
      /resolved or expired/i,
    );

    // Reject resolved market
    const resolvedMarket = makeMarket({ resolved: true, winningSide: 1 });
    expect(() => quoteSwap(resolvedMarket, "yesToNo", 10_000_000, NOW)).toThrow(
      /resolved or expired/i,
    );
  });
});
