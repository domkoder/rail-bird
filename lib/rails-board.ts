import { PublicKey } from "@solana/web3.js";
import type { BetVaultAccount, MarketAccount, PmAmmClient } from "@pm-amm/sdk";
import {
  DISCIPLINES,
  decodeOnChainName,
  getRailLifecycleStatus,
  parseRailBirdName,
  type Discipline,
  type ParsedMatch,
  type RailLifecycleKey,
  type RailLifecycleStatus,
} from "./match-format";
import { deriveRailOdds, fetchMarkets, type RailOdds } from "./pm-amm-helpers";
import {
  formatLiveFrameScore,
  type BoardEnrichmentPayload,
  type RailMetadata,
  type VerifiedResolver,
} from "./enrichment";

export type RailTier = "verified" | "community";
export type StatusFilterGroup = "all" | "live" | "opening" | "completed";
export type DisciplineFilter = "all" | Discipline;

export function isRailTier(value: string): value is RailTier {
  return value === "verified" || value === "community";
}

export function isStatusFilterGroup(value: string): value is StatusFilterGroup {
  return value === "all" || value === "live" || value === "opening" || value === "completed";
}

export function isDisciplineFilter(value: string): value is DisciplineFilter {
  return value === "all" || (DISCIPLINES as readonly string[]).includes(value);
}

export type BoardRail = {
  pda: string;
  marketPda: string | null;
  resolver: string;
  match: ParsedMatch;
  status: RailLifecycleStatus;
  odds: RailOdds;
  potUsdc: number;
  commitCount: number;
  commitEndTs: number;
  marketEndTs: number;
  launched: boolean;
};

export type EnrichedBoardRail = BoardRail & {
  tier: RailTier;
  verifiedResolver: VerifiedResolver | null;
  metadata: RailMetadata | null;
  liveFrameScore: string | null;
};

const DEFAULT_PUBKEY_STR = PublicKey.default.toBase58();

export function isCompletedRailStatus(key: RailLifecycleKey): boolean {
  return key === "settled" || key === "refunding" || key === "voided";
}

function resolveRailSortTimestamp(
  rail: BoardRail,
  metadata: RailMetadata | null,
  nowSecs: number,
): number {
  const iso = metadata?.createdAt ?? metadata?.updatedAt ?? null;
  if (iso) {
    const ms = Date.parse(iso);
    if (Number.isFinite(ms)) {
      return ms / 1000;
    }
  }
  // Legacy / on-chain-only Rails have no creation timestamp; clamp future commitEndTs
  // deadlines to (nowSecs - 1) so an open legacy deadline never outranks a newly created Rail.
  return Math.min(rail.commitEndTs, nowSecs - 1);
}

export function sortBoardRailsByRecency<T extends BoardRail>(
  rails: T[],
  getMetadata: (rail: T) => RailMetadata | null = () => null,
  nowSecs?: number,
): T[] {
  if (rails.length <= 1) return [...rails];
  const effectiveNowSecs = nowSecs ?? Math.floor(Date.now() / 1000);
  return [...rails].sort((a, b) => {
    const aCompleted = isCompletedRailStatus(a.status.key) ? 1 : 0;
    const bCompleted = isCompletedRailStatus(b.status.key) ? 1 : 0;
    if (aCompleted !== bCompleted) {
      return aCompleted - bCompleted;
    }
    const tsDiff =
      resolveRailSortTimestamp(b, getMetadata(b), effectiveNowSecs) -
      resolveRailSortTimestamp(a, getMetadata(a), effectiveNowSecs);
    if (tsDiff !== 0) return tsDiff;
    const deadlineDiff = b.commitEndTs - a.commitEndTs;
    if (deadlineDiff !== 0) return deadlineDiff;
    return b.potUsdc - a.potUsdc;
  });
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export async function fetchBoardRails(
  client: PmAmmClient,
  now = Math.floor(Date.now() / 1000),
): Promise<BoardRail[]> {
  const allVaults = await client.fetchAllBetVaults();

  const railEntries: Array<{
    pda: PublicKey;
    account: BetVaultAccount;
    match: ParsedMatch;
  }> = [];

  for (const entry of allVaults) {
    const rawName = decodeOnChainName(entry.account.name);
    const match = parseRailBirdName(rawName);
    if (!match.isRailBird) continue;
    railEntries.push({
      pda: entry.publicKey,
      account: entry.account,
      match,
    });
  }

  // Batch-fetch active pm-AMM pool accounts for all launched Rails
  const launchedMarketPdas: PublicKey[] = [];
  const marketIndexByPda = new Map<string, number>();

  for (const entry of railEntries) {
    const marketStr = entry.account.market.toBase58();
    if (entry.account.launched && marketStr !== DEFAULT_PUBKEY_STR && !marketIndexByPda.has(marketStr)) {
      marketIndexByPda.set(marketStr, launchedMarketPdas.length);
      launchedMarketPdas.push(entry.account.market);
    }
  }

  const fetchedMarkets: (MarketAccount | null)[] = [];
  for (const chunk of chunkArray(launchedMarketPdas, 100)) {
    const batch = await fetchMarkets(client, chunk);
    fetchedMarkets.push(...batch);
  }

  const rails: BoardRail[] = railEntries.map(({ pda, account, match }) => {
    const marketStr = account.market.toBase58();
    const hasMarket = account.launched && marketStr !== DEFAULT_PUBKEY_STR;
    const marketIdx = hasMarket ? marketIndexByPda.get(marketStr) : undefined;
    const market = marketIdx !== undefined ? fetchedMarkets[marketIdx] : null;

    const odds = deriveRailOdds(account, market, now);
    const status = getRailLifecycleStatus(account, now);
    const potRaw = account.yesTotal.toNumber() + account.noTotal.toNumber();

    return {
      pda: pda.toBase58(),
      marketPda: hasMarket ? marketStr : null,
      resolver: account.resolver.toBase58(),
      match,
      status,
      odds,
      potUsdc: potRaw / 1_000_000,
      commitCount: account.commitCount,
      commitEndTs: account.commitEndTs.toNumber(),
      marketEndTs: account.marketEndTs.toNumber(),
      launched: account.launched,
    };
  });

  return sortBoardRailsByRecency(rails);
}

export function matchesStatusFilter(
  key: RailLifecycleKey,
  filter: StatusFilterGroup,
): boolean {
  if (filter === "all") return true;
  if (filter === "live") {
    return key === "live-trading" || key === "awaiting-resolution";
  }
  if (filter === "opening") {
    return key === "opening-stakes" || key === "ready-to-launch";
  }
  return key === "settled" || key === "voided" || key === "refunding";
}

export function mergeBoardEnrichment(
  rails: BoardRail[],
  enrichment: BoardEnrichmentPayload,
  nowSecs?: number,
): EnrichedBoardRail[] {
  if (rails.length === 0) return [];
  const enriched = rails.map((rail) => {
    const candidate = enrichment.verifiedResolvers[rail.resolver];
    const verifiedResolver = candidate && candidate.isActive ? candidate : null;
    const metadata = enrichment.railMetadata[rail.pda] ?? null;

    return {
      ...rail,
      tier: verifiedResolver ? "verified" : "community",
      verifiedResolver,
      metadata,
      liveFrameScore: formatLiveFrameScore(metadata),
    } satisfies EnrichedBoardRail;
  });

  return sortBoardRailsByRecency(enriched, (rail) => rail.metadata, nowSecs);
}

export function splitRailsByTier(rails: EnrichedBoardRail[]): {
  verified: EnrichedBoardRail[];
  community: EnrichedBoardRail[];
} {
  const verified: EnrichedBoardRail[] = [];
  const community: EnrichedBoardRail[] = [];

  for (const rail of rails) {
    if (rail.tier === "verified") {
      verified.push(rail);
    } else {
      community.push(rail);
    }
  }

  return { verified, community };
}

export function filterBoardRails<T extends BoardRail>(
  rails: T[],
  filters: {
    discipline: DisciplineFilter;
    statusGroup: StatusFilterGroup;
  },
): T[] {
  return rails.filter((rail) => {
    if (filters.discipline !== "all" && rail.match.discipline !== filters.discipline) {
      return false;
    }
    if (!matchesStatusFilter(rail.status.key, filters.statusGroup)) {
      return false;
    }
    return true;
  });
}
