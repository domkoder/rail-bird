import type { NetworkId } from "./network-constants";
import type {
  BoardEnrichmentPayload,
  OddsSnapshot,
  OddsSnapshotTradeSide,
} from "./enrichment";
import { formatShortKey, type RailLifecycleKey } from "./match-format";
import { isCompletedRailStatus, type BoardRail, type RailTier } from "./rails-board";

export interface AnalyticsKpis {
  totalRails: number;
  activeRails: number;
  liveTradingRails: number;
  openingStakesRails: number;
  settledRails: number;
  verifiedRails: number;
  communityRails: number;
  totalEscrowedUsdc: number;
  totalOpeningBackers: number;
  recordedLiveTrades: number;
  recordedTradeVolumeUsdc: number;
}

export type DisciplineBreakdownRow = {
  discipline: string;
  totalRails: number;
  activeRails: number;
  liveTradingRails: number;
  escrowedUsdc: number;
  recordedLiveTrades: number;
  recordedTradeVolumeUsdc: number;
};

export type TopActiveRailRow = {
  pda: string;
  title: string | null;
  matchTitle: string;
  discipline: string;
  race: string;
  statusKey: RailLifecycleKey;
  statusLabel: string;
  statusTone: "positive" | "warning" | "negative" | "neutral";
  tier: RailTier;
  resolverPubkey: string;
  resolverName: string | null;
  escrowedUsdc: number;
  commitCount: number;
  recordedLiveTrades: number;
  recordedTradeVolumeUsdc: number;
  yesPct: number;
  noPct: number;
};

export type RecentLiveTradeRow = {
  id: number;
  betVaultPda: string;
  matchTitle: string;
  railTitle: string | null;
  discipline: string | null;
  capturedAt: string;
  tradeSide: OddsSnapshotTradeSide | null;
  tradeAmountUsdc: number;
  probA: number;
  potUsdc: number;
  txSignature: string;
};

export type VerifiedResolverTrackRecordRow = {
  pubkey: string;
  displayName: string;
  role: string;
  xHandle: string | null;
  totalRails: number;
  activeRails: number;
  settledRails: number;
  voidedOrRefundingRails: number;
  escrowedUsdc: number;
  recordedLiveTrades: number;
};

export interface AnalyticsPayload {
  network: NetworkId;
  generatedAt: string;
  enrichmentDegraded: boolean;
  kpis: AnalyticsKpis;
  byDiscipline: DisciplineBreakdownRow[];
  topActiveRails: TopActiveRailRow[];
  recentLiveTrades: RecentLiveTradeRow[];
  verifiedResolvers: VerifiedResolverTrackRecordRow[];
}

const MAX_TOP_RAILS = 10;
const MAX_RECENT_TRADES = 20;

function roundUsdc(value: number): number {
  return Math.round(value * 100) / 100;
}

export function aggregateAnalytics(
  network: NetworkId,
  rails: BoardRail[],
  enrichment: BoardEnrichmentPayload,
  generatedAt = new Date().toISOString(),
): AnalyticsPayload {
  const railByPda = new Map<string, BoardRail>();
  for (const rail of rails) {
    railByPda.set(rail.pda, rail);
  }

  // Gather per-Rail trade counts & volumes, and flat list of trade snapshots
  const tradesByPda = new Map<string, { count: number; volumeUsdc: number }>();
  const allTradeSnapshots: OddsSnapshot[] = [];

  for (const snapshots of Object.values(enrichment.oddsSnapshots)) {
    for (const snap of snapshots) {
      if (snap.eventType !== "trade") continue;
      allTradeSnapshots.push(snap);
      const amount =
        typeof snap.tradeAmountUsdc === "number" && Number.isFinite(snap.tradeAmountUsdc)
          ? Math.max(0, snap.tradeAmountUsdc)
          : 0;
      const entry = tradesByPda.get(snap.betVaultPda) ?? { count: 0, volumeUsdc: 0 };
      entry.count += 1;
      entry.volumeUsdc += amount;
      tradesByPda.set(snap.betVaultPda, entry);
    }
  }

  // Headline KPIs & groupings
  let activeRails = 0;
  let liveTradingRails = 0;
  let openingStakesRails = 0;
  let settledRails = 0;
  let verifiedRails = 0;
  let totalEscrowedUsdc = 0;
  let totalOpeningBackers = 0;

  const disciplineMap = new Map<string, DisciplineBreakdownRow>();
  const resolverMap = new Map<string, VerifiedResolverTrackRecordRow>();

  for (const resolver of Object.values(enrichment.verifiedResolvers)) {
    if (!resolver.isActive) continue;
    resolverMap.set(resolver.pubkey, {
      pubkey: resolver.pubkey,
      displayName: resolver.displayName,
      role: resolver.role,
      xHandle: resolver.xHandle,
      totalRails: 0,
      activeRails: 0,
      settledRails: 0,
      voidedOrRefundingRails: 0,
      escrowedUsdc: 0,
      recordedLiveTrades: 0,
    });
  }

  const topRailCandidates: TopActiveRailRow[] = [];

  for (const rail of rails) {
    const completed = isCompletedRailStatus(rail.status.key);
    const isLive = rail.status.key === "live-trading";
    const isOpening =
      rail.status.key === "opening-stakes" || rail.status.key === "ready-to-launch";
    const isSettled = rail.status.key === "settled";
    const isVoidedOrRefunding =
      rail.status.key === "voided" || rail.status.key === "refunding";

    if (!completed) activeRails += 1;
    if (isLive) liveTradingRails += 1;
    if (isOpening) openingStakesRails += 1;
    if (isSettled) settledRails += 1;

    const verifiedCandidate = enrichment.verifiedResolvers[rail.resolver];
    const verifiedResolver =
      verifiedCandidate && verifiedCandidate.isActive ? verifiedCandidate : null;
    if (verifiedResolver) verifiedRails += 1;

    totalEscrowedUsdc += rail.potUsdc;
    totalOpeningBackers += rail.commitCount;

    const railTrades = tradesByPda.get(rail.pda) ?? { count: 0, volumeUsdc: 0 };

    // Discipline aggregation
    const discKey = rail.match.discipline;
    const discRow = disciplineMap.get(discKey) ?? {
      discipline: discKey,
      totalRails: 0,
      activeRails: 0,
      liveTradingRails: 0,
      escrowedUsdc: 0,
      recordedLiveTrades: 0,
      recordedTradeVolumeUsdc: 0,
    };
    discRow.totalRails += 1;
    if (!completed) discRow.activeRails += 1;
    if (isLive) discRow.liveTradingRails += 1;
    discRow.escrowedUsdc += rail.potUsdc;
    discRow.recordedLiveTrades += railTrades.count;
    discRow.recordedTradeVolumeUsdc += railTrades.volumeUsdc;
    disciplineMap.set(discKey, discRow);

    // Verified Resolver track record
    if (verifiedResolver) {
      const resRow = resolverMap.get(verifiedResolver.pubkey);
      if (resRow) {
        resRow.totalRails += 1;
        if (!completed) resRow.activeRails += 1;
        if (isSettled) resRow.settledRails += 1;
        if (isVoidedOrRefunding) resRow.voidedOrRefundingRails += 1;
        resRow.escrowedUsdc += rail.potUsdc;
        resRow.recordedLiveTrades += railTrades.count;
      }
    }

    const metadata = enrichment.railMetadata[rail.pda] ?? null;
    topRailCandidates.push({
      pda: rail.pda,
      title: metadata?.title ?? null,
      matchTitle: rail.match.displayTitle,
      discipline: rail.match.discipline,
      race: rail.match.race,
      statusKey: rail.status.key,
      statusLabel: rail.status.label,
      statusTone: rail.status.tone,
      tier: verifiedResolver ? "verified" : "community",
      resolverPubkey: rail.resolver,
      resolverName: verifiedResolver?.displayName ?? null,
      escrowedUsdc: roundUsdc(rail.potUsdc),
      commitCount: rail.commitCount,
      recordedLiveTrades: railTrades.count,
      recordedTradeVolumeUsdc: roundUsdc(railTrades.volumeUsdc),
      yesPct: rail.odds.yesPct,
      noPct: rail.odds.noPct,
    });
  }

  const recordedLiveTrades = allTradeSnapshots.length;
  const recordedTradeVolumeUsdc = roundUsdc(
    allTradeSnapshots.reduce(
      (sum, snap) =>
        sum +
        (typeof snap.tradeAmountUsdc === "number" && Number.isFinite(snap.tradeAmountUsdc)
          ? Math.max(0, snap.tradeAmountUsdc)
          : 0),
      0,
    ),
  );

  const byDiscipline = Array.from(disciplineMap.values())
    .map((row) => ({
      ...row,
      escrowedUsdc: roundUsdc(row.escrowedUsdc),
      recordedTradeVolumeUsdc: roundUsdc(row.recordedTradeVolumeUsdc),
    }))
    .sort((a, b) => {
      if (b.escrowedUsdc !== a.escrowedUsdc) return b.escrowedUsdc - a.escrowedUsdc;
      if (b.recordedLiveTrades !== a.recordedLiveTrades) {
        return b.recordedLiveTrades - a.recordedLiveTrades;
      }
      if (b.totalRails !== a.totalRails) return b.totalRails - a.totalRails;
      return a.discipline.localeCompare(b.discipline);
    });

  const topActiveRails = topRailCandidates
    .sort((a, b) => {
      const aCompleted = isCompletedRailStatus(a.statusKey) ? 1 : 0;
      const bCompleted = isCompletedRailStatus(b.statusKey) ? 1 : 0;
      if (aCompleted !== bCompleted) return aCompleted - bCompleted;
      const aActivity = a.escrowedUsdc + a.recordedTradeVolumeUsdc;
      const bActivity = b.escrowedUsdc + b.recordedTradeVolumeUsdc;
      if (bActivity !== aActivity) return bActivity - aActivity;
      if (b.recordedLiveTrades !== a.recordedLiveTrades) {
        return b.recordedLiveTrades - a.recordedLiveTrades;
      }
      return b.commitCount - a.commitCount;
    })
    .slice(0, MAX_TOP_RAILS);

  const recentLiveTrades: RecentLiveTradeRow[] = [...allTradeSnapshots]
    .sort((a, b) => {
      const tsDiff = Date.parse(b.capturedAt) - Date.parse(a.capturedAt);
      if (Number.isFinite(tsDiff) && tsDiff !== 0) return tsDiff;
      return b.id - a.id;
    })
    .slice(0, MAX_RECENT_TRADES)
    .map((snap) => {
      const rail = railByPda.get(snap.betVaultPda);
      const metadata = enrichment.railMetadata[snap.betVaultPda] ?? null;
      return {
        id: snap.id,
        betVaultPda: snap.betVaultPda,
        matchTitle: rail?.match.displayTitle ?? formatShortKey(snap.betVaultPda),
        railTitle: metadata?.title ?? null,
        discipline: rail?.match.discipline ?? null,
        capturedAt: snap.capturedAt,
        tradeSide: snap.tradeSide,
        tradeAmountUsdc: roundUsdc(
          typeof snap.tradeAmountUsdc === "number" && Number.isFinite(snap.tradeAmountUsdc)
            ? Math.max(0, snap.tradeAmountUsdc)
            : 0,
        ),
        probA: snap.probA,
        potUsdc: roundUsdc(snap.potUsdc),
        txSignature: snap.txSignature,
      };
    });

  const verifiedResolvers = Array.from(resolverMap.values())
    .map((row) => ({
      ...row,
      escrowedUsdc: roundUsdc(row.escrowedUsdc),
    }))
    .sort((a, b) => {
      if (b.settledRails !== a.settledRails) return b.settledRails - a.settledRails;
      if (b.totalRails !== a.totalRails) return b.totalRails - a.totalRails;
      if (b.escrowedUsdc !== a.escrowedUsdc) return b.escrowedUsdc - a.escrowedUsdc;
      return a.displayName.localeCompare(b.displayName);
    });

  return {
    network,
    generatedAt,
    enrichmentDegraded: enrichment.degraded,
    kpis: {
      totalRails: rails.length,
      activeRails,
      liveTradingRails,
      openingStakesRails,
      settledRails,
      verifiedRails,
      communityRails: rails.length - verifiedRails,
      totalEscrowedUsdc: roundUsdc(totalEscrowedUsdc),
      totalOpeningBackers,
      recordedLiveTrades,
      recordedTradeVolumeUsdc,
    },
    byDiscipline,
    topActiveRails,
    recentLiveTrades,
    verifiedResolvers,
  };
}

export async function fetchAnalytics(network: NetworkId): Promise<AnalyticsPayload> {
  const res = await fetch(`/api/analytics?network=${encodeURIComponent(network)}`, {
    cache: "no-store",
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Failed to load analytics (${res.status}).`);
  }
  return (await res.json()) as AnalyticsPayload;
}
