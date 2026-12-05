import { describe, expect, it } from "vitest";
import { Keypair, PublicKey } from "@solana/web3.js";
import { BN } from "@anchor-lang/core";
import type { BetVaultAccount, MarketAccount } from "@pm-amm/sdk";
import {
  MAX_OVERLAY_POLL_INTERVAL_MS,
  MIN_OVERLAY_POLL_INTERVAL_MS,
  OVERLAY_POLL_INTERVAL_MS,
  deriveOverlayViewModel,
  formatOverlayPot,
  formatOverlayRaceLabel,
  resolveOverlayNetwork,
  resolveOverlayPollIntervalMs,
} from "@/lib/obs-overlay";
import type { LoadedRailDetail } from "@/lib/rail-detail";
import type { SingleRailEnrichmentPayload } from "@/lib/enrichment";

function makeLoadedDetail(overrides?: Partial<LoadedRailDetail>): LoadedRailDetail {
  const authority = Keypair.generate().publicKey;
  const resolver = Keypair.generate().publicKey;
  const vaultPda = Keypair.generate().publicKey;
  const now = 1_700_000_000;

  const vault = {
    authority,
    resolver,
    commitEndTs: new BN(now - 600),
    marketEndTs: new BN(now + 3600),
    yesTotal: new BN(60_000_000),
    noTotal: new BN(40_000_000),
    minTotal: new BN(20_000_000),
    payoutPool: new BN(0),
    launched: true,
    settled: false,
    voided: false,
    refunding: false,
    winningSide: 0,
    voidGraceSecs: new BN(3600),
    market: Keypair.generate().publicKey,
    allowlistLen: 0,
    allowlist: [],
    name: [],
  } as unknown as BetVaultAccount;

  return {
    pda: vaultPda.toBase58(),
    marketPda: Keypair.generate().publicKey.toBase58(),
    vault,
    market: null as MarketAccount | null,
    position: null,
    match: {
      raw: "RB|Snooker|R10|Ronnie O'Sullivan vs Judd Trump",
      isRailBird: true,
      discipline: "Snooker",
      race: "R10",
      playerA: "Ronnie O'Sullivan",
      playerB: "Judd Trump",
      displayTitle: "Ronnie O'Sullivan vs Judd Trump",
    },
    odds: {
      yesPct: 62,
      noPct: 38,
      yesPrice: 0.62,
      source: "live-pool",
    },
    yesTotalUsdc: 60,
    noTotalUsdc: 40,
    minTotalUsdc: 20,
    payoutPoolUsdc: 0,
    userYesStakeUsdc: 0,
    userNoStakeUsdc: 0,
    userYesSharesUsdc: 0,
    userNoSharesUsdc: 0,
    allowlist: [],
    ...overrides,
  };
}

describe("obs-overlay domain logic", () => {
  it("resolves overlay network query param with devnet default", () => {
    expect(resolveOverlayNetwork(undefined)).toBe("devnet");
    expect(resolveOverlayNetwork(null)).toBe("devnet");
    expect(resolveOverlayNetwork("")).toBe("devnet");
    expect(resolveOverlayNetwork("invalid")).toBe("devnet");
    expect(resolveOverlayNetwork("devnet")).toBe("devnet");
    expect(resolveOverlayNetwork("mainnet")).toBe("mainnet");
  });

  it("clamps overlay poll interval query param to safe bounds", () => {
    expect(resolveOverlayPollIntervalMs(undefined)).toBe(OVERLAY_POLL_INTERVAL_MS);
    expect(resolveOverlayPollIntervalMs("abc")).toBe(OVERLAY_POLL_INTERVAL_MS);
    expect(resolveOverlayPollIntervalMs("-500")).toBe(OVERLAY_POLL_INTERVAL_MS);
    expect(resolveOverlayPollIntervalMs("100")).toBe(MIN_OVERLAY_POLL_INTERVAL_MS);
    expect(resolveOverlayPollIntervalMs("999999")).toBe(MAX_OVERLAY_POLL_INTERVAL_MS);
    expect(resolveOverlayPollIntervalMs("5000")).toBe(5_000);
  });

  it("formats cue-sports race labels cleanly from on-chain R-code or metadata target", () => {
    expect(formatOverlayRaceLabel("R10", null)).toBe("Race to 10");
    expect(formatOverlayRaceLabel("R9", 11)).toBe("Race to 11");
    expect(formatOverlayRaceLabel("Race to 7", null)).toBe("Race to 7");
    expect(formatOverlayRaceLabel("Match", null)).toBe("Match");
  });

  it("formats escrowed pot with currency symbol", () => {
    expect(formatOverlayPot(100, "mUSDC")).toBe("$100.00 mUSDC");
    expect(formatOverlayPot(1250.5, "USDC")).toBe("$1,250.50 USDC");
  });

  it("derives full broadcast overlay model when Supabase enrichment and Verified Resolver are present", () => {
    const detail = makeLoadedDetail();
    const resolverKey = detail.vault.resolver.toBase58();
    const enrichment: SingleRailEnrichmentPayload = {
      network: "devnet",
      pda: detail.pda,
      degraded: false,
      verifiedResolvers: {
        [resolverKey]: {
          pubkey: resolverKey,
          network: "devnet",
          displayName: "RailBird Official",
          role: "UK Championship Watch-Party",
          xHandle: "@railbird_xyz",
          avatarUrl: null,
          isActive: true,
        },
      },
      railMetadata: {
        betVaultPda: detail.pda,
        network: "devnet",
        title: "UK Championship Final · O'Sullivan vs Trump",
        streamUrl: "https://youtube.com/watch?v=abc12345678",
        venue: "York Barbican",
        scoreA: 8,
        scoreB: 7,
        raceTarget: 10,
        frameNote: "Frame 16 · Decider looming",
        updatedAt: "2026-12-05T12:00:00.000Z",
        updatedBy: resolverKey,
      },
      oddsSnapshots: [],
    };

    const vm = deriveOverlayViewModel({
      detail,
      enrichment,
      network: "devnet",
      origin: "https://railbird.app",
      nowSecs: 1_700_000_000,
    });

    expect(vm.title).toBe("UK Championship Final · O'Sullivan vs Trump");
    expect(vm.discipline).toBe("Snooker");
    expect(vm.raceLabel).toBe("Race to 10");
    expect(vm.playerA).toBe("Ronnie O'Sullivan");
    expect(vm.playerB).toBe("Judd Trump");
    expect(vm.yesPct).toBe(62);
    expect(vm.noPct).toBe(38);
    expect(vm.oddsSourceLabel).toBe("Live Odds");
    expect(vm.totalPotUsdc).toBe(100);
    expect(vm.formattedPot).toBe("$100.00 mUSDC");
    expect(vm.verifiedResolver).toEqual({
      displayName: "RailBird Official",
      role: "UK Championship Watch-Party",
    });
    expect(vm.liveScore).toEqual({
      scoreA: 8,
      scoreB: 7,
      summary: "8–7",
      frameNote: "Frame 16 · Decider looming",
    });
    expect(vm.railUrl).toBe(`https://railbird.app/rail/${detail.pda}`);
    expect(vm.status.label).toBe("Live Trading");
    expect(vm.isDegradedEnrichment).toBe(false);
    expect(OVERLAY_POLL_INTERVAL_MS).toBeGreaterThanOrEqual(5_000);
  });

  it("degrades cleanly to Solana-only state when Supabase enrichment is absent or degraded", () => {
    const detail = makeLoadedDetail({
      odds: {
        yesPct: 55,
        noPct: 45,
        yesPrice: 0.55,
        source: "opening-stakes",
      },
    });
    const resolverKey = detail.vault.resolver.toBase58();
    const inactiveEnrichment: SingleRailEnrichmentPayload = {
      network: "mainnet",
      pda: detail.pda,
      degraded: true,
      verifiedResolvers: {
        [resolverKey]: {
          pubkey: resolverKey,
          network: "mainnet",
          displayName: "Inactive Hall",
          role: "Referee",
          xHandle: null,
          avatarUrl: null,
          isActive: false,
        },
      },
      railMetadata: null,
      oddsSnapshots: [],
    };

    const vm = deriveOverlayViewModel({
      detail,
      enrichment: inactiveEnrichment,
      network: "mainnet",
      origin: "https://railbird.app/",
      nowSecs: 1_700_000_000,
    });

    expect(vm.title).toBe("Ronnie O'Sullivan vs Judd Trump");
    expect(vm.discipline).toBe("Snooker");
    expect(vm.raceLabel).toBe("Race to 10");
    expect(vm.verifiedResolver).toBeNull();
    expect(vm.liveScore).toBeNull();
    expect(vm.oddsSourceLabel).toBe("Opening Odds");
    expect(vm.formattedPot).toBe("$100.00 USDC");
    expect(vm.railUrl).toBe(`https://railbird.app/rail/${detail.pda}`);
    expect(vm.isDegradedEnrichment).toBe(true);
  });

  it("handles valid null enrichment (Solana-only before enrichment resolves)", () => {
    const detail = makeLoadedDetail({
      pda: PublicKey.default.toBase58(),
    });
    const vm = deriveOverlayViewModel({
      detail,
      enrichment: null,
      network: "devnet",
      origin: "http://localhost:3000",
      nowSecs: 1_700_000_000,
    });

    expect(vm.title).toBe("Ronnie O'Sullivan vs Judd Trump");
    expect(vm.verifiedResolver).toBeNull();
    expect(vm.liveScore).toBeNull();
    expect(vm.isDegradedEnrichment).toBe(false);
  });
});
