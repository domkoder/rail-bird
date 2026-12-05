import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { NetworkId } from "./network-constants";
import {
  createEmptyBoardEnrichment,
  createEmptySingleRailEnrichment,
  type BoardEnrichmentPayload,
  type OddsSnapshot,
  type OddsSnapshotEventType,
  type OddsSnapshotTradeSide,
  type RailMetadata,
  type SingleRailEnrichmentPayload,
  type VerifiedResolver,
} from "./enrichment";

const VERIFIED_RESOLVER_COLUMNS =
  "pubkey, network, display_name, role, x_handle, avatar_url, is_active";
const RAIL_METADATA_COLUMNS =
  "bet_vault_pda, network, title, stream_url, venue, score_a, score_b, race_target, frame_note, created_at, updated_at, updated_by";
const RAIL_METADATA_LEGACY_COLUMNS =
  "bet_vault_pda, network, stream_url, venue, score_a, score_b, race_target, frame_note, updated_at, updated_by";

function isMissingColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    /does not exist|could not find the .* column/i.test(error.message ?? "")
  );
}
const ODDS_SNAPSHOT_COLUMNS =
  "id, bet_vault_pda, network, captured_at, prob_a, pot_usdc, event_type, trade_side, trade_amount_usdc, tx_signature";

const MAX_BOARD_SNAPSHOTS = 1000;
const MAX_ANALYTICS_SNAPSHOTS = 2000;

interface VerifiedResolverRow {
  pubkey: string;
  network: NetworkId;
  display_name: string;
  role: string;
  x_handle: string | null;
  avatar_url: string | null;
  is_active: boolean;
}

interface RailMetadataRow {
  bet_vault_pda: string;
  network: NetworkId;
  title?: string | null;
  stream_url: string | null;
  venue: string | null;
  score_a: number | null;
  score_b: number | null;
  race_target: number | null;
  frame_note: string | null;
  created_at?: string | null;
  updated_at: string;
  updated_by: string | null;
}

interface OddsSnapshotRow {
  id: number;
  bet_vault_pda: string;
  network: NetworkId;
  captured_at: string;
  prob_a: number;
  pot_usdc: number;
  event_type: OddsSnapshotEventType;
  trade_side: OddsSnapshotTradeSide | null;
  trade_amount_usdc: number | null;
  tx_signature: string;
}

function mapVerifiedResolver(row: VerifiedResolverRow): VerifiedResolver {
  return {
    pubkey: row.pubkey,
    network: row.network,
    displayName: row.display_name,
    role: row.role,
    xHandle: row.x_handle,
    avatarUrl: row.avatar_url,
    isActive: row.is_active,
  };
}

function mapRailMetadata(row: RailMetadataRow): RailMetadata {
  return {
    betVaultPda: row.bet_vault_pda,
    network: row.network,
    title: row.title ?? null,
    streamUrl: row.stream_url,
    venue: row.venue,
    scoreA: row.score_a,
    scoreB: row.score_b,
    raceTarget: row.race_target,
    frameNote: row.frame_note,
    createdAt: row.created_at ?? row.updated_at,
    updatedAt: row.updated_at,
    updatedBy: row.updated_by,
  };
}

function mapOddsSnapshot(row: OddsSnapshotRow): OddsSnapshot {
  return {
    id: row.id,
    betVaultPda: row.bet_vault_pda,
    network: row.network,
    capturedAt: row.captured_at,
    probA: row.prob_a,
    potUsdc: row.pot_usdc,
    eventType: row.event_type,
    tradeSide: row.trade_side,
    tradeAmountUsdc: row.trade_amount_usdc,
    txSignature: row.tx_signature,
  };
}

function indexVerifiedResolvers(
  rows: VerifiedResolverRow[] | null,
): Record<string, VerifiedResolver> {
  const result: Record<string, VerifiedResolver> = {};
  for (const row of rows ?? []) {
    result[row.pubkey] = mapVerifiedResolver(row);
  }
  return result;
}

/**
 * Public read-only Supabase client (strictly publishable/anon key so RLS
 * public-read policies are always enforced and secret keys are never used on reads).
 */
export function createSupabaseReadClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !key) {
    return null;
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * Server-only Supabase write client using SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY.
 * Must only be called after cryptographic signature or on-chain transaction verification.
 */
export function createSupabaseAdminClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key =
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !key) {
    return null;
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export async function readBoardEnrichment(
  network: NetworkId,
  client: SupabaseClient | null = createSupabaseReadClient(),
): Promise<BoardEnrichmentPayload> {
  if (!client) {
    return createEmptyBoardEnrichment(network, true);
  }

  try {
    const [resolversRes, initialMetadataRes, snapshotsRes] = await Promise.all([
      client
        .from("verified_resolvers")
        .select(VERIFIED_RESOLVER_COLUMNS)
        .eq("network", network)
        .eq("is_active", true)
        .retry(false),
      client
        .from("rail_metadata")
        .select(RAIL_METADATA_COLUMNS)
        .eq("network", network)
        .retry(false),
      client
        .from("odds_snapshots")
        .select(ODDS_SNAPSHOT_COLUMNS)
        .eq("network", network)
        .order("captured_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(MAX_BOARD_SNAPSHOTS)
        .retry(false),
    ]);

    const metadataRes = isMissingColumnError(initialMetadataRes.error)
      ? await client
          .from("rail_metadata")
          .select(RAIL_METADATA_LEGACY_COLUMNS)
          .eq("network", network)
          .retry(false)
      : initialMetadataRes;

    if (resolversRes.error || metadataRes.error || snapshotsRes.error) {
      return createEmptyBoardEnrichment(network, true);
    }

    const verifiedResolvers = indexVerifiedResolvers(
      resolversRes.data as VerifiedResolverRow[] | null,
    );

    const railMetadata: Record<string, RailMetadata> = {};
    for (const row of (metadataRes.data ?? []) as RailMetadataRow[]) {
      railMetadata[row.bet_vault_pda] = mapRailMetadata(row);
    }

    const oddsSnapshots: Record<string, OddsSnapshot[]> = {};
    for (const row of (snapshotsRes.data ?? []) as OddsSnapshotRow[]) {
      const mapped = mapOddsSnapshot(row);
      const list = oddsSnapshots[mapped.betVaultPda] ?? [];
      list.push(mapped);
      oddsSnapshots[mapped.betVaultPda] = list;
    }

    return {
      network,
      degraded: false,
      verifiedResolvers,
      railMetadata,
      oddsSnapshots,
    };
  } catch {
    return createEmptyBoardEnrichment(network, true);
  }
}

export async function readSingleRailEnrichment(
  network: NetworkId,
  pda: string,
  client: SupabaseClient | null = createSupabaseReadClient(),
): Promise<SingleRailEnrichmentPayload> {
  if (!client) {
    return createEmptySingleRailEnrichment(network, pda, true);
  }

  try {
    const [resolversRes, initialMetadataRes, snapshotsRes] = await Promise.all([
      client
        .from("verified_resolvers")
        .select(VERIFIED_RESOLVER_COLUMNS)
        .eq("network", network)
        .eq("is_active", true)
        .retry(false),
      client
        .from("rail_metadata")
        .select(RAIL_METADATA_COLUMNS)
        .eq("network", network)
        .eq("bet_vault_pda", pda)
        .maybeSingle()
        .retry(false),
      client
        .from("odds_snapshots")
        .select(ODDS_SNAPSHOT_COLUMNS)
        .eq("network", network)
        .eq("bet_vault_pda", pda)
        .order("captured_at", { ascending: true })
        .order("id", { ascending: true })
        .retry(false),
    ]);

    const metadataRes = isMissingColumnError(initialMetadataRes.error)
      ? await client
          .from("rail_metadata")
          .select(RAIL_METADATA_LEGACY_COLUMNS)
          .eq("network", network)
          .eq("bet_vault_pda", pda)
          .maybeSingle()
          .retry(false)
      : initialMetadataRes;

    if (resolversRes.error || metadataRes.error || snapshotsRes.error) {
      return createEmptySingleRailEnrichment(network, pda, true);
    }

    const verifiedResolvers = indexVerifiedResolvers(
      resolversRes.data as VerifiedResolverRow[] | null,
    );
    const metadataRow = metadataRes.data as RailMetadataRow | null;
    const railMetadata = metadataRow ? mapRailMetadata(metadataRow) : null;
    const oddsSnapshots = ((snapshotsRes.data ?? []) as OddsSnapshotRow[]).map(mapOddsSnapshot);

    return {
      network,
      pda,
      degraded: false,
      verifiedResolvers,
      railMetadata,
      oddsSnapshots,
    };
  } catch {
    return createEmptySingleRailEnrichment(network, pda, true);
  }
}


/**
 * Reads Supabase enrichment for `/api/analytics` with per-table failure isolation
 * (ADR-0002) and newest-first `odds_snapshots` ordering so recent Live Trades are
 * always captured. Strictly uses the public publishable/anon key.
 */
export async function readAnalyticsEnrichment(
  network: NetworkId,
  client: SupabaseClient | null = createSupabaseReadClient(),
): Promise<BoardEnrichmentPayload> {
  if (!client) {
    return createEmptyBoardEnrichment(network, true);
  }

  let degraded = false;

  const [resolversOutcome, metadataOutcome, snapshotsOutcome] = await Promise.allSettled([
    client
      .from("verified_resolvers")
      .select(VERIFIED_RESOLVER_COLUMNS)
      .eq("network", network)
      .eq("is_active", true)
      .retry(false),
    (async () => {
      const initial = await client
        .from("rail_metadata")
        .select(RAIL_METADATA_COLUMNS)
        .eq("network", network)
        .retry(false);
      if (isMissingColumnError(initial.error)) {
        return client
          .from("rail_metadata")
          .select(RAIL_METADATA_LEGACY_COLUMNS)
          .eq("network", network)
          .retry(false);
      }
      return initial;
    })(),
    client
      .from("odds_snapshots")
      .select(ODDS_SNAPSHOT_COLUMNS)
      .eq("network", network)
      .eq("event_type", "trade")
      .order("captured_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(MAX_ANALYTICS_SNAPSHOTS)
      .retry(false),
  ]);

  let verifiedResolvers: Record<string, VerifiedResolver> = {};
  if (resolversOutcome.status === "fulfilled" && !resolversOutcome.value.error) {
    verifiedResolvers = indexVerifiedResolvers(
      resolversOutcome.value.data as VerifiedResolverRow[] | null,
    );
  } else {
    degraded = true;
  }

  const railMetadata: Record<string, RailMetadata> = {};
  if (metadataOutcome.status === "fulfilled" && !metadataOutcome.value.error) {
    for (const row of (metadataOutcome.value.data ?? []) as RailMetadataRow[]) {
      railMetadata[row.bet_vault_pda] = mapRailMetadata(row);
    }
  } else {
    degraded = true;
  }

  const oddsSnapshots: Record<string, OddsSnapshot[]> = {};
  if (snapshotsOutcome.status === "fulfilled" && !snapshotsOutcome.value.error) {
    for (const row of (snapshotsOutcome.value.data ?? []) as OddsSnapshotRow[]) {
      const mapped = mapOddsSnapshot(row);
      const list = oddsSnapshots[mapped.betVaultPda] ?? [];
      list.push(mapped);
      oddsSnapshots[mapped.betVaultPda] = list;
    }
  } else {
    degraded = true;
  }

  return {
    network,
    degraded,
    verifiedResolvers,
    railMetadata,
    oddsSnapshots,
  };
}
