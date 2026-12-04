import { describe, expect, it, vi } from "vitest";
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";
import { PROGRAM_ID_STR } from "@/lib/network-constants";
import {
  handleRailSnapshotWrite,
  insertOddsSnapshotRow,
  type RailSnapshotWriteDeps,
} from "@/lib/rail-snapshot-write";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { OddsSnapshot } from "@/lib/enrichment";

function makeValidSignature(seedByte = 7): string {
  const bytes = new Uint8Array(64).fill(seedByte);
  return bs58.encode(bytes);
}

function makeRequest(pda: string, body: unknown): Request {
  return new Request(`http://127.0.0.1:3000/api/rails/${pda}/snapshot`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/rails/[pda]/snapshot", () => {
  it("rejects invalid PDA, network, txSignature, or eventType with 400", async () => {
    const validPda = Keypair.generate().publicKey.toBase58();
    const validSig = makeValidSignature(1);

    const badPdaRes = await handleRailSnapshotWrite(
      makeRequest("not-a-pubkey", {
        network: "devnet",
        txSignature: validSig,
        eventType: "trade",
      }),
      "not-a-pubkey",
    );
    expect(badPdaRes.status).toBe(400);

    const badSigRes = await handleRailSnapshotWrite(
      makeRequest(validPda, {
        network: "devnet",
        txSignature: "short-sig",
        eventType: "trade",
      }),
      validPda,
    );
    expect(badSigRes.status).toBe(400);

    const badEventRes = await handleRailSnapshotWrite(
      makeRequest(validPda, {
        network: "devnet",
        txSignature: validSig,
        eventType: "spoofed_event",
      }),
      validPda,
    );
    expect(badEventRes.status).toBe(400);
  });

  it("rejects missing (404) or failed (422) Solana transactions", async () => {
    const pda = Keypair.generate().publicKey.toBase58();
    const marketPda = Keypair.generate().publicKey.toBase58();
    const sig = makeValidSignature(2);

    const missingDeps: RailSnapshotWriteDeps = {
      verifyTransaction: vi.fn().mockResolvedValue({ found: false, err: null, accountKeys: [] }),
      fetchOnChainState: vi.fn().mockResolvedValue({ marketPda, probA: 0.62, potUsdc: 100 }),
      insertSnapshot: vi.fn(),
    };

    const missingRes = await handleRailSnapshotWrite(
      makeRequest(pda, { network: "devnet", txSignature: sig, eventType: "trade" }),
      pda,
      missingDeps,
    );
    expect(missingRes.status).toBe(404);
    expect(missingDeps.insertSnapshot).not.toHaveBeenCalled();

    const failedDeps: RailSnapshotWriteDeps = {
      verifyTransaction: vi.fn().mockResolvedValue({
        found: true,
        err: { InstructionError: [0, "Custom"] },
        accountKeys: [PROGRAM_ID_STR, pda],
      }),
      fetchOnChainState: vi.fn().mockResolvedValue({ marketPda, probA: 0.62, potUsdc: 100 }),
      insertSnapshot: vi.fn(),
    };

    const failedRes = await handleRailSnapshotWrite(
      makeRequest(pda, { network: "devnet", txSignature: sig, eventType: "trade" }),
      pda,
      failedDeps,
    );
    expect(failedRes.status).toBe(422);
    expect(failedDeps.insertSnapshot).not.toHaveBeenCalled();
  });

  it("rejects transactions that do not reference this Rail or its Market (422)", async () => {
    const pda = Keypair.generate().publicKey.toBase58();
    const marketPda = Keypair.generate().publicKey.toBase58();
    const unrelatedAccount = Keypair.generate().publicKey.toBase58();
    const sig = makeValidSignature(3);

    const deps: RailSnapshotWriteDeps = {
      verifyTransaction: vi.fn().mockResolvedValue({
        found: true,
        err: null,
        accountKeys: [PROGRAM_ID_STR, unrelatedAccount],
      }),
      fetchOnChainState: vi.fn().mockResolvedValue({ marketPda, probA: 0.55, potUsdc: 50 }),
      insertSnapshot: vi.fn(),
    };

    const res = await handleRailSnapshotWrite(
      makeRequest(pda, { network: "devnet", txSignature: sig, eventType: "trade" }),
      pda,
      deps,
    );
    expect(res.status).toBe(422);
    expect(deps.insertSnapshot).not.toHaveBeenCalled();
  });

  it("derives prob_a and pot_usdc strictly from on-chain state (ignoring spoofed client prices)", async () => {
    const pda = Keypair.generate().publicKey.toBase58();
    const marketPda = Keypair.generate().publicKey.toBase58();
    const sig = makeValidSignature(4);

    const insertSnapshot = vi.fn().mockImplementation(async (input) => ({
      ok: true,
      deduplicated: false,
      degraded: false,
      snapshot: {
        id: 42,
        betVaultPda: input.betVaultPda,
        network: input.network,
        capturedAt: "2026-12-04T04:00:00.000Z",
        probA: input.probA,
        potUsdc: input.potUsdc,
        eventType: input.eventType,
        tradeSide: input.tradeSide,
        tradeAmountUsdc: input.tradeAmountUsdc,
        txSignature: input.txSignature,
      } satisfies OddsSnapshot,
    }));

    const deps: RailSnapshotWriteDeps = {
      verifyTransaction: vi.fn().mockResolvedValue({
        found: true,
        err: null,
        accountKeys: [PROGRAM_ID_STR, marketPda],
      }),
      fetchOnChainState: vi.fn().mockResolvedValue({
        marketPda,
        probA: 0.73,
        potUsdc: 120.5,
      }),
      insertSnapshot,
    };

    // Client attempts to spoof probA: 0.99 and potUsdc: 999999
    const res = await handleRailSnapshotWrite(
      makeRequest(pda, {
        network: "devnet",
        txSignature: sig,
        eventType: "trade",
        tradeSide: "yes",
        tradeAmountUsdc: 15,
        probA: 0.99,
        potUsdc: 999999,
      }),
      pda,
      deps,
    );

    expect(res.status).toBe(200);
    expect(insertSnapshot).toHaveBeenCalledWith({
      betVaultPda: pda,
      network: "devnet",
      probA: 0.73,
      potUsdc: 120.5,
      eventType: "trade",
      tradeSide: "yes",
      tradeAmountUsdc: 15,
      txSignature: sig,
    });

    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.deduplicated).toBe(false);
    expect(json.snapshot.probA).toBe(0.73);
    expect(json.snapshot.potUsdc).toBe(120.5);
  });

  it("enforces tx_signature idempotency and deduplicates repeated submissions", async () => {
    const pda = Keypair.generate().publicKey.toBase58();
    const marketPda = Keypair.generate().publicKey.toBase58();
    const sig = makeValidSignature(5);
    const seen = new Map<string, OddsSnapshot>();

    const deps: RailSnapshotWriteDeps = {
      verifyTransaction: vi.fn().mockResolvedValue({
        found: true,
        err: null,
        accountKeys: [PROGRAM_ID_STR, pda, marketPda],
      }),
      fetchOnChainState: vi.fn().mockResolvedValue({
        marketPda,
        probA: 0.5,
        potUsdc: 50,
      }),
      insertSnapshot: vi.fn().mockImplementation(async (input) => {
        const existing = seen.get(input.txSignature);
        if (existing) {
          return {
            ok: true,
            deduplicated: true,
            degraded: false,
            snapshot: existing,
          };
        }
        const created: OddsSnapshot = {
          id: 1,
          betVaultPda: input.betVaultPda,
          network: input.network,
          capturedAt: "2026-12-04T04:00:00.000Z",
          probA: input.probA,
          potUsdc: input.potUsdc,
          eventType: input.eventType,
          tradeSide: input.tradeSide,
          tradeAmountUsdc: input.tradeAmountUsdc,
          txSignature: input.txSignature,
        };
        seen.set(input.txSignature, created);
        return {
          ok: true,
          deduplicated: false,
          degraded: false,
          snapshot: created,
        };
      }),
    };

    const first = await handleRailSnapshotWrite(
      makeRequest(pda, { network: "devnet", txSignature: sig, eventType: "launch" }),
      pda,
      deps,
    );
    expect(first.status).toBe(200);
    expect((await first.json()).deduplicated).toBe(false);

    const second = await handleRailSnapshotWrite(
      makeRequest(pda, { network: "devnet", txSignature: sig, eventType: "launch" }),
      pda,
      deps,
    );
    expect(second.status).toBe(200);
    const secondJson = await second.json();
    expect(secondJson.ok).toBe(true);
    expect(secondJson.deduplicated).toBe(true);
    expect(seen.size).toBe(1);
  });

  it("handles Postgres 23505 unique_violation in insertOddsSnapshotRow and returns the existing snapshot", async () => {
    const pda = Keypair.generate().publicKey.toBase58();
    const sig = makeValidSignature(6);
    const existingRow = {
      id: 99,
      bet_vault_pda: pda,
      network: "devnet" as const,
      captured_at: "2026-12-04T04:05:00.000Z",
      prob_a: 0.61,
      pot_usdc: 80,
      event_type: "trade" as const,
      trade_side: "yes" as const,
      trade_amount_usdc: 10,
      tx_signature: sig,
    };

    const fakeAdmin = {
      from: vi.fn().mockImplementation(() => ({
        insert: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: null,
              error: { code: "23505", message: "duplicate key value violates unique constraint" },
            }),
          }),
        }),
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: existingRow,
              error: null,
            }),
          }),
        }),
      })),
    } as unknown as SupabaseClient;

    const result = await insertOddsSnapshotRow(fakeAdmin, {
      betVaultPda: pda,
      network: "devnet",
      probA: 0.61,
      potUsdc: 80,
      eventType: "trade",
      tradeSide: "yes",
      tradeAmountUsdc: 10,
      txSignature: sig,
    });

    expect(result.ok).toBe(true);
    expect(result.deduplicated).toBe(true);
    expect(result.degraded).toBe(false);
    expect(result.snapshot).toMatchObject({
      id: 99,
      betVaultPda: pda,
      probA: 0.61,
      potUsdc: 80,
      txSignature: sig,
    });
  });
});
