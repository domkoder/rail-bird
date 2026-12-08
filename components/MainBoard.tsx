"use client";

import { useEffect, useMemo, useState } from "react";
import { Layout, LayoutContent, LayoutHeader } from "@astryxdesign/core/Layout";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Banner } from "@astryxdesign/core/Banner";
import { Badge } from "@astryxdesign/core/Badge";
import { Card } from "@astryxdesign/core/Card";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Divider } from "@astryxdesign/core/Divider";
import { Grid } from "@astryxdesign/core/Grid";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Selector } from "@astryxdesign/core/Selector";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { TabList, Tab } from "@astryxdesign/core/TabList";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Link } from "@astryxdesign/core/Link";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Token } from "@astryxdesign/core/Token";
import { AppShellNav } from "./AppShellNav";
import { LiveModeDisclosureBanner } from "./LiveModeDisclosureBanner";
import { useRailBird } from "./RailBirdProvider";
import { DOCS_CONTEXTUAL_LINKS } from "@/lib/docs-anchors";
import { aggregateAnalytics } from "@/lib/analytics";
import { createReadOnlyClient, type NetworkId } from "@/lib/solana-config";
import { formatUsdAmount, tokenColorForTone } from "@/lib/ui-format";
import { DISCIPLINES, formatCountdown, formatShortKey } from "@/lib/match-format";
import {
  createEmptyBoardEnrichment,
  fetchBoardEnrichment,
  type BoardEnrichmentPayload,
} from "@/lib/enrichment";
import {
  fetchBoardRails,
  filterBoardRails,
  isCompletedRailStatus,
  isDisciplineFilter,
  isRailTier,
  isStatusFilterGroup,
  mergeBoardEnrichment,
  splitRailsByTier,
  type BoardRail,
  type DisciplineFilter,
  type EnrichedBoardRail,
  type RailTier,
  type StatusFilterGroup,
} from "@/lib/rails-board";

interface BoardFetchState {
  network: NetworkId | null;
  nonce: number;
  rails: BoardRail[];
  enrichment: BoardEnrichmentPayload | null;
  fetchedAtMs: number | null;
  error: string | null;
}

export function MainBoard() {
  const { network, networkConfig, isPracticeMode } = useRailBird();

  const [refreshNonce, setRefreshNonce] = useState(0);
  const [boardState, setBoardState] = useState<BoardFetchState>({
    network: null,
    nonce: -1,
    rails: [],
    enrichment: null,
    fetchedAtMs: null,
    error: null,
  });
  const [activeTier, setActiveTier] = useState<RailTier>("verified");
  const [disciplineFilter, setDisciplineFilter] = useState<DisciplineFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilterGroup>("all");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const client = createReadOnlyClient(network);
        const [data, enrichment] = await Promise.all([
          fetchBoardRails(client),
          fetchBoardEnrichment(network),
        ]);
        if (cancelled) return;
        setBoardState({
          network,
          nonce: refreshNonce,
          rails: data,
          enrichment,
          fetchedAtMs: Date.now(),
          error: null,
        });
      } catch (err) {
        if (cancelled) return;
        setBoardState({
          network,
          nonce: refreshNonce,
          rails: [],
          enrichment: createEmptyBoardEnrichment(network, true),
          fetchedAtMs: Date.now(),
          error: err instanceof Error ? err.message : "Failed to load Rails from Solana.",
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [network, refreshNonce]);

  const isLoading = boardState.network !== network || boardState.nonce !== refreshNonce;
  const rawRails = useMemo(
    () => (boardState.network === network ? boardState.rails : []),
    [boardState.network, boardState.rails, network],
  );
  const enrichment = useMemo(
    () =>
      boardState.network === network && boardState.enrichment
        ? boardState.enrichment
        : createEmptyBoardEnrichment(network, false),
    [boardState.enrichment, boardState.network, network],
  );
  const error = boardState.network === network ? boardState.error : null;
  const fetchedAtSecs =
    boardState.network === network && boardState.fetchedAtMs !== null
      ? Math.floor(boardState.fetchedAtMs / 1000)
      : 0;
  const generatedAt =
    boardState.network === network && boardState.fetchedAtMs !== null
      ? new Date(boardState.fetchedAtMs).toISOString()
      : "";

  const enrichedRails = useMemo(
    () => mergeBoardEnrichment(rawRails, enrichment, fetchedAtSecs),
    [rawRails, enrichment, fetchedAtSecs],
  );

  const { verified: verifiedRails, community: communityRails } = useMemo(
    () => splitRailsByTier(enrichedRails),
    [enrichedRails],
  );

  const tierRails = activeTier === "verified" ? verifiedRails : communityRails;

  const filteredRails = useMemo(
    () =>
      filterBoardRails(tierRails, {
        discipline: disciplineFilter,
        statusGroup: statusFilter,
      }),
    [tierRails, disciplineFilter, statusFilter],
  );

  const analytics = useMemo(
    () => aggregateAnalytics(network, rawRails, enrichment, generatedAt),
    [network, rawRails, enrichment, generatedAt],
  );

  const disciplineOptions = useMemo(
    () => [
      { value: "all", label: "All Disciplines" },
      ...DISCIPLINES.map((d) => ({ value: d, label: d })),
    ],
    [],
  );

  const hasActiveFilters = disciplineFilter !== "all" || statusFilter !== "all";
  const triggerRefresh = () => setRefreshNonce((n) => n + 1);

  return (
    <Layout
      contentWidth={1200}
      header={
        <LayoutHeader>
          <AppShellNav />
        </LayoutHeader>
      }
      content={
        <LayoutContent role="main" padding={4}>
          <VStack gap={6}>
            <HStack gap={3} align="center" justify="between" wrap="wrap">
              <VStack gap={2}>
                <HStack gap={2} align="center" wrap="wrap">
                  <Heading level={1}>Cue-Sports Main Board</Heading>
                  <Token
                    label={`${networkConfig.label} · ${networkConfig.usdcSymbol}`}
                    size="sm"
                    color={isPracticeMode ? "blue" : "orange"}
                  />
                </HStack>
                <Text color="secondary">
                  Live, escrowed prediction markets for head-to-head cue sports on Solana.
                  Back players with Opening Stakes before break-off and trade shifting
                  Outcome Share odds as frames unfold.
                </Text>
              </VStack>
              <Button label="Create Rail" variant="primary" href="/create" />
            </HStack>

            <LiveModeDisclosureBanner />

            <VStack gap={2}>
              <HStack justify="between" align="center" gap={2} wrap="wrap">
                <Text type="supporting" weight="medium" color="secondary">
                  Live {networkConfig.label} Traction
                </Text>
                <Link href="/analytics" type="supporting" weight="medium">
                  View Analytics
                </Link>
              </HStack>
              <Grid columns={{ minWidth: 220, max: 3 }} gap={4}>
                <Card>
                  <VStack gap={1}>
                    <Text type="supporting" color="secondary">
                      Active Rails
                    </Text>
                    <Heading level={2}>{analytics.kpis.activeRails}</Heading>
                    <Text type="supporting" color="secondary">
                      {analytics.kpis.liveTradingRails} Live Trading · {analytics.kpis.totalRails}{" "}
                      total
                    </Text>
                  </VStack>
                </Card>
                <Card>
                  <VStack gap={1}>
                    <Text type="supporting" color="secondary">
                      Total Collateral Escrowed
                    </Text>
                    <Heading level={2}>
                      {formatUsdAmount(analytics.kpis.totalEscrowedUsdc, networkConfig.usdcSymbol)}
                    </Heading>
                    <Text type="supporting" color="secondary">
                      {analytics.kpis.totalOpeningBackers} Opening{" "}
                      {analytics.kpis.totalOpeningBackers === 1 ? "Stake" : "Stakes"}
                    </Text>
                  </VStack>
                </Card>
                <Card>
                  <VStack gap={1}>
                    <Text type="supporting" color="secondary">
                      Recorded Live Trades
                    </Text>
                    <Heading level={2}>{analytics.kpis.recordedLiveTrades}</Heading>
                    <Text type="supporting" color="secondary">
                      {analytics.enrichmentDegraded
                        ? "Solana-only fallback active"
                        : analytics.kpis.recordedTradeVolumeUsdc > 0
                          ? `${formatUsdAmount(analytics.kpis.recordedTradeVolumeUsdc, networkConfig.usdcSymbol)} volume`
                          : "No recorded trades yet"}
                    </Text>
                  </VStack>
                </Card>
              </Grid>
            </VStack>

            <TabList
              role="tablist"
              value={activeTier}
              hasDivider
              onChange={(val) => {
                if (isRailTier(val)) setActiveTier(val);
              }}
            >
              <Tab
                value="verified"
                label="Verified Rails"
                endContent={<Badge label={verifiedRails.length} variant="success" />}
              />
              <Tab
                value="community"
                label="Community Rails"
                endContent={<Badge label={communityRails.length} variant="neutral" />}
              />
            </TabList>

            {activeTier === "community" ? (
              <Banner
                status="warning"
                title="Community Rails — Verify Resolver Before Staking"
                description="Permissionless Rails are settled by unverified Resolver keys. Verify who controls the Resolver key before placing an Opening Stake or Live Trade."
                endContent={
                  <Link href={DOCS_CONTEXTUAL_LINKS.communityRailWarning.href} type="supporting">
                    {DOCS_CONTEXTUAL_LINKS.communityRailWarning.label}
                  </Link>
                }
              />
            ) : null}

            <HStack gap={3} align="center" justify="between" wrap="wrap">
              <HStack gap={3} align="center" wrap="wrap">
                <Selector
                  label="Discipline"
                  isLabelHidden
                  size="sm"
                  width={200}
                  options={disciplineOptions}
                  value={disciplineFilter}
                  onChange={(val) => {
                    if (val && isDisciplineFilter(val)) {
                      setDisciplineFilter(val);
                    } else {
                      setDisciplineFilter("all");
                    }
                  }}
                />
                <SegmentedControl
                  label="Rail lifecycle status"
                  size="sm"
                  value={statusFilter}
                  onChange={(val) => {
                    if (isStatusFilterGroup(val)) setStatusFilter(val);
                  }}
                >
                  <SegmentedControlItem value="all" label="All" />
                  <SegmentedControlItem value="live" label="Live" />
                  <SegmentedControlItem value="opening" label="Opening" />
                  <SegmentedControlItem value="completed" label="Closed" />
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
                  onClick={triggerRefresh}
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
                    onClick={triggerRefresh}
                  />
                }
              />
            ) : null}

            {isLoading && enrichedRails.length === 0 ? (
              <VStack gap={3} align="center">
                <Spinner size="lg" label="Loading live Rails from Solana…" />
              </VStack>
            ) : filteredRails.length === 0 ? (
              <Card>
                <EmptyState
                  title={
                    hasActiveFilters
                      ? "No Rails match these filters"
                      : activeTier === "verified"
                        ? `No Verified Rails found in ${networkConfig.label}`
                        : `No Community Rails found in ${networkConfig.label}`
                  }
                  description={
                    hasActiveFilters
                      ? "Try clearing the discipline or lifecycle status filter."
                      : activeTier === "verified" && communityRails.length > 0
                        ? `Verified watch-party and official Rails appear here. ${communityRails.length} permissionless Community ${communityRails.length === 1 ? "Rail is" : "Rails are"} live on Solana.`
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
                    ) : activeTier === "verified" && communityRails.length > 0 ? (
                      <Button
                        label={`View Community Rails (${communityRails.length})`}
                        variant="secondary"
                        onClick={() => setActiveTier("community")}
                      />
                    ) : (
                      <Button
                        label="Refresh Board"
                        variant="secondary"
                        onClick={triggerRefresh}
                      />
                    )
                  }
                />
              </Card>
            ) : (
              <VStack gap={3}>
                {filteredRails.map((rail: EnrichedBoardRail) => {
                  const isClosed = isCompletedRailStatus(rail.status.key);
                  const targetTs = rail.launched ? rail.marketEndTs : rail.commitEndTs;
                  const windowPrefix = rail.launched ? "Match ends" : "Stakes close";
                  const cardTitle = rail.metadata?.title
                    ? `${rail.metadata.title} — ${rail.match.displayTitle}`
                    : rail.match.displayTitle;

                  return (
                    <ClickableCard
                      key={rail.pda}
                      href={`/rail/${rail.pda}`}
                      label={`Open Rail: ${cardTitle}`}
                      elevation="low"
                      padding={4}
                    >
                      <VStack gap={3}>
                        {/* Top row: Discipline + Race + Status */}
                        <HStack justify="between" align="center" gap={2} wrap="wrap">
                          <HStack gap={2} align="center" wrap="wrap">
                            <Token label={rail.match.discipline} size="sm" />
                            <Text type="supporting" color="secondary">
                              {rail.match.race}
                            </Text>
                          </HStack>
                          <Token
                            label={rail.status.label}
                            size="sm"
                            color={tokenColorForTone(rail.status.tone)}
                          />
                        </HStack>

                        {/* Middle row: Rail Title kicker + Match & Resolver (left) + Live Odds Bar (right) */}
                        <Grid columns={{ minWidth: 260, max: 2 }} gap={4} align="center">
                          <VStack gap={1.5}>
                            {rail.metadata?.title ? (
                              <Text type="label" weight="semibold" color="accent">
                                {rail.metadata.title}
                              </Text>
                            ) : null}
                            <HStack gap={2} align="center" wrap="wrap">
                              <Heading level={3}>{rail.match.displayTitle}</Heading>
                              {rail.liveFrameScore ? (
                                <Token
                                  label={`Score ${rail.liveFrameScore}`}
                                  size="sm"
                                  color="blue"
                                />
                              ) : null}
                            </HStack>
                            <HStack gap={2} align="center" wrap="wrap">
                              {rail.verifiedResolver ? (
                                <>
                                  <Token
                                    label={rail.verifiedResolver.role}
                                    size="sm"
                                    color="green"
                                  />
                                  <Text type="supporting" weight="medium">
                                    {rail.verifiedResolver.displayName}
                                  </Text>
                                  {rail.verifiedResolver.xHandle ? (
                                    <Text type="supporting" color="secondary">
                                      {rail.verifiedResolver.xHandle}
                                    </Text>
                                  ) : null}
                                </>
                              ) : (
                                <Text type="supporting" color="secondary">
                                  Unverified Resolver · {formatShortKey(rail.resolver)}
                                </Text>
                              )}
                            </HStack>
                          </VStack>

                          <VStack gap={1}>
                            <HStack gap={2} justify="between" align="center" wrap="wrap">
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
                              {rail.odds.source === "live-pool" ? "Live Odds" : "Opening Stakes"}
                            </Text>
                          </VStack>
                        </Grid>

                        <Divider />

                        {/* Footer row: Escrowed Pot + Backers (left) & Window countdown (right) */}
                        <HStack justify="between" align="center" gap={3} wrap="wrap">
                          <HStack gap={2} align="center" wrap="wrap">
                            <Text weight="semibold">
                              {formatUsdAmount(rail.potUsdc, networkConfig.usdcSymbol)}
                            </Text>
                            <Text type="supporting" color="secondary">
                              · {rail.commitCount}{" "}
                              {rail.commitCount === 1 ? "backer" : "backers"}
                            </Text>
                          </HStack>
                          {isClosed ? (
                            <Text type="supporting" color="secondary">
                              Closed
                            </Text>
                          ) : (
                            <HStack gap={1.5} align="center">
                              <Text type="supporting" color="secondary">
                                {windowPrefix}
                              </Text>
                              <Text type="supporting" weight="semibold">
                                {formatCountdown(targetTs, fetchedAtSecs)}
                              </Text>
                            </HStack>
                          )}
                        </HStack>
                      </VStack>
                    </ClickableCard>
                  );
                })}
              </VStack>
            )}
          </VStack>
        </LayoutContent>
      }
    />
  );
}
