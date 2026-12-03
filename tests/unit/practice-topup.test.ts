import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Keypair, LAMPORTS_PER_SOL } from "@solana/web3.js";
import bs58 from "bs58";
import {
  handlePracticeTopup,
  PRACTICE_TOPUP_TARGET_SOL,
  resetPracticeTopupRateLimit,
  type PracticeTopupDeps,
} from "@/lib/practice-topup";

function makeRequest(body: unknown): Request {
  return new Request("http://127.0.0.1:3000/api/practice-topup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/practice-topup", () => {
  const originalEnv = { ...process.env };
  const sponsor = Keypair.generate();

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    process.env.PRACTICE_SPONSOR_SECRET_KEY = bs58.encode(sponsor.secretKey);
    resetPracticeTopupRateLimit();
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("rejects non-Devnet requests with 403", async () => {
    const wallet = Keypair.generate().publicKey.toBase58();
    const getBalanceLamports = vi.fn();
    const transferLamports = vi.fn();

    const res = await handlePracticeTopup(
      makeRequest({ wallet, network: "mainnet" }),
      { getBalanceLamports, transferLamports },
    );

    expect(res.status).toBe(403);
    expect(getBalanceLamports).not.toHaveBeenCalled();
    expect(transferLamports).not.toHaveBeenCalled();
  });

  it("rejects invalid Solana wallet addresses with 400", async () => {
    const res = await handlePracticeTopup(makeRequest({ wallet: "not-a-pubkey" }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toMatch(/invalid wallet/i);
  });

  it("returns already-funded without transferring when balance is >= 0.08 SOL", async () => {
    const wallet = Keypair.generate().publicKey.toBase58();
    const deps: PracticeTopupDeps = {
      getBalanceLamports: vi.fn().mockResolvedValue(Math.round(0.09 * LAMPORTS_PER_SOL)),
      transferLamports: vi.fn(),
    };

    const res = await handlePracticeTopup(makeRequest({ wallet, network: "devnet" }), deps);

    expect(res.status).toBe(200);
    expect(deps.transferLamports).not.toHaveBeenCalled();
    expect(await res.json()).toEqual({
      ok: true,
      status: "already-funded",
      balanceSol: 0.09,
      targetSol: PRACTICE_TOPUP_TARGET_SOL,
    });
  });

  it("tops up wallets below 0.08 SOL to reach 0.08 SOL and enforces per-wallet rate limiting", async () => {
    const wallet = Keypair.generate().publicKey.toBase58();
    const deps: PracticeTopupDeps = {
      getBalanceLamports: vi.fn().mockResolvedValue(Math.round(0.02 * LAMPORTS_PER_SOL)),
      transferLamports: vi.fn().mockResolvedValue("sig-topup-123"),
    };

    const firstRes = await handlePracticeTopup(makeRequest({ wallet, network: "devnet" }), deps);
    expect(firstRes.status).toBe(200);
    expect(deps.transferLamports).toHaveBeenCalledTimes(1);
    expect(deps.transferLamports).toHaveBeenCalledWith(
      expect.any(Keypair),
      expect.objectContaining({ toBase58: expect.any(Function) }),
      Math.round(0.06 * LAMPORTS_PER_SOL),
    );
    expect(await firstRes.json()).toEqual({
      ok: true,
      status: "topped-up",
      toppedUpSol: 0.06,
      balanceSol: 0.08,
      targetSol: PRACTICE_TOPUP_TARGET_SOL,
      signature: "sig-topup-123",
    });

    // Immediate second call for the same wallet is rate-limited (429)
    const secondRes = await handlePracticeTopup(makeRequest({ wallet, network: "devnet" }), deps);
    expect(secondRes.status).toBe(429);
    expect(Number(secondRes.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(deps.transferLamports).toHaveBeenCalledTimes(1);
  });

  it("prevents concurrent double-sends for the same wallet", async () => {
    const wallet = Keypair.generate().publicKey.toBase58();
    let resolveTransfer!: (sig: string) => void;
    const transferPromise = new Promise<string>((resolve) => {
      resolveTransfer = resolve;
    });

    const deps: PracticeTopupDeps = {
      getBalanceLamports: vi.fn().mockResolvedValue(Math.round(0.02 * LAMPORTS_PER_SOL)),
      transferLamports: vi.fn().mockReturnValue(transferPromise),
    };

    const req1 = handlePracticeTopup(makeRequest({ wallet, network: "devnet" }), deps);
    // Allow req1 to pass getBalanceLamports and enter transferLamports
    await Promise.resolve();
    await Promise.resolve();
    const req2 = handlePracticeTopup(makeRequest({ wallet, network: "devnet" }), deps);

    resolveTransfer("sig-concurrent-1");
    const [res1, res2] = await Promise.all([req1, req2]);

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(429);
    expect(deps.transferLamports).toHaveBeenCalledTimes(1);
  });

  it("returns 503 cleanly when sponsor key is unconfigured", async () => {
    delete process.env.PRACTICE_SPONSOR_SECRET_KEY;
    const wallet = Keypair.generate().publicKey.toBase58();
    const deps: PracticeTopupDeps = {
      getBalanceLamports: vi.fn().mockResolvedValue(Math.round(0.01 * LAMPORTS_PER_SOL)),
      transferLamports: vi.fn(),
    };

    const res = await handlePracticeTopup(makeRequest({ wallet }), deps);
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.error).toMatch(/sponsor/i);
  });
});
