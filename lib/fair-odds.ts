/**
 * Deterministic Score-Implied Fair Odds for head-to-head Race-to-N cue-sports Matches.
 * Assumes symmetric 50/50 per-frame win probability as a neutral mathematical benchmark
 * against the live pm-AMM Rail price.
 */

export type FairOddsStatus = "live" | "decided-a" | "decided-b";

export interface ScoreImpliedFairOdds {
  scoreA: number;
  scoreB: number;
  raceTarget: number;
  framesNeededA: number;
  framesNeededB: number;
  fairProbA: number;
  fairProbB: number;
  fairPctA: number;
  fairPctB: number;
  status: FairOddsStatus;
}

export type FairOddsFavoredSide = "yes" | "no" | "aligned";

export interface FairOddsEdge {
  fairProbA: number;
  poolProbA: number;
  /** Signed percentage-point difference: (fairProbA - poolProbA) * 100. */
  edgeAPctPoints: number;
  /** Absolute percentage-point magnitude. */
  edgeMagnitudePctPoints: number;
  /**
   * "yes" => Player A is undervalued by the pool vs Fair Odds.
   * "no"  => Player B is undervalued by the pool vs Fair Odds.
   * "aligned" => Within ±1.0 percentage point of Fair Odds.
   */
  favoredSide: FairOddsFavoredSide;
}

const ALIGNED_THRESHOLD_PCT_POINTS = 1.0;

/**
 * Parses standard RailBird race tags ("R10", "R7", "BO19") into a Race-to-N frame target.
 * Returns null if the format is not a recognized Race-to-N or Best-of-N tag.
 */
export function parseRaceTargetFromMatchRace(race: string | null | undefined): number | null {
  const trimmed = (race ?? "").trim().toUpperCase();
  const raceMatch = /^R(\d+)$/.exec(trimmed);
  if (raceMatch) {
    const n = Number.parseInt(raceMatch[1], 10);
    return n >= 1 && n <= 999 ? n : null;
  }
  const boMatch = /^BO(\d+)$/.exec(trimmed);
  if (boMatch) {
    const total = Number.parseInt(boMatch[1], 10);
    if (total < 1 || total > 1997) return null;
    return Math.floor(total / 2) + 1;
  }
  return null;
}

export function validateFrameScores(
  scoreA: number | null,
  scoreB: number | null,
  raceTarget: number | null,
): { ok: true } | { ok: false; error: string } {
  if ((scoreA === null) !== (scoreB === null)) {
    return { ok: false, error: "Both scoreA and scoreB must be provided together." };
  }
  if (scoreA === null || scoreB === null) {
    return { ok: true };
  }
  if (!Number.isInteger(scoreA) || !Number.isInteger(scoreB) || scoreA < 0 || scoreB < 0) {
    return { ok: false, error: "Frame scores must be non-negative integers." };
  }
  if (raceTarget !== null) {
    if (!Number.isInteger(raceTarget) || raceTarget < 1 || raceTarget > 999) {
      return { ok: false, error: "Race target must be an integer between 1 and 999." };
    }
    if (scoreA > raceTarget || scoreB > raceTarget) {
      return { ok: false, error: `Frame scores cannot exceed raceTarget (${raceTarget}).` };
    }
    if (scoreA === raceTarget && scoreB === raceTarget) {
      return { ok: false, error: "Both players cannot reach raceTarget simultaneously." };
    }
  }
  return { ok: true };
}

/**
 * Computes exact Race-to-N win probability for Player A given (scoreA, scoreB, raceTarget).
 * Returns null for out-of-bounds or invalid inputs.
 */
export function computeScoreImpliedFairOdds(
  scoreA: number,
  scoreB: number,
  raceTarget: number,
): ScoreImpliedFairOdds | null {
  if (!Number.isInteger(raceTarget) || raceTarget < 1 || raceTarget > 999) {
    return null;
  }
  if (!validateFrameScores(scoreA, scoreB, raceTarget).ok) {
    return null;
  }

  const framesNeededA = raceTarget - scoreA;
  const framesNeededB = raceTarget - scoreB;

  if (framesNeededA === 0) {
    return {
      scoreA,
      scoreB,
      raceTarget,
      framesNeededA: 0,
      framesNeededB,
      fairProbA: 1,
      fairProbB: 0,
      fairPctA: 100,
      fairPctB: 0,
      status: "decided-a",
    };
  }

  if (framesNeededB === 0) {
    return {
      scoreA,
      scoreB,
      raceTarget,
      framesNeededA,
      framesNeededB: 0,
      fairProbA: 0,
      fairProbB: 1,
      fairPctA: 0,
      fairPctB: 100,
      status: "decided-b",
    };
  }

  // Exact DP over remaining frames needed (a, b):
  // dp[i][j] = 0.5 * dp[i - 1][j] + 0.5 * dp[i][j - 1]
  // Using O(b) rolling array for numerical stability and zero overflow risk.
  const prev = new Float64Array(framesNeededB + 1);
  prev.fill(1); // dp[0][j] = 1 for j >= 1 (A needs 0 frames => A already won)
  prev[0] = 0;

  for (let i = 1; i <= framesNeededA; i++) {
    let left = 0; // dp[i][0] = 0 (B needs 0 frames => B already won)
    for (let j = 1; j <= framesNeededB; j++) {
      const next = 0.5 * prev[j] + 0.5 * left;
      prev[j] = next;
      left = next;
    }
  }

  const fairProbA = prev[framesNeededB];
  const fairProbB = 1 - fairProbA;
  const fairPctA = Math.round(fairProbA * 100);
  const fairPctB = 100 - fairPctA;

  return {
    scoreA,
    scoreB,
    raceTarget,
    framesNeededA,
    framesNeededB,
    fairProbA,
    fairProbB,
    fairPctA,
    fairPctB,
    status: "live",
  };
}

/**
 * Compares Score-Implied Fair Odds against the active Rail pool price for Player A.
 */
export function computeFairOddsEdge(fairProbA: number, poolProbA: number): FairOddsEdge {
  const clampedFair = Math.min(1, Math.max(0, fairProbA));
  const clampedPool = Math.min(1, Math.max(0, poolProbA));
  const rawDiff = (clampedFair - clampedPool) * 100;
  const edgeAPctPoints = Math.round(rawDiff * 10) / 10;
  const edgeMagnitudePctPoints = Math.abs(edgeAPctPoints);

  let favoredSide: FairOddsFavoredSide = "aligned";
  if (edgeAPctPoints > ALIGNED_THRESHOLD_PCT_POINTS) {
    favoredSide = "yes";
  } else if (edgeAPctPoints < -ALIGNED_THRESHOLD_PCT_POINTS) {
    favoredSide = "no";
  }

  return {
    fairProbA: clampedFair,
    poolProbA: clampedPool,
    edgeAPctPoints,
    edgeMagnitudePctPoints,
    favoredSide,
  };
}
