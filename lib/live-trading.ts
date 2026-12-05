import type { MarketAccount, Side, SwapDirection } from "@pm-amm/sdk";
import type { OddsSnapshotTradeSide } from "./enrichment";
import { marketState, minOutput, quoteSwap } from "./pm-amm-helpers";
import { LIVE_MODE_MAX_STAKE_USDC } from "./rail-lifecycle";

export const MICRO_USDC = 1_000_000;
export const SWAP_FEE_BPS = 200; // 2% on USDC legs; 0% on Flip & Redeem Pair
export const DEFAULT_SLIPPAGE_BPS = 100; // 1.0%
export const SLIPPAGE_PRESETS_BPS = [50, 100, 200] as const;
const BALANCE_EPSILON = 1e-6;

export type LiveTradeMode = "buy" | "sell" | "flip" | "redeem";

export interface LiveTradeQuoteInput {
  market: MarketAccount;
  mode: LiveTradeMode;
  side: Side;
  rawAmount: string;
  slippageBps?: number;
  walletUsdcBalance: number;
  userYesShares: number;
  userNoShares: number;
  isLiveMode: boolean;
  maxStakeUsdc?: number;
  now?: number;
}

export interface LiveTradeQuote {
  mode: LiveTradeMode;
  direction: SwapDirection | null;
  amountIn: number;
  amountInMicro: number;
  estimatedOut: number;
  estimatedOutMicro: number;
  minOut: number;
  minOutMicro: number;
  feeUsdc: number;
  feeBps: number;
  avgPriceUsdcPerShare: number | null;
  exchangeRate: number;
  snapshotTradeSide: OddsSnapshotTradeSide | null;
  snapshotTradeAmountUsdc: number;
}

export type LiveTradeQuoteResult =
  | { ok: true; quote: LiveTradeQuote }
  | { ok: false; error: string };

export interface OutcomeShareValuation {
  yesCashOutUsdc: number;
  noCashOutUsdc: number;
  totalCashOutUsdc: number;
  redeemablePairs: number;
  canRedeemPairs: boolean;
}

export function resolveSwapDirection(mode: Exclude<LiveTradeMode, "redeem">, side: Side): SwapDirection {
  if (mode === "buy") {
    return side === "yes" ? "usdcToYes" : "usdcToNo";
  }
  if (mode === "sell") {
    return side === "yes" ? "yesToUsdc" : "noToUsdc";
  }
  // flip: side is the source share being flipped to the opposite player
  return side === "yes" ? "yesToNo" : "noToYes";
}

function floorMicro(amount: number): number {
  return Math.floor(Math.max(0, amount) * MICRO_USDC);
}

export function buildLiveTradeQuote(input: LiveTradeQuoteInput): LiveTradeQuoteResult {
  const now = input.now ?? Math.floor(Date.now() / 1000);
  const slippageBps = input.slippageBps ?? DEFAULT_SLIPPAGE_BPS;
  const trimmed = input.rawAmount.trim();

  if (!trimmed) {
    return { ok: false, error: "Enter an amount to quote." };
  }

  const amountIn = Number(trimmed);
  if (!Number.isFinite(amountIn) || amountIn <= 0) {
    return { ok: false, error: "Amount must be a positive number." };
  }

  const amountInMicro = floorMicro(amountIn);
  if (amountInMicro <= 0) {
    return { ok: false, error: "Amount is too small." };
  }

  const state = marketState(input.market, now);

  if (input.mode === "redeem") {
    const redeemablePairs = Math.min(input.userYesShares, input.userNoShares);
    if (redeemablePairs <= 0) {
      return {
        ok: false,
        error: "You need Outcome Shares on both players to redeem a pair 1:1.",
      };
    }
    if (amountIn > redeemablePairs + BALANCE_EPSILON) {
      return {
        ok: false,
        error: `Amount exceeds your ${redeemablePairs.toFixed(2)} redeemable share pairs.`,
      };
    }
    const cappedMicro = Math.min(amountInMicro, floorMicro(redeemablePairs));
    const cappedHuman = cappedMicro / MICRO_USDC;
    return {
      ok: true,
      quote: {
        mode: "redeem",
        direction: null,
        amountIn: cappedHuman,
        amountInMicro: cappedMicro,
        estimatedOut: cappedHuman,
        estimatedOutMicro: cappedMicro,
        minOut: cappedHuman,
        minOutMicro: cappedMicro,
        feeUsdc: 0,
        feeBps: 0,
        avgPriceUsdcPerShare: 1,
        exchangeRate: 1,
        snapshotTradeSide: null,
        snapshotTradeAmountUsdc: cappedHuman,
      },
    };
  }

  if (state.resolved || state.expired) {
    return {
      ok: false,
      error: "Live Trading is closed because this Match window has expired or resolved.",
    };
  }

  if (input.mode === "buy") {
    const maxCap = input.maxStakeUsdc ?? LIVE_MODE_MAX_STAKE_USDC;
    if (input.isLiveMode && amountIn > maxCap) {
      return {
        ok: false,
        error: `Live Mode caps each Buy at $${maxCap} USDC.`,
      };
    }
    if (amountIn > input.walletUsdcBalance + BALANCE_EPSILON) {
      return { ok: false, error: "Insufficient wallet balance for this Buy." };
    }
  } else {
    const availableShares = input.side === "yes" ? input.userYesShares : input.userNoShares;
    if (availableShares <= 0) {
      return {
        ok: false,
        error: "You do not hold any Outcome Shares on this player.",
      };
    }
    if (amountIn > availableShares + BALANCE_EPSILON) {
      return {
        ok: false,
        error: `Insufficient Outcome Shares (available: ${availableShares.toFixed(2)}).`,
      };
    }
  }

  const direction = resolveSwapDirection(input.mode, input.side);
  const rawQuote = quoteSwap(input.market, direction, amountInMicro, now);
  if (rawQuote.out <= 0) {
    return {
      ok: false,
      error: "Trade size produces zero output at current live liquidity.",
    };
  }

  const minOutMicro = Math.max(1, minOutput(rawQuote, slippageBps));
  const estimatedOut = rawQuote.out / MICRO_USDC;
  const minOut = minOutMicro / MICRO_USDC;
  const feeUsdc = rawQuote.fee / MICRO_USDC;
  const feeBps = input.mode === "flip" ? 0 : SWAP_FEE_BPS;

  let avgPriceUsdcPerShare: number | null = null;
  if (input.mode === "buy") {
    avgPriceUsdcPerShare = estimatedOut > 0 ? amountIn / estimatedOut : null;
  } else if (input.mode === "sell") {
    avgPriceUsdcPerShare = amountIn > 0 ? estimatedOut / amountIn : null;
  }

  let snapshotTradeSide: OddsSnapshotTradeSide;
  let snapshotTradeAmountUsdc: number;
  if (input.mode === "buy") {
    snapshotTradeSide = input.side;
    snapshotTradeAmountUsdc = amountIn;
  } else if (input.mode === "sell") {
    snapshotTradeSide = input.side;
    snapshotTradeAmountUsdc = estimatedOut;
  } else {
    // flip FROM yes -> flip_no (moving into NO); flip FROM no -> flip_yes (moving into YES)
    snapshotTradeSide = input.side === "yes" ? "flip_no" : "flip_yes";
    const sourcePrice = input.side === "yes" ? state.price : 1 - state.price;
    snapshotTradeAmountUsdc = Math.max(0, amountIn * sourcePrice);
  }

  return {
    ok: true,
    quote: {
      mode: input.mode,
      direction,
      amountIn,
      amountInMicro,
      estimatedOut,
      estimatedOutMicro: rawQuote.out,
      minOut,
      minOutMicro,
      feeUsdc,
      feeBps,
      avgPriceUsdcPerShare,
      exchangeRate: amountIn > 0 ? estimatedOut / amountIn : 0,
      snapshotTradeSide,
      snapshotTradeAmountUsdc,
    },
  };
}

export function estimateOutcomeShareCashOut(
  market: MarketAccount | null,
  yesShares: number,
  noShares: number,
  now = Math.floor(Date.now() / 1000),
): OutcomeShareValuation {
  const safeYes = Math.max(0, yesShares);
  const safeNo = Math.max(0, noShares);
  const redeemablePairs = floorMicro(Math.min(safeYes, safeNo)) / MICRO_USDC;

  if (!market) {
    return {
      yesCashOutUsdc: 0,
      noCashOutUsdc: 0,
      totalCashOutUsdc: 0,
      redeemablePairs,
      canRedeemPairs: redeemablePairs > 0,
    };
  }

  const state = marketState(market, now);
  if (state.resolved) {
    const yesCashOutUsdc = state.winner === "yes" ? safeYes : 0;
    const noCashOutUsdc = state.winner === "no" ? safeNo : 0;
    return {
      yesCashOutUsdc,
      noCashOutUsdc,
      totalCashOutUsdc: yesCashOutUsdc + noCashOutUsdc,
      redeemablePairs,
      canRedeemPairs: redeemablePairs > 0,
    };
  }

  if (state.expired) {
    const yesCashOutUsdc = safeYes * state.price;
    const noCashOutUsdc = safeNo * (1 - state.price);
    return {
      yesCashOutUsdc,
      noCashOutUsdc,
      totalCashOutUsdc: yesCashOutUsdc + noCashOutUsdc,
      redeemablePairs,
      canRedeemPairs: redeemablePairs > 0,
    };
  }

  let yesCashOutUsdc = 0;
  let noCashOutUsdc = 0;

  const yesMicro = floorMicro(safeYes);
  if (yesMicro > 0) {
    yesCashOutUsdc = quoteSwap(market, "yesToUsdc", yesMicro, now).out / MICRO_USDC;
  }

  const noMicro = floorMicro(safeNo);
  if (noMicro > 0) {
    noCashOutUsdc = quoteSwap(market, "noToUsdc", noMicro, now).out / MICRO_USDC;
  }

  return {
    yesCashOutUsdc,
    noCashOutUsdc,
    totalCashOutUsdc: yesCashOutUsdc + noCashOutUsdc,
    redeemablePairs,
    canRedeemPairs: redeemablePairs > 0,
  };
}
