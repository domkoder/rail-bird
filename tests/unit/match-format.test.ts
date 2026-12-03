import { describe, expect, it } from "vitest";
import {
  DISCIPLINES,
  decodeOnChainName,
  encodeRailBirdName,
  formatCountdown,
  formatShortKey,
  getRailLifecycleStatus,
  parseRailBirdName,
} from "@/lib/match-format";

describe("Match 64-byte encoding and decoding", () => {
  it("encodes and parses a standard RailBird cue-sports Match name", () => {
    const encoded = encodeRailBirdName({
      discipline: "Snooker",
      race: "R10",
      playerA: "Ronnie O'Sullivan",
      playerB: "Judd Trump",
    });

    expect(encoded).toBe("RB|Snooker|R10|Ronnie O'Sullivan vs Judd Trump");
    expect(new TextEncoder().encode(encoded).length).toBeLessThanOrEqual(64);

    const parsed = parseRailBirdName(encoded);
    expect(parsed).toEqual({
      raw: encoded,
      isRailBird: true,
      discipline: "Snooker",
      race: "R10",
      playerA: "Ronnie O'Sullivan",
      playerB: "Judd Trump",
      displayTitle: "Ronnie O'Sullivan vs Judd Trump",
    });
  });

  it("sanitizes pipe characters and surrounding whitespace when encoding", () => {
    const encoded = encodeRailBirdName({
      discipline: " 9-Ball ",
      race: " R|7 ",
      playerA: " Ade | Pro ",
      playerB: " Tunde|King ",
    });

    expect(encoded).toBe("RB|9-Ball|R7|Ade  Pro vs TundeKing");
    const parsed = parseRailBirdName(encoded);
    expect(parsed.isRailBird).toBe(true);
    expect(parsed.discipline).toBe("9-Ball");
    expect(parsed.race).toBe("R7");
    expect(parsed.playerA).toBe("Ade  Pro");
    expect(parsed.playerB).toBe("TundeKing");
  });

  it("throws when encoded UTF-8 byte length exceeds 64 bytes", () => {
    expect(() =>
      encodeRailBirdName({
        discipline: "One-Pocket",
        race: "R11",
        playerA: "VeryLongCueSportsPlayerNameOne",
        playerB: "VeryLongCueSportsPlayerNameTwo",
      }),
    ).toThrow(/max 64/i);
  });

  it("counts multi-byte UTF-8 characters against the 64-byte limit", () => {
    // Each é is 2 bytes in UTF-8. 30 * 2 = 60 bytes + prefix > 64 bytes
    const accented = "é".repeat(25);
    expect(() =>
      encodeRailBirdName({
        discipline: "8-Ball",
        race: "R5",
        playerA: accented,
        playerB: "Bob",
      }),
    ).toThrow(/max 64/i);
  });

  it("decodes null-padded 64-byte on-chain arrays", () => {
    const raw = "RB|8-Ball|R5|Alice vs Bob";
    const bytes = new Uint8Array(64);
    bytes.set(new TextEncoder().encode(raw));

    expect(decodeOnChainName(bytes)).toBe(raw);
    expect(decodeOnChainName(Array.from(bytes))).toBe(raw);
  });

  it("falls back cleanly for non-RailBird Bet Vault names", () => {
    const parsed = parseRailBirdName("Will BTC hit 100k?");
    expect(parsed).toEqual({
      raw: "Will BTC hit 100k?",
      isRailBird: false,
      discipline: "Cue / General",
      race: "Match",
      playerA: "YES",
      playerB: "NO",
      displayTitle: "Will BTC hit 100k?",
    });
  });

  it("exposes all 8 supported cue-sports disciplines", () => {
    expect(DISCIPLINES).toEqual([
      "8-Ball",
      "9-Ball",
      "10-Ball",
      "Blackball",
      "Snooker",
      "Heyball",
      "One-Pocket",
      "Carom",
    ]);
  });
});

describe("Rail lifecycle status and formatting", () => {
  const baseVault = {
    voided: false,
    settled: false,
    refunding: false,
    launched: false,
    winningSide: 0,
    commitEndTs: 2000,
    marketEndTs: 5000,
  };

  it("classifies Opening Stakes Open, Ready to Launch, Live Trading, Awaiting Resolution, Settled, and Voided", () => {
    expect(getRailLifecycleStatus(baseVault, 1000)).toMatchObject({
      key: "opening-stakes",
      label: "Opening Stakes Open",
    });
    expect(getRailLifecycleStatus(baseVault, 2000)).toMatchObject({
      key: "ready-to-launch",
      label: "Ready to Launch",
    });
    expect(getRailLifecycleStatus({ ...baseVault, launched: true }, 3000)).toMatchObject({
      key: "live-trading",
      label: "Live Trading",
    });
    expect(getRailLifecycleStatus({ ...baseVault, launched: true }, 5000)).toMatchObject({
      key: "awaiting-resolution",
      label: "Awaiting Resolution",
    });
    expect(
      getRailLifecycleStatus({ ...baseVault, launched: true, settled: true, winningSide: 1 }, 6000),
    ).toMatchObject({
      key: "settled",
      label: "Player A Won",
    });
    expect(getRailLifecycleStatus({ ...baseVault, voided: true }, 6000)).toMatchObject({
      key: "voided",
      label: "Voided",
    });
    expect(getRailLifecycleStatus({ ...baseVault, refunding: true }, 6000)).toMatchObject({
      key: "refunding",
      label: "Refunding",
    });
  });

  it("formats short keys and countdowns", () => {
    expect(formatShortKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y")).toBe("GV1F…N16y");
    expect(formatShortKey("short")).toBe("short");
    expect(formatCountdown(1000, 1000)).toBe("Ended");
    expect(formatCountdown(1045, 1000)).toBe("45s");
    expect(formatCountdown(1000 + 125, 1000)).toBe("2m 5s");
    expect(formatCountdown(1000 + 3720, 1000)).toBe("1h 2m");
    expect(formatCountdown(1000 + 90000, 1000)).toBe("1d 1h");
  });
});
