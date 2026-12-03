import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  sendAndConfirmTransaction,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import bs58 from "bs58";
import { PRACTICE_TOPUP_TARGET_SOL, PUBLIC_RPC_URLS } from "./network-constants";
import { isValidSolanaPubkey } from "./rail-presets";

export { PRACTICE_TOPUP_TARGET_SOL };
export const PRACTICE_TOPUP_TARGET_LAMPORTS = Math.round(
  PRACTICE_TOPUP_TARGET_SOL * LAMPORTS_PER_SOL,
);
const COOLDOWN_MS = 60_000;

const lastTopupByWallet = new Map<string, number>();

export function resetPracticeTopupRateLimit(): void {
  lastTopupByWallet.clear();
}

export interface PracticeTopupDeps {
  getBalanceLamports: (pubkey: PublicKey) => Promise<number>;
  transferLamports: (
    sponsor: Keypair,
    recipient: PublicKey,
    lamports: number,
  ) => Promise<string>;
  nowMs?: () => number;
}

function parseSponsorKeypair(raw: string | undefined): Keypair | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    if (trimmed.startsWith("[")) {
      const parsed = JSON.parse(trimmed) as number[];
      if (Array.isArray(parsed) && parsed.length === 64) {
        return Keypair.fromSecretKey(Uint8Array.from(parsed));
      }
      return null;
    }
    const decoded = bs58.decode(trimmed);
    if (decoded.length === 64) {
      return Keypair.fromSecretKey(decoded);
    }
    return null;
  } catch {
    return null;
  }
}

function createDefaultDevnetDeps(): PracticeTopupDeps {
  const rpcUrl = process.env.SOLANA_DEVNET_RPC_URL?.trim() || PUBLIC_RPC_URLS.devnet;
  const connection = new Connection(rpcUrl, "confirmed");
  return {
    getBalanceLamports: (pubkey) => connection.getBalance(pubkey, "confirmed"),
    transferLamports: async (sponsor, recipient, lamports) => {
      const tx = new Transaction().add(
        SystemProgram.transfer({
          fromPubkey: sponsor.publicKey,
          toPubkey: recipient,
          lamports,
        }),
      );
      return sendAndConfirmTransaction(connection, tx, [sponsor], {
        commitment: "confirmed",
      });
    },
  };
}

export async function handlePracticeTopup(
  request: Request,
  deps: PracticeTopupDeps = createDefaultDevnetDeps(),
): Promise<Response> {
  let body: { wallet?: unknown; network?: unknown };
  try {
    body = (await request.json()) as { wallet?: unknown; network?: unknown };
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (body.network !== undefined && body.network !== "devnet") {
    return Response.json(
      { error: "Practice Mode SOL top-up is restricted to Solana Devnet." },
      { status: 403 },
    );
  }

  if (typeof body.wallet !== "string" || !isValidSolanaPubkey(body.wallet.trim())) {
    return Response.json(
      { error: "Invalid wallet address. Expected a base58 Solana public key." },
      { status: 400 },
    );
  }

  const walletStr = body.wallet.trim();
  const recipient = new PublicKey(walletStr);
  const now = deps.nowMs ? deps.nowMs() : Date.now();

  const lastAt = lastTopupByWallet.get(walletStr);
  if (lastAt !== undefined && now - lastAt < COOLDOWN_MS) {
    const retryAfterSecs = Math.max(1, Math.ceil((COOLDOWN_MS - (now - lastAt)) / 1000));
    return Response.json(
      {
        error: `Practice SOL top-up rate limit reached. Try again in ${retryAfterSecs}s.`,
      },
      {
        status: 429,
        headers: { "retry-after": String(retryAfterSecs) },
      },
    );
  }

  let currentLamports: number;
  try {
    currentLamports = await deps.getBalanceLamports(recipient);
  } catch {
    return Response.json(
      { error: "Unable to read Devnet SOL balance right now." },
      { status: 502 },
    );
  }

  const currentSol = Number((currentLamports / LAMPORTS_PER_SOL).toFixed(6));
  if (currentLamports >= PRACTICE_TOPUP_TARGET_LAMPORTS) {
    return Response.json(
      {
        ok: true,
        status: "already-funded",
        balanceSol: currentSol,
        targetSol: PRACTICE_TOPUP_TARGET_SOL,
      },
      { status: 200, headers: { "cache-control": "no-store" } },
    );
  }

  const sponsor = parseSponsorKeypair(process.env.PRACTICE_SPONSOR_SECRET_KEY);
  if (!sponsor) {
    return Response.json(
      { error: "Practice Mode Devnet sponsor wallet is not configured." },
      { status: 503 },
    );
  }

  const deltaLamports = PRACTICE_TOPUP_TARGET_LAMPORTS - currentLamports;
  // Reserve cooldown slot before awaiting the transfer to prevent concurrent double-sends (TOCTOU).
  const previousTimestamp = lastTopupByWallet.get(walletStr);
  lastTopupByWallet.set(walletStr, now);
  try {
    const signature = await deps.transferLamports(sponsor, recipient, deltaLamports);

    return Response.json(
      {
        ok: true,
        status: "topped-up",
        toppedUpSol: Number((deltaLamports / LAMPORTS_PER_SOL).toFixed(6)),
        balanceSol: PRACTICE_TOPUP_TARGET_SOL,
        targetSol: PRACTICE_TOPUP_TARGET_SOL,
        signature,
      },
      { status: 200, headers: { "cache-control": "no-store" } },
    );
  } catch {
    if (previousTimestamp === undefined) {
      lastTopupByWallet.delete(walletStr);
    } else {
      lastTopupByWallet.set(walletStr, previousTimestamp);
    }
    return Response.json(
      { error: "Failed to transfer Devnet SOL from sponsor wallet." },
      { status: 502 },
    );
  }
}
