import {
  hasLiveFrameScore,
  type SingleRailEnrichmentPayload,
} from "./enrichment";
import { parseRaceTargetFromMatchRace } from "./fair-odds";
import {
  getRailLifecycleStatus,
  type RailLifecycleStatus,
} from "./match-format";
import { isNetworkId, type NetworkId } from "./network-constants";
import type { LoadedRailDetail } from "./rail-detail";
import { buildRailShareLinks } from "./rail-lifecycle";
import { getNetworkConfig } from "./solana-config";

export const OVERLAY_POLL_INTERVAL_MS = 10_000;
export const MIN_OVERLAY_POLL_INTERVAL_MS = 1_000;
export const MAX_OVERLAY_POLL_INTERVAL_MS = 60_000;

export function resolveOverlayPollIntervalMs(raw: string | null | undefined): number {
  if (!raw) return OVERLAY_POLL_INTERVAL_MS;
  const parsed = Number(raw.trim());
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return OVERLAY_POLL_INTERVAL_MS;
  }
  return Math.min(
    MAX_OVERLAY_POLL_INTERVAL_MS,
    Math.max(MIN_OVERLAY_POLL_INTERVAL_MS, Math.round(parsed)),
  );
}

export interface OverlayVerifiedResolver {
  displayName: string;
  role: string;
}

export interface OverlayLiveScore {
  scoreA: number;
  scoreB: number;
  summary: string;
  frameNote: string | null;
}

export interface OverlayViewModel {
  pda: string;
  title: string;
  discipline: string;
  raceLabel: string;
  playerA: string;
  playerB: string;
  yesPct: number;
  noPct: number;
  oddsSourceLabel: "Live Odds" | "Opening Odds";
  totalPotUsdc: number;
  formattedPot: string;
  status: RailLifecycleStatus;
  verifiedResolver: OverlayVerifiedResolver | null;
  liveScore: OverlayLiveScore | null;
  railUrl: string;
  isDegradedEnrichment: boolean;
}

export function resolveOverlayNetwork(raw: string | null | undefined): NetworkId {
  if (raw && isNetworkId(raw)) {
    return raw;
  }
  return "devnet";
}

export function formatOverlayRaceLabel(
  matchRace: string,
  metadataRaceTarget: number | null | undefined,
): string {
  if (typeof metadataRaceTarget === "number" && Number.isFinite(metadataRaceTarget) && metadataRaceTarget > 0) {
    return `Race to ${Math.floor(metadataRaceTarget)}`;
  }
  const parsed = parseRaceTargetFromMatchRace(matchRace);
  if (parsed !== null) {
    return `Race to ${parsed}`;
  }
  return matchRace.trim() || "Match";
}

export function formatOverlayPot(amountUsdc: number, symbol: string): string {
  return `$${amountUsdc.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${symbol}`;
}

export function deriveOverlayViewModel(input: {
  detail: LoadedRailDetail;
  enrichment: SingleRailEnrichmentPayload | null;
  network: NetworkId;
  origin: string;
  nowSecs?: number;
}): OverlayViewModel {
  const { detail, enrichment, network, origin, nowSecs = Math.floor(Date.now() / 1000) } = input;
  const networkConfig = getNetworkConfig(network);
  const metadata = enrichment?.railMetadata ?? null;

  const trimmedTitle = metadata?.title?.trim();
  const title = trimmedTitle ? trimmedTitle : detail.match.displayTitle;
  const raceLabel = formatOverlayRaceLabel(detail.match.race, metadata?.raceTarget);

  const resolverKey = detail.vault.resolver.toBase58();
  const verified = enrichment?.verifiedResolvers?.[resolverKey];
  const verifiedResolver =
    verified && verified.isActive
      ? { displayName: verified.displayName, role: verified.role }
      : null;

  const liveScore: OverlayLiveScore | null = hasLiveFrameScore(metadata)
    ? {
        scoreA: metadata.scoreA,
        scoreB: metadata.scoreB,
        summary: `${metadata.scoreA}–${metadata.scoreB}`,
        frameNote: metadata.frameNote?.trim() || null,
      }
    : null;

  const totalPotUsdc = detail.yesTotalUsdc + detail.noTotalUsdc;
  const status = getRailLifecycleStatus(detail.vault, nowSecs);
  const { railUrl } = buildRailShareLinks({
    origin,
    pda: detail.pda,
    cluster: networkConfig.solscanCluster,
  });

  return {
    pda: detail.pda,
    title,
    discipline: detail.match.discipline,
    raceLabel,
    playerA: detail.match.playerA,
    playerB: detail.match.playerB,
    yesPct: detail.odds.yesPct,
    noPct: detail.odds.noPct,
    oddsSourceLabel: detail.odds.source === "live-pool" ? "Live Odds" : "Opening Odds",
    totalPotUsdc,
    formattedPot: formatOverlayPot(totalPotUsdc, networkConfig.usdcSymbol),
    status,
    verifiedResolver,
    liveScore,
    railUrl,
    isDegradedEnrichment: Boolean(enrichment?.degraded),
  };
}
