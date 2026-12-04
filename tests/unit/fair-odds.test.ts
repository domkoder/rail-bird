import { describe, expect, it } from "vitest";
import {
  computeFairOddsEdge,
  computeScoreImpliedFairOdds,
  parseRaceTargetFromMatchRace,
} from "@/lib/fair-odds";

describe("parseRaceTargetFromMatchRace", () => {
  it("parses Race-to-N and Best-of-N strings into frame targets", () => {
    expect(parseRaceTargetFromMatchRace("R10")).toBe(10);
    expect(parseRaceTargetFromMatchRace("R7")).toBe(7);
    expect(parseRaceTargetFromMatchRace("r15")).toBe(15);
    expect(parseRaceTargetFromMatchRace("BO19")).toBe(10);
    expect(parseRaceTargetFromMatchRace("BO11")).toBe(6);
    expect(parseRaceTargetFromMatchRace("bo9")).toBe(5);
  });

  it("returns null for non-race or invalid formats", () => {
    expect(parseRaceTargetFromMatchRace("Match")).toBeNull();
    expect(parseRaceTargetFromMatchRace("R0")).toBeNull();
    expect(parseRaceTargetFromMatchRace("BO0")).toBeNull();
    expect(parseRaceTargetFromMatchRace("")).toBeNull();
  });
});

describe("computeScoreImpliedFairOdds", () => {
  it("returns exact 50% probability for tied scores", () => {
    const start = computeScoreImpliedFairOdds(0, 0, 10);
    expect(start).not.toBeNull();
    expect(start?.fairProbA).toBeCloseTo(0.5, 10);
    expect(start?.fairProbB).toBeCloseTo(0.5, 10);
    expect(start?.framesNeededA).toBe(10);
    expect(start?.framesNeededB).toBe(10);
    expect(start?.status).toBe("live");

    const hillHill = computeScoreImpliedFairOdds(9, 9, 10);
    expect(hillHill?.fairProbA).toBeCloseTo(0.5, 10);
    expect(hillHill?.framesNeededA).toBe(1);
    expect(hillHill?.framesNeededB).toBe(1);
    expect(hillHill?.status).toBe("live");
  });

  it("returns exact probabilities at match point", () => {
    // 9-8 in race to 10: A needs 1, B needs 2 -> P(A) = 1 - (1/2)^2 = 0.75
    const upOneAtHill = computeScoreImpliedFairOdds(9, 8, 10);
    expect(upOneAtHill?.fairProbA).toBeCloseTo(0.75, 10);
    expect(upOneAtHill?.fairProbB).toBeCloseTo(0.25, 10);

    // 9-7 in race to 10: A needs 1, B needs 3 -> P(A) = 1 - (1/2)^3 = 0.875
    const upTwoAtHill = computeScoreImpliedFairOdds(9, 7, 10);
    expect(upTwoAtHill?.fairProbA).toBeCloseTo(0.875, 10);
    expect(upTwoAtHill?.fairProbB).toBeCloseTo(0.125, 10);

    // Symmetric when B is at match point
    const bAtHill = computeScoreImpliedFairOdds(7, 9, 10);
    expect(bAtHill?.fairProbA).toBeCloseTo(0.125, 10);
    expect(bAtHill?.fairProbB).toBeCloseTo(0.875, 10);
  });

  it("handles decided matches cleanly", () => {
    const aWon = computeScoreImpliedFairOdds(10, 7, 10);
    expect(aWon?.fairProbA).toBe(1);
    expect(aWon?.fairProbB).toBe(0);
    expect(aWon?.status).toBe("decided-a");

    const bWon = computeScoreImpliedFairOdds(6, 10, 10);
    expect(bWon?.fairProbA).toBe(0);
    expect(bWon?.fairProbB).toBe(1);
    expect(bWon?.status).toBe("decided-b");
  });

  it("rejects out-of-bounds and non-integer inputs with null", () => {
    expect(computeScoreImpliedFairOdds(-1, 0, 10)).toBeNull();
    expect(computeScoreImpliedFairOdds(0, -2, 10)).toBeNull();
    expect(computeScoreImpliedFairOdds(11, 5, 10)).toBeNull();
    expect(computeScoreImpliedFairOdds(5, 11, 10)).toBeNull();
    expect(computeScoreImpliedFairOdds(10, 10, 10)).toBeNull();
    expect(computeScoreImpliedFairOdds(0, 0, 0)).toBeNull();
    expect(computeScoreImpliedFairOdds(1.5, 1, 5)).toBeNull();
  });
});

describe("computeFairOddsEdge", () => {
  it("identifies undervalued Player A when fair odds exceed pool price", () => {
    const edge = computeFairOddsEdge(0.75, 0.62);
    expect(edge.favoredSide).toBe("yes");
    expect(edge.edgeAPctPoints).toBeCloseTo(13, 1);
    expect(edge.edgeMagnitudePctPoints).toBeCloseTo(13, 1);
  });

  it("identifies undervalued Player B when pool price exceeds fair odds", () => {
    const edge = computeFairOddsEdge(0.35, 0.5);
    expect(edge.favoredSide).toBe("no");
    expect(edge.edgeAPctPoints).toBeCloseTo(-15, 1);
    expect(edge.edgeMagnitudePctPoints).toBeCloseTo(15, 1);
  });

  it("marks prices within 1 percentage point as aligned", () => {
    const edge = computeFairOddsEdge(0.505, 0.5);
    expect(edge.favoredSide).toBe("aligned");
  });
});
