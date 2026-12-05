"use client";

import { useEffect, useMemo, useState } from "react";
import { Layout, LayoutContent, LayoutHeader } from "@astryxdesign/core/Layout";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Banner } from "@astryxdesign/core/Banner";
import { Card } from "@astryxdesign/core/Card";
import { Grid } from "@astryxdesign/core/Grid";
import { Link } from "@astryxdesign/core/Link";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Table, type TableColumn } from "@astryxdesign/core/Table";
import { Token } from "@astryxdesign/core/Token";
import { AppShellNav } from "./AppShellNav";
import { LiveModeDisclosureBanner } from "./LiveModeDisclosureBanner";
import { useRailBird } from "./RailBirdProvider";
import {
  fetchAnalytics,
  type AnalyticsPayload,
  type DisciplineBreakdownRow,
  type RecentLiveTradeRow,
  type TopActiveRailRow,
  type VerifiedResolverTrackRecordRow,
} from "@/lib/analytics";
import type { OddsSnapshotTradeSide } from "@/lib/enrichment";
import { formatShortKey } from "@/lib/match-format";
import { isNetworkId, type NetworkId } from "@/lib/network-constants";
import { formatUsdAmount, tokenColorForTone } from "@/lib/ui-format";

function formatTradeSide(side: OddsSnapshotTradeSide | null): {
  label: string;
  color: "green" | "orange" | "blue" | "gray";
} {
  if (side === "yes") return { label: "Buy Player A", color: "green" };
  if (side === "no") return { label: "Buy Player B", color: "orange" };
  if (side === "flip_yes") return { label: "Flip to Player A", color: "blue" };
  if (side === "flip_no") return { label: "Flip to Player B", color: "blue" };
  return { label: "Live Trade", color: "gray" };
}

function formatCapturedAt(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function buildSolscanTxUrl(signature: string, cluster: "devnet" | "mainnet-beta"): string {
  const base = `https://solscan.io/tx/${encodeURIComponent(signature)}`;
  return cluster === "devnet" ? `${base}?cluster=devnet` : base;
}

interface AnalyticsFetchState {
  network: NetworkId | null;
  nonce: number;
  data: AnalyticsPayload | null;
  error: string | null;
}

export function AnalyticsDashboard() {
  const { network, networkConfig, isPracticeMode, setNetwork } = useRailBird();

  const [refreshNonce, setRefreshNonce] = useState(0);
  const [fetchState, setFetchState] = useState<AnalyticsFetchState>({
    network: null,
    nonce: -1,
    data: null,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await fetchAnalytics(network);
        if (cancelled) return;
        setFetchState({
          network,
          nonce: refreshNonce,
          data,
          error: null,
        });
      } catch (err) {
        if (cancelled) return;
        setFetchState({
          network,
          nonce: refreshNonce,
          data: null,
          error: err instanceof Error ? err.message : "Failed to load analytics.",
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [network, refreshNonce]);

  const isLoading = fetchState.network !== network || fetchState.nonce !== refreshNonce;
  const analytics = fetchState.network === network ? fetchState.data : null;
  const error = fetchState.network === network ? fetchState.error : null;

  const triggerRefresh = () => setRefreshNonce((n) => n + 1);

  const disciplineColumns = useMemo<TableColumn<DisciplineBreakdownRow>[]>(
    () => [
      {
        key: "discipline",
        header: "Discipline",
        renderCell: (row) => <Token label={row.discipline} size="sm" />,
      },
      { key: "totalRails", header: "Rails", align: "end" },
      { key: "activeRails", header: "Active", align: "end" },
      { key: "liveTradingRails", header: "Live Trading", align: "end" },
      {
        key: "escrowedUsdc",
        header: "Escrowed Collateral",
        align: "end",
        renderCell: (row) => (
          <Text weight="medium">{formatUsdAmount(row.escrowedUsdc, networkConfig.usdcSymbol)}</Text>
        ),
      },
      { key: "recordedLiveTrades", header: "Recorded Live Trades", align: "end" },
      {
        key: "recordedTradeVolumeUsdc",
        header: "Recorded Trade Volume",
        align: "end",
        renderCell: (row) => (
          <Text color="secondary">
            {formatUsdAmount(row.recordedTradeVolumeUsdc, networkConfig.usdcSymbol)}
          </Text>
        ),
      },
    ],
    [networkConfig.usdcSymbol],
  );

  const topRailColumns = useMemo<TableColumn<TopActiveRailRow>[]>(
    () => [
      {
        key: "matchTitle",
        header: "Match Rail",
        renderCell: (row) => (
          <VStack gap={0.5}>
            <Link href={`/rail/${row.pda}`} weight="medium">
              {row.matchTitle}
            </Link>
            <Text type="supporting" color="secondary">
              {row.title ? `${row.title} · ${row.race}` : row.race}
            </Text>
          </VStack>
        ),
      },
      {
        key: "discipline",
        header: "Discipline",
        renderCell: (row) => <Token label={row.discipline} size="sm" />,
      },
      {
        key: "statusLabel",
        header: "Status",
        renderCell: (row) => (
          <Token
            label={row.statusLabel}
            size="sm"
            color={tokenColorForTone(row.statusTone)}
          />
        ),
      },
      {
        key: "tier",
        header: "Tier",
        renderCell: (row) => (
          <Token
            label={row.tier === "verified" ? "Verified Rail" : "Community Rail"}
            size="sm"
            color={row.tier === "verified" ? "green" : "gray"}
          />
        ),
      },
      {
        key: "escrowedUsdc",
        header: "Escrowed",
        align: "end",
        renderCell: (row) => (
          <Text weight="medium">{formatUsdAmount(row.escrowedUsdc, networkConfig.usdcSymbol)}</Text>
        ),
      },
      { key: "commitCount", header: "Backers", align: "end" },
      { key: "recordedLiveTrades", header: "Live Trades", align: "end" },
    ],
    [networkConfig.usdcSymbol],
  );

  const recentTradeColumns = useMemo<TableColumn<RecentLiveTradeRow>[]>(
    () => [
      {
        key: "capturedAt",
        header: "Recorded",
        renderCell: (row) => (
          <Text type="supporting" color="secondary">
            {formatCapturedAt(row.capturedAt)}
          </Text>
        ),
      },
      {
        key: "matchTitle",
        header: "Match Rail",
        renderCell: (row) => (
          <VStack gap={0.5}>
            <Link href={`/rail/${row.betVaultPda}`} weight="medium">
              {row.matchTitle}
            </Link>
            {row.railTitle ? (
              <Text type="supporting" color="secondary">
                {row.railTitle}
              </Text>
            ) : null}
          </VStack>
        ),
      },
      {
        key: "tradeSide",
        header: "Action",
        renderCell: (row) => {
          const badge = formatTradeSide(row.tradeSide);
          return <Token label={badge.label} size="sm" color={badge.color} />;
        },
      },
      {
        key: "tradeAmountUsdc",
        header: "Trade Size",
        align: "end",
        renderCell: (row) => (
          <Text weight="medium">
            {formatUsdAmount(row.tradeAmountUsdc, networkConfig.usdcSymbol)}
          </Text>
        ),
      },
      {
        key: "probA",
        header: "Implied Odds",
        align: "end",
        renderCell: (row) => (
          <Text type="supporting" color="secondary">
            {Math.round(row.probA * 100)}% / {Math.round((1 - row.probA) * 100)}%
          </Text>
        ),
      },
      {
        key: "txSignature",
        header: "Transaction",
        align: "end",
        renderCell: (row) => (
          <Link
            href={buildSolscanTxUrl(row.txSignature, networkConfig.solscanCluster)}
            isExternalLink
            type="supporting"
          >
            {formatShortKey(row.txSignature)}
          </Link>
        ),
      },
    ],
    [networkConfig.solscanCluster, networkConfig.usdcSymbol],
  );

  const resolverColumns = useMemo<TableColumn<VerifiedResolverTrackRecordRow>[]>(
    () => [
      {
        key: "displayName",
        header: "Verified Resolver",
        renderCell: (row) => (
          <VStack gap={0.5}>
            <Text weight="medium">{row.displayName}</Text>
            <Text type="supporting" color="secondary">
              {row.xHandle ? `${row.xHandle} · ${formatShortKey(row.pubkey)}` : formatShortKey(row.pubkey)}
            </Text>
          </VStack>
        ),
      },
      {
        key: "role",
        header: "Role",
        renderCell: (row) => <Token label={row.role} size="sm" color="green" />,
      },
      { key: "totalRails", header: "Rails", align: "end" },
      { key: "activeRails", header: "Active", align: "end" },
      { key: "settledRails", header: "Settled", align: "end" },
      { key: "voidedOrRefundingRails", header: "Voided / Refunded", align: "end" },
      {
        key: "escrowedUsdc",
        header: "Escrowed Collateral",
        align: "end",
        renderCell: (row) => (
          <Text weight="medium">{formatUsdAmount(row.escrowedUsdc, networkConfig.usdcSymbol)}</Text>
        ),
      },
      { key: "recordedLiveTrades", header: "Live Trades", align: "end" },
    ],
    [networkConfig.usdcSymbol],
  );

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
                  <Heading level={1}>RailBird Analytics</Heading>
                  <Token
                    label={`${networkConfig.label} · ${networkConfig.usdcSymbol}`}
                    size="sm"
                    color={isPracticeMode ? "blue" : "orange"}
                  />
                </HStack>
                <Text color="secondary">
                  Verifiable on-chain Solana Rail totals combined with recorded Live Trades and
                  Verified Resolver settlement history.
                </Text>
              </VStack>

              <HStack gap={2} align="center" wrap="wrap">
                <SegmentedControl
                  label="Analytics mode"
                  size="sm"
                  value={network}
                  onChange={(val) => {
                    if (isNetworkId(val)) setNetwork(val);
                  }}
                >
                  <SegmentedControlItem value="devnet" label="Practice Mode" />
                  <SegmentedControlItem value="mainnet" label="Live Mode" />
                </SegmentedControl>
                <Button
                  label={isLoading ? "Refreshing…" : "Refresh"}
                  variant="secondary"
                  size="sm"
                  isDisabled={isLoading}
                  onClick={triggerRefresh}
                />
              </HStack>
            </HStack>

            <LiveModeDisclosureBanner />

            {error ? (
              <Banner
                status="error"
                title="Unable to load live analytics"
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

            {analytics?.enrichmentDegraded ? (
              <Banner
                status="info"
                title={
                  analytics.kpis.recordedLiveTrades > 0 || analytics.verifiedResolvers.length > 0
                    ? "Some off-chain enrichment is unavailable"
                    : "Showing Solana-only totals"
                }
                description={
                  analytics.kpis.recordedLiveTrades > 0 || analytics.verifiedResolvers.length > 0
                    ? "On-chain Rail counts and escrowed collateral are live from Solana, and available enrichment tables are shown below."
                    : "On-chain Rail counts and escrowed collateral are live from Solana. Off-chain enrichment (recorded Live Trades and Verified Resolver badges) is currently unavailable."
                }
              />
            ) : null}

            {isLoading && !analytics ? (
              <VStack gap={3} align="center">
                <Spinner size="lg" label="Aggregating on-chain Rail analytics…" />
              </VStack>
            ) : analytics ? (
              <>
                {/* Headline KPIs */}
                <Grid columns={{ minWidth: 220, max: 4 }} gap={4}>
                  <Card>
                    <VStack gap={1}>
                      <Text type="supporting" color="secondary">
                        Total Rails
                      </Text>
                      <Heading level={2}>{analytics.kpis.totalRails}</Heading>
                      <Text type="supporting" color="secondary">
                        {analytics.kpis.verifiedRails} Verified · {analytics.kpis.communityRails}{" "}
                        Community
                      </Text>
                    </VStack>
                  </Card>

                  <Card>
                    <VStack gap={1}>
                      <Text type="supporting" color="secondary">
                        Active Rails
                      </Text>
                      <Heading level={2}>{analytics.kpis.activeRails}</Heading>
                      <Text type="supporting" color="secondary">
                        {analytics.kpis.liveTradingRails} Live Trading ·{" "}
                        {analytics.kpis.openingStakesRails} Opening Stakes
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
                        {analytics.kpis.totalOpeningBackers === 1 ? "Stake" : "Stakes"} ·{" "}
                        {analytics.kpis.settledRails} settled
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
                        {analytics.enrichmentDegraded && analytics.kpis.recordedLiveTrades === 0
                          ? "Enrichment unavailable"
                          : `${formatUsdAmount(analytics.kpis.recordedTradeVolumeUsdc, networkConfig.usdcSymbol)} recorded volume`}
                      </Text>
                    </VStack>
                  </Card>
                </Grid>

                {/* Discipline Breakdown */}
                <Card>
                  <VStack gap={3}>
                    <VStack gap={1}>
                      <Heading level={2}>Rails &amp; Volume by Discipline</Heading>
                      <Text type="supporting" color="secondary">
                        On-chain Rails, escrowed collateral, and recorded Live Trade activity across
                        cue-sports disciplines.
                      </Text>
                    </VStack>
                    <Table
                      data={analytics.byDiscipline}
                      columns={disciplineColumns}
                      idKey="discipline"
                      density="compact"
                      hasHover
                      emptyState={
                        <EmptyState
                          title={`No Rails found in ${networkConfig.label}`}
                          description="Create a Rail on the Main Board to start tracking discipline activity."
                          isCompact
                        />
                      }
                    />
                  </VStack>
                </Card>

                {/* Most Active Rails */}
                <Card>
                  <VStack gap={3}>
                    <VStack gap={1}>
                      <Heading level={2}>Most Active Rails</Heading>
                      <Text type="supporting" color="secondary">
                        Ranked by active status, total escrowed collateral, and recorded Live Trade
                        volume.
                      </Text>
                    </VStack>
                    <Table
                      data={analytics.topActiveRails}
                      columns={topRailColumns}
                      idKey="pda"
                      density="compact"
                      hasHover
                      emptyState={
                        <EmptyState
                          title="No active Rails yet"
                          description="On-chain Rails will appear here as soon as they are created."
                          isCompact
                        />
                      }
                    />
                  </VStack>
                </Card>

                {/* Recent Recorded Live Trades */}
                <Card>
                  <VStack gap={3}>
                    <VStack gap={1}>
                      <Heading level={2}>Recent Recorded Live Trades</Heading>
                      <Text type="supporting" color="secondary">
                        Verified Outcome Share trades captured from confirmed Solana transactions.
                      </Text>
                    </VStack>
                    <Table
                      data={analytics.recentLiveTrades}
                      columns={recentTradeColumns}
                      idKey="id"
                      density="compact"
                      hasHover
                      emptyState={
                        <EmptyState
                          title={
                            analytics.enrichmentDegraded
                              ? "Live Trade history unavailable"
                              : "No recorded Live Trades yet"
                          }
                          description={
                            analytics.enrichmentDegraded
                              ? "Solana on-chain totals are still live above; trade snapshots will appear once enrichment reconnects."
                              : "Execute a Live Trade on any launched Rail to record it here."
                          }
                          isCompact
                        />
                      }
                    />
                  </VStack>
                </Card>

                {/* Verified Resolver Track Record */}
                <Card>
                  <VStack gap={3}>
                    <VStack gap={1}>
                      <Heading level={2}>Verified Resolver Track Record</Heading>
                      <Text type="supporting" color="secondary">
                        Settlement history and escrowed collateral managed by recognized Verified
                        Resolvers.
                      </Text>
                    </VStack>
                    <Table
                      data={analytics.verifiedResolvers}
                      columns={resolverColumns}
                      idKey="pubkey"
                      density="compact"
                      hasHover
                      emptyState={
                        <EmptyState
                          title={
                            analytics.enrichmentDegraded
                              ? "Verified Resolver directory unavailable"
                              : `No Verified Resolvers listed for ${networkConfig.label}`
                          }
                          description={
                            analytics.enrichmentDegraded
                              ? "Solana-only fallback is active."
                              : "Verified Resolvers registered for this mode will appear here with their settlement record."
                          }
                          isCompact
                        />
                      }
                    />
                  </VStack>
                </Card>
              </>
            ) : null}
          </VStack>
        </LayoutContent>
      }
    />
  );
}
