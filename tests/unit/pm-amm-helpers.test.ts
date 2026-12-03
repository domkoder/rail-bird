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

  it("quotes USDC swaps with 2% fee, Flip swaps with 0% fee, and rejects expired markets", () => {
    const market = makeMarket({
      reserveYes: 50_000_000,
      reserveNo: 50_000_000,
      lZero: 1_000_000,
      endTs: NOW + 3600,
      lastAccrualTs: NOW,
    });

    const buyYes = quoteSwap(market, "usdcToYes", 10_000_000, NOW);
    expect(buyYes.fee).toBe(200_000); // 2% of 10 USDC
    expect(buyYes.out).toBeGreaterThan(10_000_000);
    expect(minOutput(buyYes, 100)).toBe(Math.floor((buyYes.out * 9900) / 10000));

    const flip = quoteSwap(market, "yesToNo", 10_000_000, NOW);
    expect(flip.fee).toBe(0);
    expect(flip.out).toBeGreaterThan(0);

    expect(() => quoteSwap(market, "usdcToYes", 10_000_000, NOW + 7200)).toThrow(
      /resolved or expired/i,
    );
  });
});
