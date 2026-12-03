import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import bs58 from "bs58";
import { DEVNET_FAUCET_URL } from "./network-constants";

const BURNER_STORAGE_KEY = "railbird_practice_burner_v1";

function getStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function parseBurnerSecretKey(raw: string): Uint8Array {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("Enter a base58 secret key or 64-byte JSON array.");
  }

  if (trimmed.startsWith("[")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error("Invalid JSON array for burner secret key.");
    }
    if (
      !Array.isArray(parsed) ||
      parsed.length !== 64 ||
      !parsed.every((n) => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 255)
    ) {
      throw new Error("Burner secret key JSON must be an array of 64 byte values (0-255).");
    }
    return Uint8Array.from(parsed);
  }

  let decoded: Uint8Array;
  try {
    decoded = bs58.decode(trimmed);
  } catch {
    throw new Error("Invalid base58 burner secret key.");
  }
  if (decoded.length !== 64) {
    throw new Error(`Expected 64-byte secret key, got ${decoded.length} bytes.`);
  }
  return decoded;
}

export function exportBurnerSecretKey(keypair: Keypair): string {
  return bs58.encode(keypair.secretKey);
}

export function saveBurnerKeypair(keypair: Keypair): void {
  const storage = getStorage();
  if (!storage) return;
  storage.setItem(BURNER_STORAGE_KEY, exportBurnerSecretKey(keypair));
}

export function loadOrCreateBurnerKeypair(): { keypair: Keypair; created: boolean } {
  const storage = getStorage();
  const saved = storage?.getItem(BURNER_STORAGE_KEY);
  if (saved) {
    try {
      const secretKey = parseBurnerSecretKey(saved);
      return { keypair: Keypair.fromSecretKey(secretKey), created: false };
    } catch {
      // Corrupted entry — regenerate cleanly
    }
  }

  const keypair = Keypair.generate();
  saveBurnerKeypair(keypair);
  return { keypair, created: true };
}

export function resetBurnerKeypair(): Keypair {
  const keypair = Keypair.generate();
  saveBurnerKeypair(keypair);
  return keypair;
}

export function importBurnerSecretKey(raw: string): Keypair {
  const secretKey = parseBurnerSecretKey(raw);
  const keypair = Keypair.fromSecretKey(secretKey);
  saveBurnerKeypair(keypair);
  return keypair;
}

export interface WalletBalances {
  sol: number;
  usdc: number;
}

export async function fetchWalletBalances(
  connection: Connection,
  owner: PublicKey,
  usdcMint: PublicKey,
): Promise<WalletBalances> {
  const ata = getAssociatedTokenAddressSync(usdcMint, owner, true);
  const [lamportsResult, tokenResult] = await Promise.allSettled([
    connection.getBalance(owner, "confirmed"),
    connection.getTokenAccountBalance(ata, "confirmed"),
  ]);

  const sol =
    lamportsResult.status === "fulfilled" ? lamportsResult.value / LAMPORTS_PER_SOL : 0;
  const usdc =
    tokenResult.status === "fulfilled"
      ? Number(tokenResult.value.value.uiAmount ?? 0)
      : 0;

  return { sol, usdc };
}

export interface FaucetResult {
  ok: boolean;
  message: string;
}

export async function requestPracticeFaucet(pubkey: PublicKey): Promise<FaucetResult> {
  try {
    const res = await fetch(DEVNET_FAUCET_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        wallet: pubkey.toBase58(),
        address: pubkey.toBase58(),
      }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return {
        ok: false,
        message: text ? `Faucet returned ${res.status}: ${text.slice(0, 120)}` : `Faucet returned ${res.status}`,
      };
    }
    return { ok: true, message: "Play-money SOL & mUSDC topped up." };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Unable to reach Devnet faucet.",
    };
  }
}
