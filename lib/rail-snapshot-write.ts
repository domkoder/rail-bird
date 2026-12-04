import { Connection, PublicKey } from "@solana/web3.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import bs58 from "bs58";
import {
  DEVNET_USDC_MINT_STR,
  MAINNET_USDC_MINT_STR,
  PROGRAM_ID_STR,
  PUBLIC_RPC_URLS,
  isNetworkId,
  type NetworkId,
} from "./network-constants";
import type {
  OddsSnapshot,
  OddsSnapshotEventType,
  OddsSnapshotTradeSide,
} from "./enrichment";
import { MICRO_USDC } from "./live-trading";
import { deriveRailOdds } from "./pm-amm-helpers";
import { isValidSolanaPubkey } from "./rail-presets";
import { createSupabaseAdminClient } from "./supabase-server";

const DEFAULT_PUBKEY_STR = PublicKey.default.toBase58();
const ODDS_SNAPSHOT_COLUMNS =
  "id, bet_vault_pda, network, captured_at, prob_a, pot_usdc, event_type, trade_side, trade_amount_usdc, tx_signature";

const VALID_EVENT_TYPES = new Set<OddsSnapshotEventType>(["launch", "trade", "resolve"]);
const VALID_TRADE_SIDES = new Set<OddsSnapshotTradeSide>(["yes", "no", "flip_yes", "flip_no"]);

export interface VerifiedTxInfo {
  found: boolean;
  err: unknown;
  accountKeys: string[];
}

export interface OnChainSnapshotState {
  marketPda: string | null;
  probA: number;
  potUsdc: number;
}

export interface InsertSnapshotInput {
  betVaultPda: string;
  network: NetworkId;
  probA: number;
  potUsdc: number;
  eventType: OddsSnapshotEventType;
  tradeSide: OddsSnapshotTradeSide | null;
  tradeAmountUsdc: number | null;
  txSignature: string;
}

export interface InsertSnapshotResult {
  ok: boolean;
  deduplicated: boolean;
  degraded: boolean;
  snapshot: OddsSnapshot | null;
}

export interface RailSnapshotWriteDeps {
  verifyTransaction: (txSignature: string, network: NetworkId) => Promise<VerifiedTxInfo>;
  fetchOnChainState: (
    pda: string,
    network: NetworkId,
  ) => Promise<OnChainSnapshotState | null>;
  insertSnapshot: (input: InsertSnapshotInput) => Promise<InsertSnapshotResult>;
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

function mapRow(row: OddsSnapshotRow): OddsSnapshot {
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

function resolveServerRpcUrl(network: NetworkId): string {
  const configured =
    network === "devnet"
      ? process.env.SOLANA_DEVNET_RPC_URL?.trim()
      : process.env.SOLANA_MAINNET_RPC_URL?.trim();
  return configured || PUBLIC_RPC_URLS[network];
}

function isValidTxSignature(sig: string): boolean {
  if (!sig) return false;
  try {
    return bs58.decode(sig).length === 64;
  } catch {
    return false;
  }
}

async function defaultVerifyTransaction(
  txSignature: string,
  network: NetworkId,
): Promise<VerifiedTxInfo> {
  const connection = new Connection(resolveServerRpcUrl(network), "confirmed");
  const tx = await connection.getTransaction(txSignature, {
    commitment: "confirmed",
    maxSupportedTransactionVersion: 0,
  });

  if (!tx) {
    return { found: false, err: null, accountKeys: [] };
  }

  const keys = new Set<string>();
  const msg = tx.transaction.message;
  if ("staticAccountKeys" in msg) {
    for (const k of msg.staticAccountKeys) keys.add(k.toBase58());
  } else if ("accountKeys" in msg) {
    for (const k of (msg as { accountKeys: PublicKey[] }).accountKeys) {
      keys.add(k.toBase58());
    }
  }
  const loaded = tx.meta?.loadedAddresses;
  if (loaded) {
    for (const k of loaded.writable) keys.add(k.toBase58());
    for (const k of loaded.readonly) keys.add(k.toBase58());
  }

  return {
    found: true,
    err: tx.meta?.err ?? null,
    accountKeys: Array.from(keys),
  };
}

async function defaultFetchOnChainState(
  pda: string,
  network: NetworkId,
): Promise<OnChainSnapshotState | null> {
  const { PmAmmClient } = await import("@pm-amm/sdk");
  const programId = new PublicKey(PROGRAM_ID_STR);
  const usdcMint = new PublicKey(
    network === "devnet" ? DEVNET_USDC_MINT_STR : MAINNET_USDC_MINT_STR,
  );
  const connection = new Connection(resolveServerRpcUrl(network), "confirmed");
  const client = PmAmmClient.readOnly(connection, programId, usdcMint, {
    commitment: "confirmed",
  });

  const vaultPda = new PublicKey(pda);
  const vault = await client.fetchBetVault(vaultPda);
  if (!vault) {
    return null;
  }

  const marketStr = vault.market.toBase58();
  const hasMarket = vault.launched && marketStr !== DEFAULT_PUBKEY_STR;
  const market = hasMarket ? await client.fetchMarket(vault.market) : null;

  const odds = deriveRailOdds(vault, market);
  const probA = Math.max(0, Math.min(1, odds.yesPrice));
  const potUsdc = Math.max(
    0,
    (vault.yesTotal.toNumber() + vault.noTotal.toNumber()) / MICRO_USDC,
  );

  return {
    marketPda: hasMarket ? marketStr : null,
    probA,
    potUsdc,
  };
}

export async function insertOddsSnapshotRow(
  admin: SupabaseClient,
  input: InsertSnapshotInput,
): Promise<InsertSnapshotResult> {
  const { data, error } = await admin
    .from("odds_snapshots")
    .insert({
      bet_vault_pda: input.betVaultPda,
      network: input.network,
      prob_a: input.probA,
      pot_usdc: input.potUsdc,
      event_type: input.eventType,
      trade_side: input.tradeSide,
      trade_amount_usdc: input.tradeAmountUsdc,
      tx_signature: input.txSignature,
    })
    .select(ODDS_SNAPSHOT_COLUMNS)
    .single();

  if (error) {
    // Postgres unique_violation on tx_signature -> idempotent deduplication
    if (error.code === "23505") {
      const { data: existing } = await admin
        .from("odds_snapshots")
        .select(ODDS_SNAPSHOT_COLUMNS)
        .eq("tx_signature", input.txSignature)
        .maybeSingle();

      return {
        ok: true,
        deduplicated: true,
        degraded: false,
        snapshot: existing ? mapRow(existing as OddsSnapshotRow) : null,
      };
    }

    return { ok: false, deduplicated: false, degraded: true, snapshot: null };
  }

  return {
    ok: true,
    deduplicated: false,
    degraded: false,
    snapshot: data ? mapRow(data as OddsSnapshotRow) : null,
  };
}

async function defaultInsertSnapshot(
  input: InsertSnapshotInput,
): Promise<InsertSnapshotResult> {
  const admin = createSupabaseAdminClient();
  if (!admin) {
    return { ok: true, deduplicated: false, degraded: true, snapshot: null };
  }
  return insertOddsSnapshotRow(admin, input);
}

export async function handleRailSnapshotWrite(
  request: Request,
  pda: string,
  deps: RailSnapshotWriteDeps = {
    verifyTransaction: defaultVerifyTransaction,
    fetchOnChainState: defaultFetchOnChainState,
    insertSnapshot: defaultInsertSnapshot,
  },
): Promise<Response> {
  if (!isValidSolanaPubkey(pda)) {
    return Response.json(
      { error: "Invalid Rail PDA. Expected a base58 Solana public key." },
      { status: 400 },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const rawNetwork = body.network;
  if (typeof rawNetwork !== "string" || !isNetworkId(rawNetwork)) {
    return Response.json(
      { error: "Invalid network. Expected 'devnet' or 'mainnet'." },
      { status: 400 },
    );
  }
  const network: NetworkId = rawNetwork;

  const txSignature = typeof body.txSignature === "string" ? body.txSignature.trim() : "";
  if (!isValidTxSignature(txSignature)) {
    return Response.json(
      { error: "Invalid txSignature. Expected a base58 Solana transaction signature." },
      { status: 400 },
    );
  }

  const rawEventType = body.eventType;
  if (
    typeof rawEventType !== "string" ||
    !VALID_EVENT_TYPES.has(rawEventType as OddsSnapshotEventType)
  ) {
    return Response.json(
      { error: "Invalid eventType. Expected 'launch', 'trade', or 'resolve'." },
      { status: 400 },
    );
  }
  const eventType = rawEventType as OddsSnapshotEventType;

  let tradeSide: OddsSnapshotTradeSide | null = null;
  if (body.tradeSide !== undefined && body.tradeSide !== null && body.tradeSide !== "") {
    if (
      typeof body.tradeSide !== "string" ||
      !VALID_TRADE_SIDES.has(body.tradeSide as OddsSnapshotTradeSide)
    ) {
      return Response.json(
        { error: "Invalid tradeSide. Expected 'yes', 'no', 'flip_yes', or 'flip_no'." },
        { status: 400 },
      );
    }
    if (eventType === "trade") {
      tradeSide = body.tradeSide as OddsSnapshotTradeSide;
    }
  }

  let tradeAmountUsdc: number | null = null;
  if (
    body.tradeAmountUsdc !== undefined &&
    body.tradeAmountUsdc !== null &&
    body.tradeAmountUsdc !== ""
  ) {
    if (
      typeof body.tradeAmountUsdc !== "number" ||
      !Number.isFinite(body.tradeAmountUsdc) ||
      body.tradeAmountUsdc < 0
    ) {
      return Response.json(
        { error: "Invalid tradeAmountUsdc. Expected a non-negative number." },
        { status: 400 },
      );
    }
    if (eventType === "trade") {
      tradeAmountUsdc = body.tradeAmountUsdc;
    }
  }

  const [txInfo, onChainState] = await Promise.all([
    deps.verifyTransaction(txSignature, network),
    deps.fetchOnChainState(pda, network),
  ]);

  if (!txInfo.found) {
    return Response.json(
      { error: "Transaction not found on Solana for the requested network." },
      { status: 404 },
    );
  }

  if (txInfo.err !== null && txInfo.err !== undefined) {
    return Response.json(
      { error: "Transaction failed on Solana and cannot be recorded." },
      { status: 422 },
    );
  }

  if (!onChainState) {
    return Response.json(
      { error: "Rail account not found on Solana for the requested network." },
      { status: 404 },
    );
  }

  const keySet = new Set(txInfo.accountKeys);
  const referencesProgram = keySet.has(PROGRAM_ID_STR);
  const referencesRailOrMarket =
    keySet.has(pda) || (onChainState.marketPda !== null && keySet.has(onChainState.marketPda));

  if (!referencesProgram || !referencesRailOrMarket) {
    return Response.json(
      { error: "Transaction does not reference this Rail." },
      { status: 422 },
    );
  }

  const probA = Math.max(0, Math.min(1, onChainState.probA));
  const potUsdc = Math.max(0, onChainState.potUsdc);

  const result = await deps.insertSnapshot({
    betVaultPda: pda,
    network,
    probA,
    potUsdc,
    eventType,
    tradeSide,
    tradeAmountUsdc,
    txSignature,
  });

  return Response.json(result, {
    status: result.ok ? 200 : 502,
    headers: { "cache-control": "no-store" },
  });
}
