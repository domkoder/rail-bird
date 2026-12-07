import { describe, expect, it, vi } from "vitest";
import { createEmptyBoardEnrichment, formatLiveFrameScore } from "@/lib/enrichment";
import { mergeBoardEnrichment, splitRailsByTier, type BoardRail } from "@/lib/rails-board";

function makeBoardRail(overrides: Partial<BoardRail> = {}): BoardRail {
  return {
    pda: "VaultPda11111111111111111111111111111111111",
    marketPda: null,
    resolver: "Resolver11111111111111111111111111111111111",
    match: {
      isRailBird: true,
      discipline: "Snooker",
      race: "R10",
      playerA: "Ronnie O'Sullivan",
      playerB: "Judd Trump",
      displayTitle: "Ronnie O'Sullivan vs Judd Trump",
      raw: "RB|Snooker|R10|Ronnie O'Sullivan vs Judd Trump",
    },
    status: { key: "live-trading", label: "Live Trading", tone: "positive" },
    odds: { yesPrice: 0.6, yesPct: 60, noPct: 40, source: "live-pool" },
    potUsdc: 100,
    commitCount: 4,
    commitEndTs: 1000,
    marketEndTs: 5000,
    launched: true,
    ...overrides,
  };
}

describe("formatLiveFrameScore", () => {
  it("formats frame score with race target when present", () => {
    expect(
      formatLiveFrameScore({
        betVaultPda: "pda",
        network: "devnet",
        title: null,
        streamUrl: null,
        venue: null,
        scoreA: 7,
        scoreB: 5,
        raceTarget: 10,
        frameNote: null,
        updatedAt: "2026-12-06T12:00:00Z",
        updatedBy: null,
      }),
    ).toBe("7–5 (Race to 10)");
  });

  it("formats frame score without race target when raceTarget is null", () => {
    expect(
      formatLiveFrameScore({
        betVaultPda: "pda",
        network: "devnet",
        title: null,
        streamUrl: null,
        venue: null,
        scoreA: 2,
        scoreB: 1,
        raceTarget: null,
        frameNote: null,
        updatedAt: "2026-12-06T12:00:00Z",
        updatedBy: null,
      }),
    ).toBe("2–1");
  });

  it("returns null when metadata is missing or scores are unset", () => {
    expect(formatLiveFrameScore(null)).toBeNull();
    expect(
      formatLiveFrameScore({
        betVaultPda: "pda",
        network: "devnet",
        title: null,
        streamUrl: "https://youtube.com/watch?v=abc",
        venue: "York",
        scoreA: null,
        scoreB: null,
        raceTarget: 10,
        frameNote: null,
        updatedAt: "2026-12-06T12:00:00Z",
        updatedBy: null,
      }),
    ).toBeNull();
  });
});

describe("mergeBoardEnrichment & splitRailsByTier", () => {
  it("separates Verified Rails from Community Rails and attaches live frame scores", () => {
    const verifiedResolverKey = "VerifiedRes11111111111111111111111111111111";
    const communityResolverKey = "CommunityRes1111111111111111111111111111111";

    const verifiedRail = makeBoardRail({
      pda: "VerifiedVault111111111111111111111111111111",
      resolver: verifiedResolverKey,
    });
    const communityRail = makeBoardRail({
      pda: "CommunityVault11111111111111111111111111111",
      resolver: communityResolverKey,
    });

    const enrichment = createEmptyBoardEnrichment("devnet", false);
    enrichment.verifiedResolvers[verifiedResolverKey] = {
      pubkey: verifiedResolverKey,
      network: "devnet",
      displayName: "RailBird Watch-Party",
      role: "Official Watch-Party",
      xHandle: "@railbird_live",
      avatarUrl: null,
      isActive: true,
    };
    enrichment.railMetadata[verifiedRail.pda] = {
      betVaultPda: verifiedRail.pda,
      network: "devnet",
      title: "Semi-Final · UK Championship",
      streamUrl: null,
      venue: "York Barbican",
      scoreA: 8,
      scoreB: 6,
      raceTarget: 10,
      frameNote: "Frame 15",
      updatedAt: "2026-12-06T15:00:00Z",
      updatedBy: verifiedResolverKey,
    };

    const merged = mergeBoardEnrichment([verifiedRail, communityRail], enrichment);
    const { verified, community } = splitRailsByTier(merged);

    expect(verified).toHaveLength(1);
    expect(verified[0].tier).toBe("verified");
    expect(verified[0].verifiedResolver?.displayName).toBe("RailBird Watch-Party");
    expect(verified[0].liveFrameScore).toBe("8–6 (Race to 10)");

    expect(community).toHaveLength(1);
    expect(community[0].tier).toBe("community");
    expect(community[0].verifiedResolver).toBeNull();
    expect(community[0].liveFrameScore).toBeNull();
  });

  it("classifies all Rails as Community Rails cleanly when enrichment is degraded/empty", () => {
    const rail = makeBoardRail();
    const merged = mergeBoardEnrichment([rail], createEmptyBoardEnrichment("devnet", true));
    const { verified, community } = splitRailsByTier(merged);

    expect(verified).toHaveLength(0);
    expect(community).toHaveLength(1);
    expect(community[0].liveFrameScore).toBeNull();
  });

  it("sorts active Rails newest-first at the top, followed by settled/voided/refunding newest-first below", () => {
    const olderLive = makeBoardRail({
      pda: "OlderLive1111111111111111111111111111111111",
      status: { key: "live-trading", label: "Live Trading", tone: "positive" },
      potUsdc: 500,
      commitEndTs: 1_700_000_000,
    });
    const newerOpening = makeBoardRail({
      pda: "NewerOpening1111111111111111111111111111111",
      status: { key: "opening-stakes", label: "Opening Stakes", tone: "warning" },
      potUsdc: 10,
      commitEndTs: 1_700_005_000,
    });
    const newestSettled = makeBoardRail({
      pda: "NewestSettled111111111111111111111111111111",
      status: { key: "settled", label: "Settled", tone: "neutral" },
      potUsdc: 1000,
      commitEndTs: 1_700_010_000,
    });
    const olderVoided = makeBoardRail({
      pda: "OlderVoided11111111111111111111111111111111",
      status: { key: "voided", label: "Voided", tone: "negative" },
      potUsdc: 50,
      commitEndTs: 1_699_000_000,
    });
    const legacyActiveNoMeta = makeBoardRail({
      pda: "LegacyActive1111111111111111111111111111111",
      status: { key: "opening-stakes", label: "Opening Stakes", tone: "warning" },
      potUsdc: 20,
      commitEndTs: 1_700_002_000,
    });

    const enrichment = createEmptyBoardEnrichment("devnet", false);
    enrichment.railMetadata[olderLive.pda] = {
      betVaultPda: olderLive.pda,
      network: "devnet",
      title: null,
      streamUrl: null,
      venue: null,
      scoreA: null,
      scoreB: null,
      raceTarget: null,
      frameNote: null,
      createdAt: new Date(1_700_000_000 * 1000).toISOString(),
      updatedAt: new Date(1_700_000_000 * 1000).toISOString(),
      updatedBy: null,
    };
    enrichment.railMetadata[newerOpening.pda] = {
      betVaultPda: newerOpening.pda,
      network: "devnet",
      title: "Quarter-Final · Phoenix Open",
      streamUrl: null,
      venue: null,
      scoreA: null,
      scoreB: null,
      raceTarget: null,
      frameNote: null,
      createdAt: new Date(1_700_005_000 * 1000).toISOString(),
      updatedAt: new Date(1_700_005_000 * 1000).toISOString(),
      updatedBy: null,
    };
    enrichment.railMetadata[newestSettled.pda] = {
      betVaultPda: newestSettled.pda,
      network: "devnet",
      title: null,
      streamUrl: null,
      venue: null,
      scoreA: null,
      scoreB: null,
      raceTarget: null,
      frameNote: null,
      createdAt: new Date(1_700_010_000 * 1000).toISOString(),
      updatedAt: new Date(1_700_010_000 * 1000).toISOString(),
      updatedBy: null,
    };

    const merged = mergeBoardEnrichment(
      [olderVoided, olderLive, newestSettled, legacyActiveNoMeta, newerOpening],
      enrichment,
    );

    expect(merged.map((r) => r.pda)).toEqual([
      newerOpening.pda,
      legacyActiveNoMeta.pda,
      olderLive.pda,
      newestSettled.pda,
      olderVoided.pda,
    ]);
  });

  it("never lets a legacy Rail with a future commitEndTs outrank a newly created Rail with createdAt", () => {
    const nowSecs = Math.floor(Date.now() / 1000);
    const newlyCreated = makeBoardRail({
      pda: "NewlyCreated1111111111111111111111111111111",
      status: { key: "opening-stakes", label: "Opening Stakes", tone: "warning" },
      commitEndTs: nowSecs + 300,
    });
    const legacyLongWindow = makeBoardRail({
      pda: "LegacyLong111111111111111111111111111111111",
      status: { key: "opening-stakes", label: "Opening Stakes", tone: "warning" },
      commitEndTs: nowSecs + 7200,
    });

    const enrichment = createEmptyBoardEnrichment("devnet", false);
    enrichment.railMetadata[newlyCreated.pda] = {
      betVaultPda: newlyCreated.pda,
      network: "devnet",
      title: "Semi-Final · US Open",
      streamUrl: null,
      venue: null,
      scoreA: null,
      scoreB: null,
      raceTarget: null,
      frameNote: null,
      createdAt: new Date(nowSecs * 1000).toISOString(),
      updatedAt: new Date(nowSecs * 1000).toISOString(),
      updatedBy: null,
    };

    const merged = mergeBoardEnrichment([legacyLongWindow, newlyCreated], enrichment);
    expect(merged.map((r) => r.pda)).toEqual([newlyCreated.pda, legacyLongWindow.pda]);
  });

  it("does not call Date.now() during initial empty-board merge (Next.js cacheComponents SSR safety)", () => {
    const dateNowSpy = vi.spyOn(Date, "now");
    try {
      const merged = mergeBoardEnrichment([], createEmptyBoardEnrichment("devnet", false));
      expect(merged).toEqual([]);
      expect(dateNowSpy).not.toHaveBeenCalled();
    } finally {
      dateNowSpy.mockRestore();
    }
  });
});
