import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aggregateAnalytics } from "@/lib/analytics";
import { handleGetAnalytics } from "@/lib/analytics-server";
import { createEmptyBoardEnrichment, type BoardEnrichmentPayload } from "@/lib/enrichment";
import type { BoardRail } from "@/lib/rails-board";
import { readAnalyticsEnrichment } from "@/lib/supabase-server";
import { GET as getAnalyticsRoute } from "@/app/api/analytics/route";

function makeRail(overrides: Partial<BoardRail> & { pda: string; resolver: string }): BoardRail {
  return {
    pda: overrides.pda,
    marketPda: overrides.marketPda ?? null,
    resolver: overrides.resolver,
    match: overrides.match ?? {
      isRailBird: true,
      raw: "RB|Snooker|R10|Ronnie O'Sullivan vs Judd Trump",
      discipline: "Snooker",
      race: "Race to 10",
      playerA: "Ronnie O'Sullivan",
      playerB: "Judd Trump",
      displayTitle: "Ronnie O'Sullivan vs Judd Trump",
    },
    status: overrides.status ?? {
      key: "live-trading",
      label: "Live Trading",
      tone: "positive",
    },
    odds: overrides.odds ?? {
      yesPct: 62,
      noPct: 38,
      yesPrice: 0.62,
      source: "live-pool",
    },
    potUsdc: overrides.potUsdc ?? 100,
    commitCount: overrides.commitCount ?? 4,
    commitEndTs: overrides.commitEndTs ?? 1765000000,
    marketEndTs: overrides.marketEndTs ?? 1765003600,
    launched: overrides.launched ?? true,
  };
}

describe("aggregateAnalytics", () => {
  it("aggregates headline KPIs, discipline breakdown, top active Rails, recent Live Trades, and Verified Resolver track record", () => {
    const verifiedResolverA = "ResA111111111111111111111111111111111111111";
    const verifiedResolverB = "ResB222222222222222222222222222222222222222";
    const communityResolver = "Comm333333333333333333333333333333333333333";

    const rails: BoardRail[] = [
      makeRail({
        pda: "RailSnookerLive",
        resolver: verifiedResolverA,
        potUsdc: 120.5,
        commitCount: 5,
        status: { key: "live-trading", label: "Live Trading", tone: "positive" },
      }),
      makeRail({
        pda: "RailSnookerSettled",
        resolver: verifiedResolverA,
        potUsdc: 80,
        commitCount: 3,
        status: { key: "settled", label: "Settled", tone: "neutral" },
        match: {
          isRailBird: true,
          raw: "RB|Snooker|R7|Mark Selby vs Neil Robertson",
          discipline: "Snooker",
          race: "Race to 7",
          playerA: "Mark Selby",
          playerB: "Neil Robertson",
          displayTitle: "Mark Selby vs Neil Robertson",
        },
      }),
      makeRail({
        pda: "RailNineBallOpen",
        resolver: communityResolver,
        potUsdc: 45,
        commitCount: 2,
        launched: false,
        status: { key: "opening-stakes", label: "Opening Stakes Open", tone: "warning" },
        match: {
          isRailBird: true,
          raw: "RB|9-Ball|R9|Fedor Gorst vs Joshua Filler",
          discipline: "9-Ball",
          race: "Race to 9",
          playerA: "Fedor Gorst",
          playerB: "Joshua Filler",
          displayTitle: "Fedor Gorst vs Joshua Filler",
        },
      }),
    ];

    const enrichment: BoardEnrichmentPayload = {
      network: "devnet",
      degraded: false,
      verifiedResolvers: {
        [verifiedResolverA]: {
          pubkey: verifiedResolverA,
          network: "devnet",
          displayName: "RailBird Watch-Party Desk",
          role: "Official Watch-Party",
          xHandle: "@railbird_live",
          avatarUrl: null,
          isActive: true,
        },
        [verifiedResolverB]: {
          pubkey: verifiedResolverB,
          network: "devnet",
          displayName: "Crucible Referee Desk",
          role: "Hall Referee",
          xHandle: null,
          avatarUrl: null,
          isActive: true,
        },
      },
      railMetadata: {
        RailSnookerLive: {
          betVaultPda: "RailSnookerLive",
          network: "devnet",
          title: "UK Championship Final",
          streamUrl: null,
          venue: "York Barbican",
          scoreA: 6,
          scoreB: 4,
          raceTarget: 10,
          frameNote: null,
          createdAt: "2026-12-05T12:00:00.000Z",
          updatedAt: "2026-12-05T14:00:00.000Z",
          updatedBy: verifiedResolverA,
        },
      },
      oddsSnapshots: {
        RailSnookerLive: [
          {
            id: 1,
            betVaultPda: "RailSnookerLive",
            network: "devnet",
            capturedAt: "2026-12-05T13:00:00.000Z",
            probA: 0.5,
            potUsdc: 120.5,
            eventType: "launch",
            tradeSide: null,
            tradeAmountUsdc: null,
            txSignature: "sig-launch-1",
          },
          {
            id: 2,
            betVaultPda: "RailSnookerLive",
            network: "devnet",
            capturedAt: "2026-12-05T13:15:00.000Z",
            probA: 0.62,
            potUsdc: 145.5,
            eventType: "trade",
            tradeSide: "yes",
            tradeAmountUsdc: 25,
            txSignature: "sig-trade-2",
          },
          {
            id: 3,
            betVaultPda: "RailSnookerLive",
            network: "devnet",
            capturedAt: "2026-12-05T13:30:00.000Z",
            probA: 0.58,
            potUsdc: 155.5,
            eventType: "trade",
            tradeSide: "flip_no",
            tradeAmountUsdc: 10.25,
            txSignature: "sig-trade-3",
          },
        ],
        RailSnookerSettled: [
          {
            id: 4,
            betVaultPda: "RailSnookerSettled",
            network: "devnet",
            capturedAt: "2026-12-05T11:00:00.000Z",
            probA: 0.72,
            potUsdc: 95,
            eventType: "trade",
            tradeSide: "no",
            tradeAmountUsdc: 15,
            txSignature: "sig-trade-4",
          },
          {
            id: 5,
            betVaultPda: "RailSnookerSettled",
            network: "devnet",
            capturedAt: "2026-12-05T12:30:00.000Z",
            probA: 1,
            potUsdc: 95,
            eventType: "resolve",
            tradeSide: null,
            tradeAmountUsdc: null,
            txSignature: "sig-resolve-5",
          },
        ],
      },
    };

    const result = aggregateAnalytics("devnet", rails, enrichment, "2026-12-05T15:00:00.000Z");

    expect(result.network).toBe("devnet");
    expect(result.generatedAt).toBe("2026-12-05T15:00:00.000Z");
    expect(result.enrichmentDegraded).toBe(false);

    expect(result.kpis).toEqual({
      totalRails: 3,
      activeRails: 2,
      liveTradingRails: 1,
      openingStakesRails: 1,
      settledRails: 1,
      verifiedRails: 2,
      communityRails: 1,
      totalEscrowedUsdc: 245.5,
      totalOpeningBackers: 10,
      recordedLiveTrades: 3,
      recordedTradeVolumeUsdc: 50.25,
    });

    expect(result.byDiscipline).toEqual([
      {
        discipline: "Snooker",
        totalRails: 2,
        activeRails: 1,
        liveTradingRails: 1,
        escrowedUsdc: 200.5,
        recordedLiveTrades: 3,
        recordedTradeVolumeUsdc: 50.25,
      },
      {
        discipline: "9-Ball",
        totalRails: 1,
        activeRails: 1,
        liveTradingRails: 0,
        escrowedUsdc: 45,
        recordedLiveTrades: 0,
        recordedTradeVolumeUsdc: 0,
      },
    ]);

    // Active Rails ranked before settled Rails, then by combined escrowed + trade volume
    expect(result.topActiveRails.map((r) => r.pda)).toEqual([
      "RailSnookerLive",
      "RailNineBallOpen",
      "RailSnookerSettled",
    ]);
    expect(result.topActiveRails[0]).toMatchObject({
      pda: "RailSnookerLive",
      title: "UK Championship Final",
      tier: "verified",
      resolverName: "RailBird Watch-Party Desk",
      recordedLiveTrades: 2,
      recordedTradeVolumeUsdc: 35.25,
    });

    // Recent Live Trades sorted newest first (launch & resolve excluded)
    expect(result.recentLiveTrades.map((t) => t.txSignature)).toEqual([
      "sig-trade-3",
      "sig-trade-2",
      "sig-trade-4",
    ]);
    expect(result.recentLiveTrades[0]).toMatchObject({
      betVaultPda: "RailSnookerLive",
      railTitle: "UK Championship Final",
      matchTitle: "Ronnie O'Sullivan vs Judd Trump",
      tradeSide: "flip_no",
      tradeAmountUsdc: 10.25,
    });

    // Verified Resolver track record includes active verified resolvers sorted by settled desc
    expect(result.verifiedResolvers).toEqual([
      {
        pubkey: verifiedResolverA,
        displayName: "RailBird Watch-Party Desk",
        role: "Official Watch-Party",
        xHandle: "@railbird_live",
        totalRails: 2,
        activeRails: 1,
        settledRails: 1,
        voidedOrRefundingRails: 0,
        escrowedUsdc: 200.5,
        recordedLiveTrades: 3,
      },
      {
        pubkey: verifiedResolverB,
        displayName: "Crucible Referee Desk",
        role: "Hall Referee",
        xHandle: null,
        totalRails: 0,
        activeRails: 0,
        settledRails: 0,
        voidedOrRefundingRails: 0,
        escrowedUsdc: 0,
        recordedLiveTrades: 0,
      },
    ]);
  });

  it("falls back cleanly to Solana-only totals when Supabase enrichment is degraded or empty", () => {
    const rails: BoardRail[] = [
      makeRail({
        pda: "RailSolo1",
        resolver: "SoloResolver1111111111111111111111111111111",
        potUsdc: 75,
        commitCount: 3,
        status: { key: "live-trading", label: "Live Trading", tone: "positive" },
      }),
      makeRail({
        pda: "RailSolo2",
        resolver: "SoloResolver2222222222222222222222222222222",
        potUsdc: 25,
        commitCount: 1,
        launched: false,
        status: { key: "voided", label: "Voided", tone: "negative" },
        match: {
          isRailBird: true,
          raw: "RB|8-Ball|R5|Shane Van Boening vs Earl Strickland",
          discipline: "8-Ball",
          race: "Race to 5",
          playerA: "Shane Van Boening",
          playerB: "Earl Strickland",
          displayTitle: "Shane Van Boening vs Earl Strickland",
        },
      }),
    ];

    const result = aggregateAnalytics(
      "mainnet",
      rails,
      createEmptyBoardEnrichment("mainnet", true),
      "2026-12-05T15:00:00.000Z",
    );

    expect(result.network).toBe("mainnet");
    expect(result.enrichmentDegraded).toBe(true);
    expect(result.kpis).toEqual({
      totalRails: 2,
      activeRails: 1,
      liveTradingRails: 1,
      openingStakesRails: 0,
      settledRails: 0,
      verifiedRails: 0,
      communityRails: 2,
      totalEscrowedUsdc: 100,
      totalOpeningBackers: 4,
      recordedLiveTrades: 0,
      recordedTradeVolumeUsdc: 0,
    });
    expect(result.byDiscipline).toHaveLength(2);
    expect(result.recentLiveTrades).toEqual([]);
    expect(result.verifiedResolvers).toEqual([]);
  });
});

describe("GET /api/analytics", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_SECRET_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("rejects an invalid network query parameter with 400", async () => {
    const req = new Request("http://127.0.0.1:3000/api/analytics?network=testnet");
    const res = await getAnalyticsRoute(req);

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/invalid network/i);
  });

  it("aggregates on-chain Rails with Supabase enrichment per network and sets no-store cache header", async () => {
    const resolver = "ResA111111111111111111111111111111111111111";
    const req = new Request("http://127.0.0.1:3000/api/analytics?network=mainnet");

    const res = await handleGetAnalytics(req, {
      fetchRails: async (network) => {
        expect(network).toBe("mainnet");
        return [
          makeRail({
            pda: "MainnetRail1",
            resolver,
            potUsdc: 18,
            commitCount: 3,
          }),
        ];
      },
      readEnrichment: async (network) => {
        expect(network).toBe("mainnet");
        return {
          network: "mainnet",
          degraded: false,
          verifiedResolvers: {
            [resolver]: {
              pubkey: resolver,
              network: "mainnet",
              displayName: "Mainnet Ref",
              role: "Hall Referee",
              xHandle: "@mainnet_ref",
              avatarUrl: null,
              isActive: true,
            },
          },
          railMetadata: {},
          oddsSnapshots: {
            MainnetRail1: [
              {
                id: 9,
                betVaultPda: "MainnetRail1",
                network: "mainnet",
                capturedAt: "2026-12-05T16:00:00.000Z",
                probA: 0.65,
                potUsdc: 22,
                eventType: "trade",
                tradeSide: "yes",
                tradeAmountUsdc: 4,
                txSignature: "sig-mainnet-9",
              },
            ],
          },
        };
      },
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const json = await res.json();
    expect(json.network).toBe("mainnet");
    expect(json.enrichmentDegraded).toBe(false);
    expect(json.kpis.totalEscrowedUsdc).toBe(18);
    expect(json.kpis.recordedLiveTrades).toBe(1);
    expect(json.kpis.recordedTradeVolumeUsdc).toBe(4);
    expect(json.kpis.verifiedRails).toBe(1);
  });

  it("falls back cleanly to Solana-only totals when Supabase enrichment throws or is unconfigured", async () => {
    const req = new Request("http://127.0.0.1:3000/api/analytics?network=devnet");

    const res = await handleGetAnalytics(req, {
      fetchRails: async () => [
        makeRail({
          pda: "DevnetRail1",
          resolver: "AnyRes1111111111111111111111111111111111111",
          potUsdc: 60,
          commitCount: 2,
        }),
      ],
      readEnrichment: async () => {
        throw new Error("Supabase unreachable");
      },
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.enrichmentDegraded).toBe(true);
    expect(json.kpis.totalRails).toBe(1);
    expect(json.kpis.totalEscrowedUsdc).toBe(60);
    expect(json.kpis.recordedLiveTrades).toBe(0);
    expect(json.verifiedResolvers).toEqual([]);
  });

  it("returns 502 when Solana RPC fails", async () => {
    const req = new Request("http://127.0.0.1:3000/api/analytics?network=devnet");

    const res = await handleGetAnalytics(req, {
      fetchRails: async () => {
        throw new Error("RPC timeout");
      },
      readEnrichment: async () => createEmptyBoardEnrichment("devnet", false),
    });

    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.error).toMatch(/solana/i);
  });
});


describe("readAnalyticsEnrichment", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_SECRET_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("isolates per-table failures so a rail_metadata error does not wipe out verified_resolvers or odds_snapshots", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example-project.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test_key";

    const resolver = "ResIso1111111111111111111111111111111111111";
    const vaultPda = "VaultIso11111111111111111111111111111111111";

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes("/rest/v1/verified_resolvers")) {
        return new Response(
          JSON.stringify([
            {
              pubkey: resolver,
              network: "devnet",
              display_name: "Isolated Ref",
              role: "Hall Referee",
              x_handle: "@iso_ref",
              avatar_url: null,
              is_active: true,
            },
          ]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }

      if (url.includes("/rest/v1/rail_metadata")) {
        return new Response(JSON.stringify({ message: "permission denied" }), {
          status: 500,
          headers: { "content-type": "application/json" },
        });
      }

      if (url.includes("/rest/v1/odds_snapshots")) {
        expect(url).toContain("order=captured_at.desc");
        return new Response(
          JSON.stringify([
            {
              id: 42,
              bet_vault_pda: vaultPda,
              network: "devnet",
              captured_at: "2026-12-05T17:00:00.000Z",
              prob_a: 0.7,
              pot_usdc: 120,
              event_type: "trade",
              trade_side: "yes",
              trade_amount_usdc: 12,
              tx_signature: "sig-iso-42",
            },
          ]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }

      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const enrichment = await readAnalyticsEnrichment("devnet");

    expect(enrichment.degraded).toBe(true);
    expect(enrichment.verifiedResolvers[resolver]?.displayName).toBe("Isolated Ref");
    expect(enrichment.railMetadata).toEqual({});
    expect(enrichment.oddsSnapshots[vaultPda]).toHaveLength(1);
    expect(enrichment.oddsSnapshots[vaultPda][0].txSignature).toBe("sig-iso-42");
  });
});
