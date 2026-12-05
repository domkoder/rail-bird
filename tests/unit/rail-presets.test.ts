import { describe, expect, it } from "vitest";
import { Keypair } from "@solana/web3.js";
import { DISCIPLINES, previewRailBirdName } from "@/lib/match-format";
import {
  MAX_RAIL_TITLE_LEN,
  RAIL_PRESETS,
  resolveRailCreationParams,
  validateRailTitle,
  validateStreamUrl,
} from "@/lib/rail-presets";

describe("RAIL_PRESETS & resolveRailCreationParams", () => {
  it("exposes three curated cue-sports presets", () => {
    expect(RAIL_PRESETS.map((p) => p.id)).toEqual([
      "quick-hall",
      "stream-league",
      "pro-final",
    ]);
    expect(RAIL_PRESETS.map((p) => p.name)).toEqual([
      "Quick Hall Match",
      "Stream / League Set",
      "Pro Watch-Party Final",
    ]);
  });

  it("resolves safe protocol parameters for each preset on devnet and mainnet", () => {
    const creator = Keypair.generate().publicKey.toBase58();

    const quickDevnet = resolveRailCreationParams("quick-hall", "devnet", creator);
    expect(quickDevnet.minTotal).toBe(10);
    expect(quickDevnet.lpBps).toBe(5000);
    expect(quickDevnet.commitDurationSecs).toBe(300);
    expect(quickDevnet.marketDurationSecs).toBe(3600);
    expect(quickDevnet.voidGraceSecs).toBe(600);
    expect(quickDevnet.resolver).toBe(creator);

    const proMainnet = resolveRailCreationParams("pro-final", "mainnet", creator);
    expect(proMainnet.minTotal).toBe(50);
    expect(proMainnet.lpBps).toBe(6000);
    expect(proMainnet.commitDurationSecs).toBe(1800);
    expect(proMainnet.marketDurationSecs).toBe(14400);
    expect(proMainnet.voidGraceSecs).toBe(86400);
  });

  it("applies clamped Advanced overrides and validates custom Resolver pubkey", () => {
    const creator = Keypair.generate().publicKey.toBase58();
    const customResolver = Keypair.generate().publicKey.toBase58();

    const resolved = resolveRailCreationParams("stream-league", "devnet", creator, {
      minTotal: 35,
      lpPct: 65,
      commitMins: 12,
      matchMins: 90,
      voidGraceMins: 30,
      resolver: customResolver,
    });

    expect(resolved).toEqual({
      minTotal: 35,
      lpBps: 6500,
      commitDurationSecs: 720,
      marketDurationSecs: 5400,
      voidGraceSecs: 1800,
      resolver: customResolver,
    });

    expect(() =>
      resolveRailCreationParams("quick-hall", "devnet", creator, {
        resolver: "not-a-valid-pubkey",
      }),
    ).toThrow(/invalid resolver/i);

    // Enforces >= 600s (10 min) match duration so launchBetVault always has a 5-min launch buffer
    const clampedShort = resolveRailCreationParams("quick-hall", "devnet", creator, {
      matchMins: 5,
    });
    expect(clampedShort.marketDurationSecs).toBe(600);
  });
});

describe("previewRailBirdName (64-byte UTF-8 validator)", () => {
  it("validates titles across all eight cue-sports disciplines", () => {
    for (const discipline of DISCIPLINES) {
      const preview = previewRailBirdName({
        discipline,
        race: "R7",
        playerA: "Player A",
        playerB: "Player B",
      });
      expect(preview.isValid).toBe(true);
      expect(preview.error).toBeNull();
      expect(preview.formatted).toBe(`RB|${discipline}|R7|Player A vs Player B`);
      expect(preview.byteLength).toBeLessThanOrEqual(64);
    }
  });

  it("rejects titles exceeding 64 UTF-8 bytes including multibyte characters", () => {
    const preview = previewRailBirdName({
      discipline: "One-Pocket",
      race: "R15",
      playerA: "Aleksandr Chigorin-Štěpánek",
      playerB: "Maximiliano Rodríguez-Vázquez",
    });
    expect(preview.isValid).toBe(false);
    expect(preview.byteLength).toBeGreaterThan(64);
    expect(preview.error).toMatch(/max 64/i);
  });

  it("requires both player names", () => {
    const preview = previewRailBirdName({
      discipline: "Snooker",
      race: "R10",
      playerA: "Ronnie",
      playerB: "   ",
    });
    expect(preview.isValid).toBe(false);
    expect(preview.error).toMatch(/both player names/i);
  });
});

describe("validateStreamUrl", () => {
  it("accepts blank input as null and accepts valid YouTube/Twitch HTTPS URLs", () => {
    expect(validateStreamUrl("")).toEqual({ ok: true, url: null });
    expect(validateStreamUrl("   ")).toEqual({ ok: true, url: null });
    expect(validateStreamUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toEqual({
      ok: true,
      url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    });
    expect(validateStreamUrl("https://youtu.be/dQw4w9WgXcQ")).toEqual({
      ok: true,
      url: "https://youtu.be/dQw4w9WgXcQ",
    });
    expect(validateStreamUrl("https://www.twitch.tv/snookerlive")).toEqual({
      ok: true,
      url: "https://www.twitch.tv/snookerlive",
    });
  });

  it("rejects non-HTTPS, javascript:, and non-YouTube/Twitch URLs", () => {
    expect(validateStreamUrl("http://youtube.com/watch?v=abc").ok).toBe(false);
    expect(validateStreamUrl("javascript:alert(1)").ok).toBe(false);
    expect(validateStreamUrl("https://evil.example.com/stream").ok).toBe(false);
    expect(validateStreamUrl("https://youtube.com.evil.com/watch?v=1").ok).toBe(false);
  });
});

describe("validateRailTitle", () => {
  it("accepts blank input as null and trims valid tournament/round titles", () => {
    expect(validateRailTitle("")).toEqual({ ok: true, title: null });
    expect(validateRailTitle("   ")).toEqual({ ok: true, title: null });
    expect(validateRailTitle("  Quarter-Final · Phoenix Open 2026 🔥  ")).toEqual({
      ok: true,
      title: "Quarter-Final · Phoenix Open 2026 🔥",
    });
  });

  it("rejects titles exceeding MAX_RAIL_TITLE_LEN characters", () => {
    const tooLong = "A".repeat(MAX_RAIL_TITLE_LEN + 1);
    const result = validateRailTitle(tooLong);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/160/);
    }
  });
});
