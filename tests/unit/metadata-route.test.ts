import { describe, expect, it, vi } from "vitest";
import { Keypair } from "@solana/web3.js";
import { ed25519 } from "@noble/curves/ed25519";
import bs58 from "bs58";
import { buildRailMetadataSignMessage } from "@/lib/metadata-signing";
import { handleRailMetadataUpdate, type RailMetadataWriteDeps } from "@/lib/rail-metadata-write";

function signPayload(
  keypair: Keypair,
  fields: {
    pda: string;
    network: "devnet" | "mainnet";
    timestamp: number;
    title?: string | null;
    streamUrl: string | null;
    venue: string | null;
    scoreA?: number | null;
    scoreB?: number | null;
    raceTarget?: number | null;
    frameNote?: string | null;
  },
) {
  const msg = buildRailMetadataSignMessage({
    pda: fields.pda,
    network: fields.network,
    timestamp: fields.timestamp,
    title: fields.title ?? null,
    streamUrl: fields.streamUrl,
    venue: fields.venue,
    scoreA: fields.scoreA ?? null,
    scoreB: fields.scoreB ?? null,
    raceTarget: fields.raceTarget ?? null,
    frameNote: fields.frameNote ?? null,
  });
  const sig = ed25519.sign(new TextEncoder().encode(msg), keypair.secretKey.slice(0, 32));
  return bs58.encode(sig);
}

function makeRequest(pda: string, body: unknown): Request {
  return new Request(`http://127.0.0.1:3000/api/rails/${pda}/metadata`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/rails/[pda]/metadata", () => {
  it("rejects invalid stream URLs and stale timestamps with 400", async () => {
    const pda = Keypair.generate().publicKey.toBase58();
    const resolver = Keypair.generate();
    const now = Date.now();

    const badUrlRes = await handleRailMetadataUpdate(
      makeRequest(pda, {
        network: "devnet",
        signer: resolver.publicKey.toBase58(),
        signature: "1111",
        timestamp: now,
        streamUrl: "https://evil.example.com/live",
        venue: "York",
      }),
      pda,
    );
    expect(badUrlRes.status).toBe(400);

    const staleRes = await handleRailMetadataUpdate(
      makeRequest(pda, {
        network: "devnet",
        signer: resolver.publicKey.toBase58(),
        signature: "1111",
        timestamp: now - 10 * 60 * 1000,
        streamUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        venue: "York",
      }),
      pda,
    );
    expect(staleRes.status).toBe(400);
  });

  it("rejects invalid or spoofed ed25519 signatures with 401", async () => {
    const pda = Keypair.generate().publicKey.toBase58();
    const resolver = Keypair.generate();
    const attacker = Keypair.generate();
    const timestamp = Date.now();

    // Attacker signs with their own key but claims to be resolver
    const spoofedSig = signPayload(attacker, {
      pda,
      network: "devnet",
      timestamp,
      streamUrl: "https://www.twitch.tv/snookerlive",
      venue: "York Barbican",
    });

    const deps: RailMetadataWriteDeps = {
      fetchVaultAuthorities: vi.fn(),
      upsertMetadata: vi.fn(),
    };

    const res = await handleRailMetadataUpdate(
      makeRequest(pda, {
        network: "devnet",
        signer: resolver.publicKey.toBase58(),
        signature: spoofedSig,
        timestamp,
        streamUrl: "https://www.twitch.tv/snookerlive",
        venue: "York Barbican",
      }),
      pda,
      deps,
    );

    expect(res.status).toBe(401);
    expect(deps.fetchVaultAuthorities).not.toHaveBeenCalled();
    expect(deps.upsertMetadata).not.toHaveBeenCalled();
  });

  it("rejects valid signature from a non-Resolver / non-Authority wallet with 403", async () => {
    const pda = Keypair.generate().publicKey.toBase58();
    const resolver = Keypair.generate();
    const stranger = Keypair.generate();
    const timestamp = Date.now();

    const sig = signPayload(stranger, {
      pda,
      network: "devnet",
      timestamp,
      streamUrl: "https://youtu.be/dQw4w9WgXcQ",
      venue: "Sheffield",
    });

    const deps: RailMetadataWriteDeps = {
      fetchVaultAuthorities: vi.fn().mockResolvedValue({
        resolver: resolver.publicKey.toBase58(),
        authority: resolver.publicKey.toBase58(),
      }),
      upsertMetadata: vi.fn(),
    };

    const res = await handleRailMetadataUpdate(
      makeRequest(pda, {
        network: "devnet",
        signer: stranger.publicKey.toBase58(),
        signature: sig,
        timestamp,
        streamUrl: "https://youtu.be/dQw4w9WgXcQ",
        venue: "Sheffield",
      }),
      pda,
      deps,
    );

    expect(res.status).toBe(403);
    expect(deps.upsertMetadata).not.toHaveBeenCalled();
  });

  it("accepts valid Resolver signature and saves streamUrl & venue to rail_metadata", async () => {
    const pda = Keypair.generate().publicKey.toBase58();
    const resolver = Keypair.generate();
    const timestamp = Date.now();
    const streamUrl = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    const venue = "York Barbican";

    const sig = signPayload(resolver, {
      pda,
      network: "devnet",
      timestamp,
      streamUrl,
      venue,
    });

    const upsertMetadata = vi.fn().mockResolvedValue({
      ok: true,
      degraded: false,
      metadata: {
        betVaultPda: pda,
        network: "devnet",
        streamUrl,
        venue,
        scoreA: null,
        scoreB: null,
        raceTarget: null,
        frameNote: null,
        updatedAt: "2026-12-03T23:00:00.000Z",
        updatedBy: resolver.publicKey.toBase58(),
      },
    });

    const deps: RailMetadataWriteDeps = {
      fetchVaultAuthorities: vi.fn().mockResolvedValue({
        resolver: resolver.publicKey.toBase58(),
        authority: Keypair.generate().publicKey.toBase58(),
      }),
      upsertMetadata,
    };

    const res = await handleRailMetadataUpdate(
      makeRequest(pda, {
        network: "devnet",
        signer: resolver.publicKey.toBase58(),
        signature: sig,
        timestamp,
        streamUrl,
        venue,
      }),
      pda,
      deps,
    );

    expect(res.status).toBe(200);
    expect(upsertMetadata).toHaveBeenCalledTimes(1);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.metadata).toMatchObject({
      betVaultPda: pda,
      streamUrl,
      venue,
    });
  });

  it("rejects out-of-bounds or partial scores relative to raceTarget with 400", async () => {
    const pda = Keypair.generate().publicKey.toBase58();
    const resolver = Keypair.generate();
    const timestamp = Date.now();

    const exceedRes = await handleRailMetadataUpdate(
      makeRequest(pda, {
        network: "devnet",
        signer: resolver.publicKey.toBase58(),
        signature: "1111",
        timestamp,
        scoreA: 11,
        scoreB: 5,
        raceTarget: 10,
      }),
      pda,
    );
    expect(exceedRes.status).toBe(400);

    const bothWonRes = await handleRailMetadataUpdate(
      makeRequest(pda, {
        network: "devnet",
        signer: resolver.publicKey.toBase58(),
        signature: "1111",
        timestamp,
        scoreA: 10,
        scoreB: 10,
        raceTarget: 10,
      }),
      pda,
    );
    expect(bothWonRes.status).toBe(400);

    const partialScoreRes = await handleRailMetadataUpdate(
      makeRequest(pda, {
        network: "devnet",
        signer: resolver.publicKey.toBase58(),
        signature: "1111",
        timestamp,
        scoreA: 4,
        scoreB: null,
        raceTarget: 10,
      }),
      pda,
    );
    expect(partialScoreRes.status).toBe(400);
  });

  it("accepts a signed Resolver scoreboard update with frameNote", async () => {
    const pda = Keypair.generate().publicKey.toBase58();
    const resolver = Keypair.generate();
    const timestamp = Date.now();
    const frameNote = "Frame 16 · O'Sullivan on 72 break";

    const sig = signPayload(resolver, {
      pda,
      network: "devnet",
      timestamp,
      streamUrl: null,
      venue: "York Barbican",
      scoreA: 8,
      scoreB: 7,
      raceTarget: 10,
      frameNote,
    });

    const upsertMetadata = vi.fn().mockResolvedValue({
      ok: true,
      degraded: false,
      metadata: {
        betVaultPda: pda,
        network: "devnet",
        streamUrl: null,
        venue: "York Barbican",
        scoreA: 8,
        scoreB: 7,
        raceTarget: 10,
        frameNote,
        updatedAt: "2026-12-04T12:00:00.000Z",
        updatedBy: resolver.publicKey.toBase58(),
      },
    });

    const deps: RailMetadataWriteDeps = {
      fetchVaultAuthorities: vi.fn().mockResolvedValue({
        resolver: resolver.publicKey.toBase58(),
        authority: Keypair.generate().publicKey.toBase58(),
      }),
      upsertMetadata,
    };

    const res = await handleRailMetadataUpdate(
      makeRequest(pda, {
        network: "devnet",
        signer: resolver.publicKey.toBase58(),
        signature: sig,
        timestamp,
        streamUrl: null,
        venue: "York Barbican",
        scoreA: 8,
        scoreB: 7,
        raceTarget: 10,
        frameNote,
      }),
      pda,
      deps,
    );

    expect(res.status).toBe(200);
    expect(upsertMetadata).toHaveBeenCalledWith(
      expect.objectContaining({
        scoreA: 8,
        scoreB: 7,
        raceTarget: 10,
        frameNote,
        updatedBy: resolver.publicKey.toBase58(),
      }),
    );
  });

  it("rejects unplayable YouTube/Twitch root URLs with 400 and non-Resolver creator score updates with 403", async () => {
    const pda = Keypair.generate().publicKey.toBase58();
    const resolver = Keypair.generate();
    const creator = Keypair.generate();
    const timestamp = Date.now();

    const rootUrlRes = await handleRailMetadataUpdate(
      makeRequest(pda, {
        network: "devnet",
        signer: resolver.publicKey.toBase58(),
        signature: "1111",
        timestamp,
        streamUrl: "https://www.youtube.com/",
      }),
      pda,
    );
    expect(rootUrlRes.status).toBe(400);

    const creatorScoreSig = signPayload(creator, {
      pda,
      network: "devnet",
      timestamp,
      streamUrl: null,
      venue: null,
      scoreA: 5,
      scoreB: 4,
      raceTarget: 10,
      frameNote: null,
    });
    const deps: RailMetadataWriteDeps = {
      fetchVaultAuthorities: vi.fn().mockResolvedValue({
        resolver: resolver.publicKey.toBase58(),
        authority: creator.publicKey.toBase58(),
      }),
      upsertMetadata: vi.fn(),
    };

    const creatorScoreRes = await handleRailMetadataUpdate(
      makeRequest(pda, {
        network: "devnet",
        signer: creator.publicKey.toBase58(),
        signature: creatorScoreSig,
        timestamp,
        streamUrl: null,
        venue: null,
        scoreA: 5,
        scoreB: 4,
        raceTarget: 10,
        frameNote: null,
      }),
      pda,
      deps,
    );
    expect(creatorScoreRes.status).toBe(403);
    expect(deps.upsertMetadata).not.toHaveBeenCalled();
  });

  it("accepts a signed off-chain Rail title and rejects titles over 160 chars with 400", async () => {
    const pda = Keypair.generate().publicKey.toBase58();
    const resolver = Keypair.generate();
    const timestamp = Date.now();
    const title = "Quarter-Final · Phoenix Open 2026 🔥";

    const tooLongRes = await handleRailMetadataUpdate(
      makeRequest(pda, {
        network: "devnet",
        signer: resolver.publicKey.toBase58(),
        signature: "1111",
        timestamp,
        title: "X".repeat(161),
      }),
      pda,
    );
    expect(tooLongRes.status).toBe(400);

    const sig = signPayload(resolver, {
      pda,
      network: "devnet",
      timestamp,
      title,
      streamUrl: null,
      venue: null,
    });

    const upsertMetadata = vi.fn().mockResolvedValue({
      ok: true,
      degraded: false,
      metadata: {
        betVaultPda: pda,
        network: "devnet",
        title,
        streamUrl: null,
        venue: null,
        scoreA: null,
        scoreB: null,
        raceTarget: null,
        frameNote: null,
        createdAt: "2026-12-05T04:00:00.000Z",
        updatedAt: "2026-12-05T04:00:00.000Z",
        updatedBy: resolver.publicKey.toBase58(),
      },
    });

    const res = await handleRailMetadataUpdate(
      makeRequest(pda, {
        network: "devnet",
        signer: resolver.publicKey.toBase58(),
        signature: sig,
        timestamp,
        title,
      }),
      pda,
      {
        fetchVaultAuthorities: vi.fn().mockResolvedValue({
          resolver: resolver.publicKey.toBase58(),
          authority: resolver.publicKey.toBase58(),
        }),
        upsertMetadata,
      },
    );

    expect(res.status).toBe(200);
    expect(upsertMetadata).toHaveBeenCalledWith(
      expect.objectContaining({
        title,
      }),
    );
    const json = await res.json();
    expect(json.metadata.title).toBe(title);
  });
});
