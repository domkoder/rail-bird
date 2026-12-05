export type SolscanCluster = "devnet" | "mainnet-beta";

export const MIN_OPENING_STAKE_USDC = 1;
export const DEFAULT_LIVE_MODE_MAX_STAKE_USDC = 10;

export function resolveLiveModeMaxStakeUsdc(raw?: string): number {
  if (!raw) return DEFAULT_LIVE_MODE_MAX_STAKE_USDC;
  const parsed = Number(raw.trim());
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_LIVE_MODE_MAX_STAKE_USDC;
  }
  return parsed;
}

export const LIVE_MODE_MAX_STAKE_USDC = resolveLiveModeMaxStakeUsdc(
  process.env.NEXT_PUBLIC_LIVE_MODE_MAX_STAKE_USDC,
);

export function getLiveModeQuickAmounts(maxCap = LIVE_MODE_MAX_STAKE_USDC): number[] {
  const candidates = [2, 5, maxCap].filter((amt) => amt > 0 && amt <= maxCap);
  return Array.from(new Set(candidates)).sort((a, b) => a - b);
}
/** On-chain pm-AMM requires at least 5 minutes remaining when launchBetVault creates the live market. */
export const MIN_LAUNCH_REMAINING_SECS = 300;

export type RailPhaseKey =
  | "opening-stakes"
  | "ready-to-launch"
  | "refunding"
  | "live-trading"
  | "awaiting-resolution"
  | "awaiting-settlement"
  | "settled"
  | "voided";

export interface RailLifecycleStateInput {
  authority: string;
  resolver: string;
  commitEndTs: number;
  marketEndTs: number;
  voidGraceSecs: number;
  yesTotalUsdc: number;
  noTotalUsdc: number;
  minTotalUsdc: number;
  launched: boolean;
  settled: boolean;
  voided: boolean;
  refunding: boolean;
  winningSide: number;
  payoutPoolUsdc: number;
  allowlist: string[];
  marketResolved: boolean;
  marketWinningSide: number;
  userYesStakeUsdc: number;
  userNoStakeUsdc: number;
  userYesSharesUsdc: number;
  userNoSharesUsdc: number;
  walletPubkey: string | null;
  now: number;
}

export interface RailActionEligibility {
  phase: RailPhaseKey;
  phaseLabel: string;
  phaseTone: "positive" | "warning" | "negative" | "neutral";
  totalPotUsdc: number;
  minPotMet: boolean;
  hasValidTwoSidedOdds: boolean;
  isAuthority: boolean;
  isResolver: boolean;
  isAllowlisted: boolean;
  voidOpensAtTs: number;
  canCommitOpeningStake: boolean;
  commitDisabledReason: string | null;
  canLaunch: boolean;
  launchDisabledReason: string | null;
  isRefundPhase: boolean;
  canRefundOpeningStake: boolean;
  canResolve: boolean;
  canSettle: boolean;
  canVoid: boolean;
  canClaimOpeningStake: boolean;
  hasOpeningStakePayout: boolean;
  openingStakeClaimEstimateUsdc: number;
  canClaimOutcomeShares: boolean;
  winningOutcomeSharesUsdc: number;
  effectiveWinningSide: number;
}

export function deriveRailActions(input: RailLifecycleStateInput): RailActionEligibility {
  const totalPotUsdc = input.yesTotalUsdc + input.noTotalUsdc;
  const minPotMet = totalPotUsdc >= input.minTotalUsdc;

  const yesBps =
    totalPotUsdc > 0 ? Math.floor((input.yesTotalUsdc * 10_000) / totalPotUsdc) : 0;
  const hasValidTwoSidedOdds =
    input.yesTotalUsdc > 0 &&
    input.noTotalUsdc > 0 &&
    yesBps >= 100 &&
    yesBps <= 9900;

  const isAuthority = Boolean(input.walletPubkey && input.walletPubkey === input.authority);
  const isResolver = Boolean(input.walletPubkey && input.walletPubkey === input.resolver);
  const isAllowlisted =
    input.allowlist.length === 0 ||
    Boolean(input.walletPubkey && input.allowlist.includes(input.walletPubkey));

  const voidOpensAtTs = input.marketEndTs + input.voidGraceSecs;
  const userTotalStakeUsdc = input.userYesStakeUsdc + input.userNoStakeUsdc;
  const effectiveWinningSide =
    input.winningSide > 0 ? input.winningSide : input.marketWinningSide;

  let phase: RailPhaseKey;
  let phaseLabel: string;
  let phaseTone: "positive" | "warning" | "negative" | "neutral";

  if (input.voided) {
    phase = "voided";
    phaseLabel = "Voided";
    phaseTone = "negative";
  } else if (input.settled) {
    phase = "settled";
    phaseLabel = "Settled";
    phaseTone = "positive";
  } else if (input.refunding) {
    phase = "refunding";
    phaseLabel = "Refunding Opening Stakes";
    phaseTone = "negative";
  } else if (input.launched) {
    if (input.marketResolved) {
      phase = "awaiting-settlement";
      phaseLabel = "Awaiting Pool Settlement";
      phaseTone = "warning";
    } else if (input.now >= input.marketEndTs) {
      phase = "awaiting-resolution";
      phaseLabel = "Awaiting Resolution";
      phaseTone = "warning";
    } else {
      phase = "live-trading";
      phaseLabel = "Live Trading";
      phaseTone = "positive";
    }
  } else if (input.now < input.commitEndTs) {
    phase = "opening-stakes";
    phaseLabel = "Opening Stakes Open";
    phaseTone = "warning";
  } else if (input.now >= input.marketEndTs || !minPotMet || !hasValidTwoSidedOdds) {
    phase = "refunding";
    phaseLabel = "Refund Available";
    phaseTone = "negative";
  } else {
    phase = "ready-to-launch";
    phaseLabel = "Ready to Launch";
    phaseTone = "warning";
  }

  let commitDisabledReason: string | null = null;
  if (phase !== "opening-stakes") {
    commitDisabledReason = "Opening Stakes window is closed.";
  } else if (!input.walletPubkey) {
    commitDisabledReason = "Connect a wallet to place an Opening Stake.";
  } else if (!isAllowlisted) {
    commitDisabledReason = "Your wallet is not on this Rail's allowlist.";
  }
  const canCommitOpeningStake = commitDisabledReason === null;

  let launchDisabledReason: string | null = null;
  if (input.launched) {
    launchDisabledReason = "Live Trading has already launched.";
  } else if (input.voided || input.settled || input.refunding) {
    launchDisabledReason = "This Rail cannot be launched.";
  } else if (input.now < input.commitEndTs) {
    launchDisabledReason = "Opening Stakes window has not closed yet.";
  } else if (input.now >= input.marketEndTs) {
    launchDisabledReason = "Match window has already expired.";
  } else if (input.marketEndTs - input.now < MIN_LAUNCH_REMAINING_SECS) {
    launchDisabledReason =
      "Less than 5 minutes remain in the Match window — Solana requires at least 5 minutes to launch Live Trading. Wait for expiry to refund Opening Stakes.";
  } else if (!minPotMet) {
    launchDisabledReason = "Minimum pot was not met.";
  } else if (!hasValidTwoSidedOdds) {
    launchDisabledReason = "Opening Stakes are required on both players (odds between 1% and 99%).";
  } else if (!isAuthority && !isResolver) {
    launchDisabledReason = "Only the Rail creator or Resolver can launch Live Trading.";
  }
  const canLaunch = launchDisabledReason === null;

  const isRefundPhase = phase === "refunding";
  const canRefundOpeningStake = isRefundPhase && userTotalStakeUsdc > 0 && Boolean(input.walletPubkey);

  const canResolve =
    input.launched &&
    !input.settled &&
    !input.voided &&
    !input.marketResolved &&
    input.now >= input.marketEndTs &&
    isResolver;

  const canSettle =
    input.launched &&
    !input.settled &&
    !input.voided &&
    input.marketResolved &&
    Boolean(input.walletPubkey);

  const canVoid =
    input.launched &&
    !input.settled &&
    !input.voided &&
    !input.marketResolved &&
    input.now >= voidOpensAtTs &&
    Boolean(input.walletPubkey);

  const canClaimOpeningStake =
    (input.settled || input.voided) &&
    userTotalStakeUsdc > 0 &&
    Boolean(input.walletPubkey);

  let openingStakeClaimEstimateUsdc = 0;
  if (input.voided && userTotalStakeUsdc > 0 && totalPotUsdc > 0) {
    const pool = input.payoutPoolUsdc > 0 ? input.payoutPoolUsdc : totalPotUsdc;
    openingStakeClaimEstimateUsdc = (pool * userTotalStakeUsdc) / totalPotUsdc;
  } else if (input.settled && userTotalStakeUsdc > 0) {
    const userWinningStake =
      effectiveWinningSide === 1
        ? input.userYesStakeUsdc
        : effectiveWinningSide === 2
          ? input.userNoStakeUsdc
          : 0;
    const winningSideTotal =
      effectiveWinningSide === 1
        ? input.yesTotalUsdc
        : effectiveWinningSide === 2
          ? input.noTotalUsdc
          : 0;
    if (userWinningStake > 0 && winningSideTotal > 0) {
      openingStakeClaimEstimateUsdc =
        (input.payoutPoolUsdc * userWinningStake) / winningSideTotal;
    }
  }

  const winningOutcomeSharesUsdc =
    effectiveWinningSide === 1
      ? input.userYesSharesUsdc
      : effectiveWinningSide === 2
        ? input.userNoSharesUsdc
        : 0;

  const canClaimOutcomeShares =
    input.launched &&
    input.marketResolved &&
    winningOutcomeSharesUsdc > 0 &&
    Boolean(input.walletPubkey);

  const hasOpeningStakePayout =
    canClaimOpeningStake && (input.voided || openingStakeClaimEstimateUsdc > 0);

  return {
    phase,
    phaseLabel,
    phaseTone,
    totalPotUsdc,
    minPotMet,
    hasValidTwoSidedOdds,
    isAuthority,
    isResolver,
    isAllowlisted,
    voidOpensAtTs,
    canCommitOpeningStake,
    commitDisabledReason,
    canLaunch,
    launchDisabledReason,
    isRefundPhase,
    canRefundOpeningStake,
    canResolve,
    canSettle,
    canVoid,
    canClaimOpeningStake,
    hasOpeningStakePayout,
    openingStakeClaimEstimateUsdc,
    canClaimOutcomeShares,
    winningOutcomeSharesUsdc,
    effectiveWinningSide,
  };
}

export type StakeValidationResult =
  | { ok: true; amountUsdc: number }
  | { ok: false; error: string };

export function validateOpeningStakeAmount(input: {
  rawAmount: string;
  walletUsdcBalance: number;
  isLiveMode: boolean;
  maxStakeUsdc?: number;
}): StakeValidationResult {
  const maxCap = input.maxStakeUsdc ?? LIVE_MODE_MAX_STAKE_USDC;
  const trimmed = input.rawAmount.trim();
  if (!trimmed) {
    return { ok: false, error: "Enter an Opening Stake amount." };
  }
  const amountUsdc = Number(trimmed);
  if (!Number.isFinite(amountUsdc) || amountUsdc <= 0) {
    return { ok: false, error: "Opening Stake must be a positive number." };
  }
  if (amountUsdc < MIN_OPENING_STAKE_USDC) {
    return {
      ok: false,
      error: `Minimum Opening Stake is $${MIN_OPENING_STAKE_USDC}.`,
    };
  }
  if (input.isLiveMode && amountUsdc > maxCap) {
    return {
      ok: false,
      error: `Live Mode caps each Opening Stake at $${maxCap} USDC.`,
    };
  }
  if (amountUsdc > input.walletUsdcBalance + 1e-9) {
    return {
      ok: false,
      error: "Insufficient balance for this Opening Stake.",
    };
  }
  return { ok: true, amountUsdc };
}

export interface RailShareLinks {
  railUrl: string;
  overlayUrl: string;
  solscanUrl: string;
}

export function buildRailShareLinks(input: {
  origin: string;
  pda: string;
  cluster: SolscanCluster;
}): RailShareLinks {
  const cleanOrigin = input.origin.replace(/\/+$/, "");
  const encodedPda = encodeURIComponent(input.pda);
  const solscanUrl =
    input.cluster === "mainnet-beta"
      ? `https://solscan.io/account/${encodedPda}`
      : `https://solscan.io/account/${encodedPda}?cluster=${encodeURIComponent(input.cluster)}`;
  return {
    railUrl: `${cleanOrigin}/rail/${encodedPda}`,
    overlayUrl:
      input.cluster === "mainnet-beta"
        ? `${cleanOrigin}/overlay/${encodedPda}?network=mainnet`
        : `${cleanOrigin}/overlay/${encodedPda}`,
    solscanUrl,
  };
}
