import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Keypair } from "@solana/web3.js";
import { GET as getBoardEnrichment } from "@/app/api/rails/enrichment/route";
import { GET as getSingleRailEnrichment } from "@/app/api/rails/[pda]/enrichment/route";

const SUPABASE_URL = "https://example-project.supabase.co";
const SUPABASE_KEY = "sb_publishable_test_key";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function clearSupabaseEnv() {
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  delete process.env.SUPABASE_SECRET_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
}

describe("GET /api/rails/enrichment", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    clearSupabaseEnv();
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("never falls back to secret/service-role keys on public read endpoints", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE_URL;
    process.env.SUPABASE_SECRET_KEY = "sb_secret_should_not_be_used_for_public_reads";
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const req = new Request("http://127.0.0.1:3000/api/rails/enrichment?network=devnet");
    const res = await getBoardEnrichment(req);

    expect(res.status).toBe(200);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await res.json()).toEqual({
      network: "devnet",
      degraded: true,
      verifiedResolvers: {},
      railMetadata: {},
      oddsSnapshots: {},
    });
  });

  it("rejects invalid network query parameter with 400", async () => {
    const req = new Request("http://127.0.0.1:3000/api/rails/enrichment?network=testnet");
    const res = await getBoardEnrichment(req);

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toMatch(/invalid network/i);
  });

  it("degrades cleanly to an empty payload when Supabase is unconfigured", async () => {
    const req = new Request("http://127.0.0.1:3000/api/rails/enrichment?network=devnet");
    const res = await getBoardEnrichment(req);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      network: "devnet",
      degraded: true,
      verifiedResolvers: {},
      railMetadata: {},
      oddsSnapshots: {},
    });
  });

  it("returns verified resolvers, rail metadata, and ordered odds snapshots from Supabase", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = SUPABASE_KEY;

    const resolverPubkey = Keypair.generate().publicKey.toBase58();
    const vaultPda = Keypair.generate().publicKey.toBase58();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes("/rest/v1/verified_resolvers")) {
        return jsonResponse([
          {
            pubkey: resolverPubkey,
            network: "devnet",
            display_name: "RailBird Watch-Party Desk",
            role: "Official Watch-Party",
            x_handle: "@railbird_live",
            avatar_url: null,
            is_active: true,
          },
        ]);
      }

      if (url.includes("/rest/v1/rail_metadata")) {
        return jsonResponse([
          {
            bet_vault_pda: vaultPda,
            network: "devnet",
            stream_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            venue: "York Barbican",
            score_a: 6,
            score_b: 4,
            race_target: 10,
            frame_note: "Mid-session interval",
            updated_at: "2026-12-06T15:00:00.000Z",
            updated_by: resolverPubkey,
          },
        ]);
      }

      if (url.includes("/rest/v1/odds_snapshots")) {
        // Verify ordering query params are requested ascending by captured_at, id
        expect(url).toContain("order=captured_at.asc");
        return jsonResponse([
          {
            id: 1,
            bet_vault_pda: vaultPda,
            network: "devnet",
            captured_at: "2026-12-06T14:00:00.000Z",
            prob_a: 0.5,
            pot_usdc: 100,
            event_type: "launch",
            trade_side: null,
            trade_amount_usdc: null,
            tx_signature: "sig-launch-1",
          },
          {
            id: 2,
            bet_vault_pda: vaultPda,
            network: "devnet",
            captured_at: "2026-12-06T14:30:00.000Z",
            prob_a: 0.68,
            pot_usdc: 145,
            event_type: "trade",
            trade_side: "yes",
            trade_amount_usdc: 45,
            tx_signature: "sig-trade-2",
          },
        ]);
      }

      return jsonResponse({ message: "Unexpected URL" }, 404);
    });

    const req = new Request("http://127.0.0.1:3000/api/rails/enrichment?network=devnet");
    const res = await getBoardEnrichment(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.degraded).toBe(false);
    expect(json.network).toBe("devnet");
    expect(json.verifiedResolvers[resolverPubkey]).toEqual({
      pubkey: resolverPubkey,
      network: "devnet",
      displayName: "RailBird Watch-Party Desk",
      role: "Official Watch-Party",
      xHandle: "@railbird_live",
      avatarUrl: null,
      isActive: true,
    });
    expect(json.railMetadata[vaultPda]).toMatchObject({
      betVaultPda: vaultPda,
      scoreA: 6,
      scoreB: 4,
      raceTarget: 10,
      venue: "York Barbican",
    });
    expect(json.oddsSnapshots[vaultPda]).toHaveLength(2);
    expect(json.oddsSnapshots[vaultPda][0].txSignature).toBe("sig-launch-1");
    expect(json.oddsSnapshots[vaultPda][1].probA).toBe(0.68);
  });

  it("degrades cleanly to an empty payload when Supabase is unreachable", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = SUPABASE_KEY;

    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("ECONNREFUSED"));

    const req = new Request("http://127.0.0.1:3000/api/rails/enrichment?network=mainnet");
    const res = await getBoardEnrichment(req);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      network: "mainnet",
      degraded: true,
      verifiedResolvers: {},
      railMetadata: {},
      oddsSnapshots: {},
    });
  });

  it("falls back to legacy rail_metadata columns when title/created_at columns are missing (42703) without wiping out verifiedResolvers or streamUrl", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = SUPABASE_KEY;

    const resolverPubkey = Keypair.generate().publicKey.toBase58();
    const vaultPda = Keypair.generate().publicKey.toBase58();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes("/rest/v1/verified_resolvers")) {
        return jsonResponse([
          {
            pubkey: resolverPubkey,
            network: "devnet",
            display_name: "RailBird Watch-Party Desk",
            role: "Official Watch-Party",
            x_handle: "@railbird_live",
            avatar_url: null,
            is_active: true,
          },
        ]);
      }

      if (url.includes("/rest/v1/rail_metadata")) {
        if (url.includes("title") || url.includes("created_at")) {
          return jsonResponse(
            {
              code: "42703",
              details: null,
              hint: null,
              message: "column rail_metadata.title does not exist",
            },
            400,
          );
        }
        return jsonResponse([
          {
            bet_vault_pda: vaultPda,
            network: "devnet",
            stream_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            venue: "York Barbican",
            score_a: 4,
            score_b: 3,
            race_target: 10,
            frame_note: "Frame 8",
            updated_at: "2026-12-05T10:00:00.000Z",
            updated_by: resolverPubkey,
          },
        ]);
      }

      if (url.includes("/rest/v1/odds_snapshots")) {
        return jsonResponse([]);
      }

      return jsonResponse({ message: "Unexpected URL" }, 404);
    });

    const req = new Request("http://127.0.0.1:3000/api/rails/enrichment?network=devnet");
    const res = await getBoardEnrichment(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.degraded).toBe(false);
    expect(json.verifiedResolvers[resolverPubkey]?.displayName).toBe("RailBird Watch-Party Desk");
    expect(json.railMetadata[vaultPda]).toMatchObject({
      betVaultPda: vaultPda,
      title: null,
      streamUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      venue: "York Barbican",
      scoreA: 4,
      scoreB: 3,
      createdAt: "2026-12-05T10:00:00.000Z",
    });
  });
});

describe("GET /api/rails/[pda]/enrichment", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    clearSupabaseEnv();
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("rejects an invalid Solana PDA with 400", async () => {
    const req = new Request("http://127.0.0.1:3000/api/rails/not-a-pubkey/enrichment?network=devnet");
    const res = await getSingleRailEnrichment(req, {
      params: Promise.resolve({ pda: "not-a-pubkey" }),
    });

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toMatch(/invalid rail pda/i);
  });

  it("rejects an invalid network with 400", async () => {
    const pda = Keypair.generate().publicKey.toBase58();
    const req = new Request(`http://127.0.0.1:3000/api/rails/${pda}/enrichment?network=localnet`);
    const res = await getSingleRailEnrichment(req, {
      params: Promise.resolve({ pda }),
    });

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toMatch(/invalid network/i);
  });

  it("returns null metadata and empty snapshots cleanly when the Rail has no Supabase row", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = SUPABASE_KEY;

    const pda = Keypair.generate().publicKey.toBase58();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("/rest/v1/rail_metadata")) {
        // PostgREST maybeSingle returns 200 with empty array or null when no row matches
        return jsonResponse(null, 200);
      }
      return jsonResponse([], 200);
    });

    const req = new Request(`http://127.0.0.1:3000/api/rails/${pda}/enrichment?network=devnet`);
    const res = await getSingleRailEnrichment(req, {
      params: Promise.resolve({ pda }),
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      network: "devnet",
      pda,
      degraded: false,
      verifiedResolvers: {},
      railMetadata: null,
      oddsSnapshots: [],
    });
  });

  it("returns rail metadata, verified resolvers, and ordered snapshots for a single Rail", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = SUPABASE_KEY;

    const resolverPubkey = Keypair.generate().publicKey.toBase58();
    const pda = Keypair.generate().publicKey.toBase58();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes("/rest/v1/verified_resolvers")) {
        return jsonResponse([
          {
            pubkey: resolverPubkey,
            network: "devnet",
            display_name: "Crucible Referee Desk",
            role: "Hall Referee",
            x_handle: "@crucible_ref",
            avatar_url: null,
            is_active: true,
          },
        ]);
      }

      if (url.includes("/rest/v1/rail_metadata")) {
        return jsonResponse({
          bet_vault_pda: pda,
          network: "devnet",
          stream_url: "https://twitch.tv/snookerlive",
          venue: "Sheffield",
          score_a: 3,
          score_b: 2,
          race_target: 7,
          frame_note: "Frame 6 break",
          updated_at: "2026-12-06T16:00:00.000Z",
          updated_by: resolverPubkey,
        });
      }

      if (url.includes("/rest/v1/odds_snapshots")) {
        expect(url).toContain("order=captured_at.asc");
        return jsonResponse([
          {
            id: 10,
            bet_vault_pda: pda,
            network: "devnet",
            captured_at: "2026-12-06T15:00:00.000Z",
            prob_a: 0.52,
            pot_usdc: 50,
            event_type: "launch",
            trade_side: null,
            trade_amount_usdc: null,
            tx_signature: "sig-10",
          },
          {
            id: 11,
            bet_vault_pda: pda,
            network: "devnet",
            captured_at: "2026-12-06T15:45:00.000Z",
            prob_a: 0.61,
            pot_usdc: 75,
            event_type: "trade",
            trade_side: "yes",
            trade_amount_usdc: 25,
            tx_signature: "sig-11",
          },
        ]);
      }

      return jsonResponse([], 200);
    });

    const req = new Request(`http://127.0.0.1:3000/api/rails/${pda}/enrichment?network=devnet`);
    const res = await getSingleRailEnrichment(req, {
      params: Promise.resolve({ pda }),
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.degraded).toBe(false);
    expect(json.pda).toBe(pda);
    expect(json.verifiedResolvers[resolverPubkey].displayName).toBe("Crucible Referee Desk");
    expect(json.railMetadata).toMatchObject({
      betVaultPda: pda,
      scoreA: 3,
      scoreB: 2,
      raceTarget: 7,
    });
    expect(json.oddsSnapshots.map((s: { id: number }) => s.id)).toEqual([10, 11]);
  });

  it("degrades cleanly to an empty single-rail payload when Supabase fails", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = SUPABASE_KEY;

    const pda = Keypair.generate().publicKey.toBase58();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse({ message: "DB error" }, 500));

    const req = new Request(`http://127.0.0.1:3000/api/rails/${pda}/enrichment?network=devnet`);
    const res = await getSingleRailEnrichment(req, {
      params: Promise.resolve({ pda }),
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      network: "devnet",
      pda,
      degraded: true,
      verifiedResolvers: {},
      railMetadata: null,
      oddsSnapshots: [],
    });
  });

  it("falls back to legacy rail_metadata columns on single-rail enrichment when title/created_at are missing (42703)", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = SUPABASE_KEY;

    const resolverPubkey = Keypair.generate().publicKey.toBase58();
    const pda = Keypair.generate().publicKey.toBase58();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes("/rest/v1/verified_resolvers")) {
        return jsonResponse([
          {
            pubkey: resolverPubkey,
            network: "devnet",
            display_name: "Crucible Referee Desk",
            role: "Hall Referee",
            x_handle: "@crucible_ref",
            avatar_url: null,
            is_active: true,
          },
        ]);
      }

      if (url.includes("/rest/v1/rail_metadata")) {
        if (url.includes("title") || url.includes("created_at")) {
          return jsonResponse(
            {
              code: "42703",
              details: null,
              hint: null,
              message: "column rail_metadata.title does not exist",
            },
            400,
          );
        }
        return jsonResponse({
          bet_vault_pda: pda,
          network: "devnet",
          stream_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          venue: "Sheffield",
          score_a: 3,
          score_b: 2,
          race_target: 7,
          frame_note: "Frame 6",
          updated_at: "2026-12-05T10:00:00.000Z",
          updated_by: resolverPubkey,
        });
      }

      return jsonResponse([], 200);
    });

    const req = new Request(`http://127.0.0.1:3000/api/rails/${pda}/enrichment?network=devnet`);
    const res = await getSingleRailEnrichment(req, {
      params: Promise.resolve({ pda }),
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.degraded).toBe(false);
    expect(json.verifiedResolvers[resolverPubkey]?.displayName).toBe("Crucible Referee Desk");
    expect(json.railMetadata).toMatchObject({
      betVaultPda: pda,
      title: null,
      streamUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      venue: "Sheffield",
      scoreA: 3,
      scoreB: 2,
    });
  });
});
