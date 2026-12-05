import bs58 from "bs58";
import { buildRailMetadataSignMessage } from "./metadata-signing";
import type { NetworkId } from "./network-constants";

export interface VerifiedResolver {
  pubkey: string;
  network: NetworkId;
  displayName: string;
  role: string;
  xHandle: string | null;
  avatarUrl: string | null;
  isActive: boolean;
}

export interface RailMetadata {
  betVaultPda: string;
  network: NetworkId;
  title: string | null;
  streamUrl: string | null;
  venue: string | null;
  scoreA: number | null;
  scoreB: number | null;
  raceTarget: number | null;
  frameNote: string | null;
  createdAt?: string | null;
  updatedAt: string;
  updatedBy: string | null;
}

export type OddsSnapshotEventType = "launch" | "trade" | "resolve";
export type OddsSnapshotTradeSide = "yes" | "no" | "flip_yes" | "flip_no";

export interface OddsSnapshot {
  id: number;
  betVaultPda: string;
  network: NetworkId;
  capturedAt: string;
  probA: number;
  potUsdc: number;
  eventType: OddsSnapshotEventType;
  tradeSide: OddsSnapshotTradeSide | null;
  tradeAmountUsdc: number | null;
  txSignature: string;
}

export interface BoardEnrichmentPayload {
  network: NetworkId;
  degraded: boolean;
  verifiedResolvers: Record<string, VerifiedResolver>;
  railMetadata: Record<string, RailMetadata>;
  oddsSnapshots: Record<string, OddsSnapshot[]>;
}

export interface SingleRailEnrichmentPayload {
  network: NetworkId;
  pda: string;
  degraded: boolean;
  verifiedResolvers: Record<string, VerifiedResolver>;
  railMetadata: RailMetadata | null;
  oddsSnapshots: OddsSnapshot[];
}

export function createEmptyBoardEnrichment(
  network: NetworkId,
  degraded = false,
): BoardEnrichmentPayload {
  return {
    network,
    degraded,
    verifiedResolvers: {},
    railMetadata: {},
    oddsSnapshots: {},
  };
}

export function createEmptySingleRailEnrichment(
  network: NetworkId,
  pda: string,
  degraded = false,
): SingleRailEnrichmentPayload {
  return {
    network,
    pda,
    degraded,
    verifiedResolvers: {},
    railMetadata: null,
    oddsSnapshots: [],
  };
}

export function hasLiveFrameScore(
  metadata: RailMetadata | null | undefined,
): metadata is RailMetadata & { scoreA: number; scoreB: number } {
  return (
    metadata != null &&
    typeof metadata.scoreA === "number" &&
    typeof metadata.scoreB === "number" &&
    Number.isFinite(metadata.scoreA) &&
    Number.isFinite(metadata.scoreB) &&
    metadata.scoreA >= 0 &&
    metadata.scoreB >= 0
  );
}

export function formatLiveFrameScore(
  metadata: RailMetadata | null | undefined,
): string | null {
  if (!hasLiveFrameScore(metadata)) return null;
  const base = `${metadata.scoreA}–${metadata.scoreB}`;
  if (typeof metadata.raceTarget === "number" && metadata.raceTarget > 0) {
    return `${base} (Race to ${metadata.raceTarget})`;
  }
  return base;
}

export async function fetchBoardEnrichment(
  network: NetworkId,
): Promise<BoardEnrichmentPayload> {
  try {
    const res = await fetch(`/api/rails/enrichment?network=${encodeURIComponent(network)}`, {
      cache: "no-store",
    });
    if (!res.ok) {
      return createEmptyBoardEnrichment(network, true);
    }
    const data = (await res.json()) as Partial<BoardEnrichmentPayload>;
    return {
      network,
      degraded: Boolean(data.degraded),
      verifiedResolvers: data.verifiedResolvers ?? {},
      railMetadata: data.railMetadata ?? {},
      oddsSnapshots: data.oddsSnapshots ?? {},
    };
  } catch {
    return createEmptyBoardEnrichment(network, true);
  }
}

export async function fetchSingleRailEnrichment(
  network: NetworkId,
  pda: string,
): Promise<SingleRailEnrichmentPayload> {
  try {
    const res = await fetch(
      `/api/rails/${encodeURIComponent(pda)}/enrichment?network=${encodeURIComponent(network)}`,
      { cache: "no-store" },
    );
    if (!res.ok) {
      return createEmptySingleRailEnrichment(network, pda, true);
    }
    const data = (await res.json()) as Partial<SingleRailEnrichmentPayload>;
    return {
      network,
      pda,
      degraded: Boolean(data.degraded),
      verifiedResolvers: data.verifiedResolvers ?? {},
      railMetadata: data.railMetadata ?? null,
      oddsSnapshots: data.oddsSnapshots ?? [],
    };
  } catch {
    return createEmptySingleRailEnrichment(network, pda, true);
  }
}

export interface RecordRailSnapshotParams {
  network: NetworkId;
  pda: string;
  txSignature: string;
  eventType: OddsSnapshotEventType;
  tradeSide?: OddsSnapshotTradeSide | null;
  tradeAmountUsdc?: number | null;
}

export async function recordRailSnapshot(
  params: RecordRailSnapshotParams,
): Promise<{ ok: boolean; deduplicated?: boolean; snapshot?: OddsSnapshot | null }> {
  try {
    const res = await fetch(
      `/api/rails/${encodeURIComponent(params.pda)}/snapshot`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          network: params.network,
          txSignature: params.txSignature,
          eventType: params.eventType,
          tradeSide: params.tradeSide ?? null,
          tradeAmountUsdc: params.tradeAmountUsdc ?? null,
        }),
      },
    );
    if (!res.ok) {
      return { ok: false };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      deduplicated?: boolean;
      snapshot?: OddsSnapshot | null;
    };
    return {
      ok: Boolean(data.ok),
      deduplicated: data.deduplicated,
      snapshot: data.snapshot ?? null,
    };
  } catch {
    return { ok: false };
  }
}

export interface SubmitSignedRailMetadataParams {
  pda: string;
  network: NetworkId;
  signer: string;
  signMessage: (message: Uint8Array) => Promise<Uint8Array>;
  title?: string | null;
  streamUrl: string | null;
  venue: string | null;
  scoreA: number | null;
  scoreB: number | null;
  raceTarget: number | null;
  frameNote: string | null;
}

export interface SubmitSignedRailMetadataResult {
  ok: boolean;
  degraded?: boolean;
  metadata?: RailMetadata | null;
  error?: string;
}

export async function submitSignedRailMetadata(
  params: SubmitSignedRailMetadataParams,
): Promise<SubmitSignedRailMetadataResult> {
  try {
    const timestamp = Date.now();
    const message = buildRailMetadataSignMessage({
      pda: params.pda,
      network: params.network,
      timestamp,
      title: params.title ?? null,
      streamUrl: params.streamUrl,
      venue: params.venue,
      scoreA: params.scoreA,
      scoreB: params.scoreB,
      raceTarget: params.raceTarget,
      frameNote: params.frameNote,
    });
    const sigBytes = await params.signMessage(new TextEncoder().encode(message));
    const signature = bs58.encode(sigBytes);

    const res = await fetch(`/api/rails/${encodeURIComponent(params.pda)}/metadata`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        network: params.network,
        signer: params.signer,
        signature,
        timestamp,
        title: params.title ?? null,
        streamUrl: params.streamUrl,
        venue: params.venue,
        scoreA: params.scoreA,
        scoreB: params.scoreB,
        raceTarget: params.raceTarget,
        frameNote: params.frameNote,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      degraded?: boolean;
      metadata?: RailMetadata | null;
      error?: string;
    };

    if (!res.ok) {
      return {
        ok: false,
        error: data.error ?? `Metadata update failed (${res.status}).`,
      };
    }

    return {
      ok: Boolean(data.ok),
      degraded: data.degraded,
      metadata: data.metadata ?? null,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to sign or save metadata update.",
    };
  }
}
