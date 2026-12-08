"use client";

import { useMemo } from "react";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { Divider } from "@astryxdesign/core/Divider";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { DOCS_CONTEXTUAL_LINKS } from "@/lib/docs-anchors";
import type { RailMetadata } from "@/lib/enrichment";
import { hasLiveFrameScore } from "@/lib/enrichment";
import {
  computeFairOddsEdge,
  computeScoreImpliedFairOdds,
  parseRaceTargetFromMatchRace,
} from "@/lib/fair-odds";

export function ScoreboardFairOddsCard({
  playerA,
  playerB,
  raceLabel,
  poolProbA,
  poolOddsSource,
  metadata,
}: {
  playerA: string;
  playerB: string;
  raceLabel: string;
  poolProbA: number;
  poolOddsSource: "live-pool" | "opening-stakes";
  metadata: RailMetadata | null;
}) {
  const hasScore = hasLiveFrameScore(metadata);

  const raceTarget = useMemo(() => {
    if (metadata?.raceTarget && metadata.raceTarget > 0) {
      return metadata.raceTarget;
    }
    return parseRaceTargetFromMatchRace(raceLabel);
  }, [metadata?.raceTarget, raceLabel]);

  const fairOdds = useMemo(() => {
    if (!hasScore || raceTarget === null) return null;
    return computeScoreImpliedFairOdds(metadata.scoreA, metadata.scoreB, raceTarget);
  }, [hasScore, metadata, raceTarget]);

  const edge = useMemo(() => {
    if (!fairOdds) return null;
    return computeFairOddsEdge(fairOdds.fairProbA, poolProbA);
  }, [fairOdds, poolProbA]);

  if (!hasScore) return null;

  const poolPctA = Math.round(poolProbA * 100);
  const poolPctB = 100 - poolPctA;

  const edgeBadge = (() => {
    if (!edge) return null;
    if (edge.favoredSide === "yes") {
      return {
        label: `Fair Edge: ${playerA} +${edge.edgeMagnitudePctPoints.toFixed(1)}%`,
        color: "green" as const,
      };
    }
    if (edge.favoredSide === "no") {
      return {
        label: `Fair Edge: ${playerB} +${edge.edgeMagnitudePctPoints.toFixed(1)}%`,
        color: "green" as const,
      };
    }
    return {
      label: "Aligned with Fair Odds",
      color: "gray" as const,
    };
  })();

  return (
    <Card>
      <VStack gap={3}>
        <HStack justify="between" align="center" wrap="wrap" gap={2}>
          <HStack gap={2} align="center" wrap="wrap">
            <Heading level={2}>Live Frame Scoreboard</Heading>
            {raceTarget ? (
              <Token label={`Race to ${raceTarget}`} size="sm" color="blue" />
            ) : null}
          </HStack>
          {edgeBadge ? (
            <Token label={edgeBadge.label} size="sm" color={edgeBadge.color} />
          ) : null}
        </HStack>

        <HStack justify="between" align="center" wrap="wrap" gap={4}>
          <VStack gap={0.5}>
            <Text type="label" weight="semibold">
              {playerA}
            </Text>
            <Heading level={1}>{metadata.scoreA}</Heading>
          </VStack>

          <VStack gap={0.5} align="center">
            <Text type="supporting" color="secondary">
              {metadata.frameNote || "Resolver-Verified Score"}
            </Text>
            {fairOdds ? (
              <Text type="supporting" color="secondary">
                {fairOdds.status === "live"
                  ? `${fairOdds.framesNeededA} to win vs ${fairOdds.framesNeededB} to win`
                  : fairOdds.status === "decided-a"
                    ? `${playerA} reached target`
                    : `${playerB} reached target`}
              </Text>
            ) : null}
          </VStack>

          <VStack gap={0.5} align="end">
            <Text type="label" weight="semibold">
              {playerB}
            </Text>
            <Heading level={1}>{metadata.scoreB}</Heading>
          </VStack>
        </HStack>

        {fairOdds && edge ? (
          <>
            <Divider />
            <VStack gap={2}>
              <HStack justify="between" align="center" wrap="wrap" gap={2}>
                <HStack gap={2} align="center" wrap="wrap">
                  <Text type="label" weight="semibold">
                    Score-Implied Fair Odds
                  </Text>
                  <Link href={DOCS_CONTEXTUAL_LINKS.fairOddsCard.href} type="supporting">
                    {DOCS_CONTEXTUAL_LINKS.fairOddsCard.label}
                  </Link>
                </HStack>
                <Text type="supporting" color="secondary">
                  {playerA} {fairOdds.fairPctA}% · {playerB} {fairOdds.fairPctB}%
                </Text>
              </HStack>

              <ProgressBar
                label={`Score-Implied Fair Odds for ${playerA} vs ${playerB}`}
                isLabelHidden
                value={fairOdds.fairPctA}
                max={100}
                variant="accent"
              />

              <HStack justify="between" align="center" wrap="wrap" gap={2}>
                <Text type="supporting" color="secondary">
                  {poolOddsSource === "live-pool" ? "Live Rail Price" : "Opening Odds"}:{" "}
                  {playerA} {poolPctA}% · {playerB} {poolPctB}%
                </Text>
                <Text type="supporting" color="secondary">
                  {edge.favoredSide === "yes"
                    ? `${playerA} is ${edge.edgeMagnitudePctPoints.toFixed(1)} pts cheaper than Fair Odds`
                    : edge.favoredSide === "no"
                      ? `${playerB} is ${edge.edgeMagnitudePctPoints.toFixed(1)} pts cheaper than Fair Odds`
                      : "Rail price matches mathematical Race-to-N Fair Odds"}
                </Text>
              </HStack>
            </VStack>
          </>
        ) : null}
      </VStack>
    </Card>
  );
}
