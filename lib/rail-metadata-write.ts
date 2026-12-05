import { Connection, PublicKey } from "@solana/web3.js";
import { ed25519 } from "@noble/curves/ed25519";
import bs58 from "bs58";
import {
  PROGRAM_ID_STR,
  PUBLIC_RPC_URLS,
  isNetworkId,
  type NetworkId,
} from "./network-constants";
import type { RailMetadata } from "./enrichment";
import { validateFrameScores } from "./fair-odds";
import { buildRailMetadataSignMessage } from "./metadata-signing";
import { isValidSolanaPubkey, validateRailTitle, validateStreamUrl, validateVenue } from "./rail-presets";
import { parseStreamEmbed } from "./stream-embed";
import { createSupabaseAdminClient } from "./supabase-server";

const MAX_TIMESTAMP_DRIFT_MS = 5 * 60 * 1000; // 5 minutes
const MAX_FRAME_NOTE_LEN = 160;

export interface VaultAuthorities {
  resolver: string;
  authority: string;
}

export interface UpsertMetadataInput {
  betVaultPda: string;
  network: NetworkId;
  title: string | null;
  streamUrl: string | null;
  venue: string | null;
  scoreA: number | null;
  scoreB: number | null;
  raceTarget: number | null;
  frameNote: string | null;
  updatedBy: string;
}

export interface UpsertMetadataResult {
  ok: boolean;
  degraded: boolean;
  metadata: RailMetadata | null;
}

export interface RailMetadataWriteDeps {
  fetchVaultAuthorities: (pda: string, network: NetworkId) => Promise<VaultAuthorities | null>;
  upsertMetadata: (input: UpsertMetadataInput) => Promise<UpsertMetadataResult>;
  nowMs?: () => number;
}

function resolveServerRpcUrl(network: NetworkId): string {
  const configured =
    network === "devnet"
      ? process.env.SOLANA_DEVNET_RPC_URL?.trim()
      : process.env.SOLANA_MAINNET_RPC_URL?.trim();
  return configured || PUBLIC_RPC_URLS[network];
}

// Anchor 8-byte account discriminator for BetVault (sha256("account:BetVault")[0..8])
const BET_VAULT_DISCRIMINATOR = new Uint8Array([103, 78, 21, 234, 18, 250, 230, 209]);

async function defaultFetchVaultAuthorities(
  pda: string,
  network: NetworkId,
): Promise<VaultAuthorities | null> {
  const connection = new Connection(resolveServerRpcUrl(network), "confirmed");
  const programId = new PublicKey(PROGRAM_ID_STR);

  try {
    const info = await connection.getAccountInfo(new PublicKey(pda), "confirmed");
    if (!info || !info.owner.equals(programId) || info.data.length < 72) {
      return null;
    }
    for (let i = 0; i < 8; i++) {
      if (info.data[i] !== BET_VAULT_DISCRIMINATOR[i]) {
        return null;
      }
    }
    const authority = new PublicKey(info.data.subarray(8, 40)).toBase58();
    const resolver = new PublicKey(info.data.subarray(40, 72)).toBase58();
    return { authority, resolver };
  } catch {
    return null;
  }
}

async function defaultUpsertMetadata(
  input: UpsertMetadataInput,
): Promise<UpsertMetadataResult> {
  const admin = createSupabaseAdminClient();
  if (!admin) {
    return { ok: true, degraded: true, metadata: null };
  }

  const nowIso = new Date().toISOString();
  const basePayload = {
    bet_vault_pda: input.betVaultPda,
    network: input.network,
    stream_url: input.streamUrl,
    venue: input.venue,
    score_a: input.scoreA,
    score_b: input.scoreB,
    race_target: input.raceTarget,
    frame_note: input.frameNote,
    updated_at: nowIso,
    updated_by: input.updatedBy,
  };

  let { data, error } = await admin
    .from("rail_metadata")
    .upsert({ ...basePayload, title: input.title }, { onConflict: "bet_vault_pda,network" })
    .select(
      "bet_vault_pda, network, title, stream_url, venue, score_a, score_b, race_target, frame_note, created_at, updated_at, updated_by",
    )
    .single();

  if (
    error &&
    (error.code === "42703" ||
      error.code === "PGRST204" ||
      /does not exist|could not find the .* column/i.test(error.message ?? ""))
  ) {
    const legacyRes = await admin
      .from("rail_metadata")
      .upsert(basePayload, { onConflict: "bet_vault_pda,network" })
      .select(
        "bet_vault_pda, network, stream_url, venue, score_a, score_b, race_target, frame_note, updated_at, updated_by",
      )
      .single();
    data = legacyRes.data
      ? { ...legacyRes.data, title: null, created_at: legacyRes.data.updated_at }
      : null;
    error = legacyRes.error;
  }

  if (error || !data) {
    return { ok: false, degraded: true, metadata: null };
  }

  return {
    ok: true,
    degraded: false,
    metadata: {
      betVaultPda: data.bet_vault_pda,
      network: data.network as NetworkId,
      title: data.title ?? null,
      streamUrl: data.stream_url,
      venue: data.venue,
      scoreA: data.score_a,
      scoreB: data.score_b,
      raceTarget: data.race_target,
      frameNote: data.frame_note,
      createdAt: data.created_at ?? data.updated_at,
      updatedAt: data.updated_at,
      updatedBy: data.updated_by,
    },
  };
}

function parseOptionalNonNegInt(
  value: unknown,
  label: string,
  min = 0,
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === "") {
    return { ok: true, value: null };
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > 999) {
    return { ok: false, error: `${label} must be an integer between ${min} and 999.` };
  }
  return { ok: true, value };
}

function verifyEd25519Signature(
  signerBase58: string,
  signatureBase58: string,
  message: string,
): boolean {
  try {
    const pubkeyBytes = new PublicKey(signerBase58).toBytes();
    const sigBytes = bs58.decode(signatureBase58);
    if (sigBytes.length !== 64) return false;
    const msgBytes = new TextEncoder().encode(message);
    return ed25519.verify(sigBytes, msgBytes, pubkeyBytes);
  } catch {
    return false;
  }
}

export async function handleRailMetadataUpdate(
  request: Request,
  pda: string,
  deps: RailMetadataWriteDeps = {
    fetchVaultAuthorities: defaultFetchVaultAuthorities,
    upsertMetadata: defaultUpsertMetadata,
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

  const signer = typeof body.signer === "string" ? body.signer.trim() : "";
  const signature = typeof body.signature === "string" ? body.signature.trim() : "";
  const timestamp = typeof body.timestamp === "number" ? body.timestamp : NaN;

  if (!isValidSolanaPubkey(signer) || !signature) {
    return Response.json(
      { error: "Missing or invalid signer public key or signature." },
      { status: 400 },
    );
  }

  const now = deps.nowMs ? deps.nowMs() : Date.now();
  if (!Number.isFinite(timestamp) || Math.abs(now - timestamp) > MAX_TIMESTAMP_DRIFT_MS) {
    return Response.json(
      { error: "Metadata signature timestamp is expired or invalid." },
      { status: 400 },
    );
  }

  const titleCheck = validateRailTitle(typeof body.title === "string" ? body.title : null);
  if (!titleCheck.ok) {
    return Response.json({ error: titleCheck.error }, { status: 400 });
  }
  const title = titleCheck.title;

  const streamCheck = validateStreamUrl(
    typeof body.streamUrl === "string" ? body.streamUrl : null,
  );
  if (!streamCheck.ok) {
    return Response.json({ error: streamCheck.error }, { status: 400 });
  }
  if (streamCheck.url && !parseStreamEmbed(streamCheck.url)) {
    return Response.json(
      { error: "Stream URL must point to a playable YouTube video/live stream or Twitch channel/VOD." },
      { status: 400 },
    );
  }

  const venueCheck = validateVenue(typeof body.venue === "string" ? body.venue : null);
  if (!venueCheck.ok) {
    return Response.json({ error: venueCheck.error }, { status: 400 });
  }
  const venue = venueCheck.venue;

  const rawFrameNote = typeof body.frameNote === "string" ? body.frameNote.trim() : "";
  if (rawFrameNote.length > MAX_FRAME_NOTE_LEN) {
    return Response.json(
      { error: `Frame note must be ${MAX_FRAME_NOTE_LEN} characters or fewer.` },
      { status: 400 },
    );
  }
  const frameNote = rawFrameNote || null;

  const scoreA = parseOptionalNonNegInt(body.scoreA, "scoreA", 0);
  if (!scoreA.ok) return Response.json({ error: scoreA.error }, { status: 400 });
  const scoreB = parseOptionalNonNegInt(body.scoreB, "scoreB", 0);
  if (!scoreB.ok) return Response.json({ error: scoreB.error }, { status: 400 });
  const raceTarget = parseOptionalNonNegInt(body.raceTarget, "raceTarget", 1);
  if (!raceTarget.ok) return Response.json({ error: raceTarget.error }, { status: 400 });

  const scoreCheck = validateFrameScores(scoreA.value, scoreB.value, raceTarget.value);
  if (!scoreCheck.ok) {
    return Response.json({ error: scoreCheck.error }, { status: 400 });
  }

  const message = buildRailMetadataSignMessage({
    pda,
    network,
    timestamp,
    title,
    streamUrl: streamCheck.url,
    venue,
    scoreA: scoreA.value,
    scoreB: scoreB.value,
    raceTarget: raceTarget.value,
    frameNote,
  });

  if (!verifyEd25519Signature(signer, signature, message)) {
    return Response.json({ error: "Invalid ed25519 signature." }, { status: 401 });
  }

  const authorities = await deps.fetchVaultAuthorities(pda, network);
  if (!authorities) {
    return Response.json(
      { error: "Rail account not found on Solana for the requested network." },
      { status: 404 },
    );
  }

  const isScoreUpdate = scoreA.value !== null || scoreB.value !== null || frameNote !== null;
  const isResolver = signer === authorities.resolver;
  const isCreatorAuthority = signer === authorities.authority;

  if (!isResolver && !(isCreatorAuthority && !isScoreUpdate)) {
    return Response.json(
      {
        error: isScoreUpdate
          ? "Only this Rail's designated Resolver can update live frame scores."
          : "Signer is not authorized as this Rail's Resolver or creator.",
      },
      { status: 403 },
    );
  }

  const result = await deps.upsertMetadata({
    betVaultPda: pda,
    network,
    title,
    streamUrl: streamCheck.url,
    venue,
    scoreA: scoreA.value,
    scoreB: scoreB.value,
    raceTarget: raceTarget.value,
    frameNote,
    updatedBy: signer,
  });

  return Response.json(result, {
    status: result.ok ? 200 : 502,
    headers: { "cache-control": "no-store" },
  });
}
