"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Layout, LayoutContent, LayoutHeader } from "@astryxdesign/core/Layout";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Banner } from "@astryxdesign/core/Banner";
import { Card } from "@astryxdesign/core/Card";
import { Grid } from "@astryxdesign/core/Grid";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Selector } from "@astryxdesign/core/Selector";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Table } from "@astryxdesign/core/Table";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Token } from "@astryxdesign/core/Token";
import { AppShellNav } from "./AppShellNav";
import { useRailBird } from "./RailBirdProvider";
import { createReadOnlyClient } from "@/lib/solana-config";
import { DISCIPLINES, formatCountdown, formatShortKey } from "@/lib/match-format";
import {
  fetchBoardRails,
  filterBoardRails,
  type BoardRail,
  type StatusFilterGroup,
} from "@/lib/rails-board";

function badgeVariantForTone(
  tone: "positive" | "warning" | "negative" | "neutral",
): "success" | "warning" | "error" | "neutral" {
  if (tone === "positive") return "success";
  if (tone === "warning") return "warning";
  if (tone === "negative") return "error";
  return "neutral";
}

function formatUsdAmount(amount: number, symbol: string): string {
  return `$${amount.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${symbol}`;
}

export function MainBoard() {
  const { network, networkConfig, isPracticeMode } = useRailBird();

  const [rails, setRails] = useState<BoardRail[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [disciplineFilter, setDisciplineFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilterGroup>("all");

  const loadRails = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const client = createReadOnlyClient(network);
      const data = await fetchBoardRails(client);
      setRails(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Rails from Solana.");
    } finally {
      setIsLoading(false);
    }
  }, [network]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const client = createReadOnlyClient(network);
        const data = await fetchBoardRails(client);
        if (cancelled) return;
        setRails(data);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load Rails from Solana.");
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [network]);

  const filteredRails = useMemo(
    () =>
      filterBoardRails(rails, {
        discipline: disciplineFilter,
        statusGroup: statusFilter,
      }),
    [rails, disciplineFilter, statusFilter],
  );

  const stats = useMemo(() => {
    const liveCount = rails.filter((r) => r.status.key === "live-trading").length;
    const totalPot = rails.reduce((sum, r) => sum + r.potUsdc, 0);
    return {
      totalRails: rails.length,
      liveCount,
      totalPot,
    };
  }, [rails]);

  const disciplineOptions = useMemo(
    () => [
      { value: "all", label: "All Disciplines" },
      ...DISCIPLINES.map((d) => ({ value: d, label: d })),
    ],
    [],
  );

  const columns = useMemo(
    () => [
      {
        key: "match",
        header: "Match",
        renderCell: (rail: BoardRail) => (
          <VStack gap={1}>
            <Text weight="semibold">{rail.match.displayTitle}</Text>
            <HStack gap={2} align="center" wrap="wrap">
              <Token label={rail.match.discipline} size="sm" />
              <Text type="supporting" color="secondary">
                {rail.match.race} · Resolver {formatShortKey(rail.resolver)}
              </Text>
            </HStack>
          </VStack>
        ),
      },
      {
        key: "status",
        header: "Status",
        renderCell: (rail: BoardRail) => (
          <Badge
            label={rail.status.label}
            variant={badgeVariantForTone(rail.status.tone)}
          />
        ),
      },
      {
        key: "odds",
        header: "Live Odds",
        renderCell: (rail: BoardRail) => (
          <VStack gap={1}>
            <HStack gap={2} justify="between" align="center">
              <Text type="supporting" weight="medium">
                {rail.match.playerA} {rail.odds.yesPct}%
              </Text>
              <Text type="supporting" color="secondary">
                {rail.match.playerB} {rail.odds.noPct}%
              </Text>
            </HStack>
            <ProgressBar
              label={`${rail.match.displayTitle} odds`}
              isLabelHidden
              value={rail.odds.yesPct}
              max={100}
              variant={rail.odds.source === "live-pool" ? "success" : "accent"}
            />
            <Text type="supporting" color="secondary">
              {rail.odds.source === "live-pool" ? "Live Pool" : "Opening Stakes"}
            </Text>
          </VStack>
        ),
      },
      {
        key: "pot",
        header: "Escrowed Pot",
        renderCell: (rail: BoardRail) => (
          <VStack gap={0.5}>
            <Text weight="medium">
              {formatUsdAmount(rail.potUsdc, networkConfig.usdcSymbol)}
            </Text>
            <Text type="supporting" color="secondary">
              {rail.commitCount} {rail.commitCount === 1 ? "backer" : "backers"}
            </Text>
          </VStack>
        ),
      },
      {
        key: "timer",
        header: "Window",
        renderCell: (rail: BoardRail) => {
          if (
            rail.status.key === "settled" ||
            rail.status.key === "voided" ||
            rail.status.key === "refunding"
          ) {
            return (
              <Text type="supporting" color="secondary">
                Closed
              </Text>
            );
          }
          const targetTs = rail.launched ? rail.marketEndTs : rail.commitEndTs;
          const prefix = rail.launched ? "Match ends" : "Stakes close";
          return (
            <VStack gap={0.5}>
              <Text weight="medium">{formatCountdown(targetTs)}</Text>
              <Text type="supporting" color="secondary">
                {prefix}
              </Text>
            </VStack>
          );
        },
      },
    ],
    [networkConfig.usdcSymbol],
  );

  const hasActiveFilters = disciplineFilter !== "all" || statusFilter !== "all";

  return (
    <Layout
      contentWidth={1200}
      header={
        <LayoutHeader>
          <AppShellNav />
        </LayoutHeader>
      }
      content={
        <LayoutContent role="main" padding={6}>
          <VStack gap={6}>
            <VStack gap={2}>
              <HStack gap={2} align="center" wrap="wrap">
                <Heading level={1}>Cue-Sports Main Board</Heading>
                <Badge
                  label={`${networkConfig.clusterLabel} · ${networkConfig.usdcSymbol}`}
                  variant={isPracticeMode ? "info" : "warning"}
                />
              </HStack>
              <Text color="secondary">
                Live, escrowed prediction markets for head-to-head cue sports on Solana.
                Back players with Opening Stakes before break-off and trade shifting
                Outcome Share odds as frames unfold.
              </Text>
            </VStack>

            {!isPracticeMode ? (
              <Banner
                status="warning"
                title="Live Mode (Solana Mainnet — Real USDC)"
                description="Experimental, unaudited software. Live Mode uses real USDC on Solana Mainnet with capped stakes. Switch back to Practice Mode anytime for risk-free play money."
              />
            ) : null}

            <Grid columns={3} gap={4}>
              <Card>
                <VStack gap={1}>
                  <Text type="supporting" color="secondary">
                    Active Rails
                  </Text>
                  <Heading level={2}>{stats.totalRails}</Heading>
                </VStack>
              </Card>
              <Card>
                <VStack gap={1}>
                  <Text type="supporting" color="secondary">
                    Live Trading
                  </Text>
                  <Heading level={2}>{stats.liveCount}</Heading>
                </VStack>
              </Card>
              <Card>
                <VStack gap={1}>
                  <Text type="supporting" color="secondary">
                    Escrowed Collateral
                  </Text>
                  <Heading level={2}>
                    {formatUsdAmount(stats.totalPot, networkConfig.usdcSymbol)}
                  </Heading>
                </VStack>
              </Card>
            </Grid>

            <HStack gap={3} align="center" justify="between" wrap="wrap">
              <HStack gap={3} align="center" wrap="wrap">
                <Selector
                  label="Discipline"
                  isLabelHidden
                  size="sm"
                  width={200}
                  options={disciplineOptions}
                  value={disciplineFilter}
                  onChange={(val) => setDisciplineFilter(val ?? "all")}
                />
                <SegmentedControl
                  label="Rail lifecycle status"
                  size="sm"
                  value={statusFilter}
                  onChange={(val) => setStatusFilter(val as StatusFilterGroup)}
                >
                  <SegmentedControlItem value="all" label="All" />
                  <SegmentedControlItem value="live" label="Live Trading" />
                  <SegmentedControlItem value="opening" label="Opening Stakes" />
                  <SegmentedControlItem value="completed" label="Settled / Voided" />
                </SegmentedControl>
              </HStack>

              <HStack gap={2} align="center">
                {hasActiveFilters ? (
                  <Button
                    label="Clear Filters"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setDisciplineFilter("all");
                      setStatusFilter("all");
                    }}
                  />
                ) : null}
                <Button
                  label={isLoading ? "Refreshing…" : "Refresh"}
                  variant="secondary"
                  size="sm"
                  isDisabled={isLoading}
                  onClick={() => void loadRails()}
                />
              </HStack>
            </HStack>

            {error ? (
              <Banner
                status="error"
                title="Unable to fetch Rails from Solana"
                description={error}
                endContent={
                  <Button
                    label="Retry"
                    variant="secondary"
                    size="sm"
                    onClick={() => void loadRails()}
                  />
                }
              />
            ) : null}

            {isLoading && rails.length === 0 ? (
              <VStack gap={3} align="center">
                <Spinner size="lg" label="Loading live Rails from Solana…" />
              </VStack>
            ) : (
              <Table
                data={filteredRails}
                columns={columns}
                idKey="pda"
                hasHover
                density="balanced"
                emptyState={
                  <EmptyState
                    title={
                      hasActiveFilters
                        ? "No Rails match these filters"
                        : `No RailBird Rails found on ${networkConfig.clusterLabel}`
                    }
                    description={
                      hasActiveFilters
                        ? "Try clearing the discipline or lifecycle status filter."
                        : "Switch networks or refresh once a Match Rail is created on-chain."
                    }
                    actions={
                      hasActiveFilters ? (
                        <Button
                          label="Clear Filters"
                          variant="secondary"
                          onClick={() => {
                            setDisciplineFilter("all");
                            setStatusFilter("all");
                          }}
                        />
                      ) : (
                        <Button
                          label="Refresh Board"
                          variant="secondary"
                          onClick={() => void loadRails()}
                        />
                      )
                    }
                  />
                }
              />
            )}
          </VStack>
        </LayoutContent>
      }
    />
  );
}
