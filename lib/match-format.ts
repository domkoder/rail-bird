/**
 * Cue sports Match metadata packing, parsing, and Rail lifecycle classification
 * for the 64-byte on-chain name field.
 * Format: "RB|<Discipline>|R<Race>|<PlayerA> vs <PlayerB>"
 */

export const DISCIPLINES = [
  "8-Ball",
  "9-Ball",
  "10-Ball",
  "Blackball",
  "Snooker",
  "Heyball",
  "One-Pocket",
  "Carom",
] as const;

export type Discipline = (typeof DISCIPLINES)[number];

export interface ParsedMatch {
  raw: string;
  isRailBird: boolean;
  discipline: string;
  race: string;
  playerA: string;
  playerB: string;
  displayTitle: string;
}

export type RailLifecycleKey =
  | "opening-stakes"
  | "ready-to-launch"
  | "live-trading"
  | "awaiting-resolution"
  | "settled"
  | "voided"
  | "refunding";

export interface RailLifecycleStatus {
  key: RailLifecycleKey;
  label: string;
  tone: "positive" | "warning" | "negative" | "neutral";
}

export interface RailLifecycleInput {
  voided: boolean;
  settled: boolean;
  refunding: boolean;
  launched: boolean;
  winningSide: number;
  commitEndTs: number | { toNumber(): number };
  marketEndTs: number | { toNumber(): number };
}

function toTsNumber(ts: number | { toNumber(): number }): number {
  return typeof ts === "number" ? ts : ts.toNumber();
}

export function decodeOnChainName(bytes: number[] | Uint8Array): string {
  const arr = Array.from(bytes);
  const zeroIdx = arr.indexOf(0);
  const trimmed = zeroIdx >= 0 ? arr.slice(0, zeroIdx) : arr;
  return new TextDecoder().decode(new Uint8Array(trimmed)).trim();
}

export interface RailBirdNamePreview {
  formatted: string;
  byteLength: number;
  maxBytes: number;
  isValid: boolean;
  error: string | null;
}

export function previewRailBirdName(input: {
  discipline: string;
  race: string;
  playerA: string;
  playerB: string;
}): RailBirdNamePreview {
  const a = input.playerA.trim().replaceAll("|", "").trim();
  const b = input.playerB.trim().replaceAll("|", "").trim();
  const d = input.discipline.trim().replaceAll("|", "").trim();
  const r = input.race.trim().replaceAll("|", "").trim();
  const formatted = `RB|${d}|${r}|${a} vs ${b}`;
  const byteLength = new TextEncoder().encode(formatted).length;

  if (!a || !b) {
    return {
      formatted,
      byteLength,
      maxBytes: 64,
      isValid: false,
      error: "Enter both player names.",
    };
  }
  if (!d || !r) {
    return {
      formatted,
      byteLength,
      maxBytes: 64,
      isValid: false,
      error: "Select a discipline and race format.",
    };
  }
  if (byteLength > 64) {
    return {
      formatted,
      byteLength,
      maxBytes: 64,
      isValid: false,
      error: `Match title is ${byteLength} bytes (max 64). Shorten player names.`,
    };
  }
  return {
    formatted,
    byteLength,
    maxBytes: 64,
    isValid: true,
    error: null,
  };
}

export function encodeRailBirdName(input: {
  discipline: string;
  race: string;
  playerA: string;
  playerB: string;
}): string {
  const preview = previewRailBirdName(input);
  if (!preview.isValid) {
    throw new Error(preview.error ?? "Invalid Match title.");
  }
  return preview.formatted;
}

export function parseRailBirdName(raw: string): ParsedMatch {
  if (raw.startsWith("RB|")) {
    const parts = raw.split("|");
    if (parts.length >= 4) {
      const discipline = parts[1];
      const race = parts[2];
      const vsPart = parts.slice(3).join("|");
      const [playerA, playerB] = vsPart.split(/\s+vs\s+/i);
      if (playerA && playerB) {
        return {
          raw,
          isRailBird: true,
          discipline,
          race,
          playerA: playerA.trim(),
          playerB: playerB.trim(),
          displayTitle: `${playerA.trim()} vs ${playerB.trim()}`,
        };
      }
    }
  }
  return {
    raw,
    isRailBird: false,
    discipline: "Cue / General",
    race: "Match",
    playerA: "YES",
    playerB: "NO",
    displayTitle: raw || "Untitled Rail",
  };
}

export function getRailLifecycleStatus(
  vault: RailLifecycleInput,
  now = Math.floor(Date.now() / 1000),
): RailLifecycleStatus {
  if (vault.voided) {
    return { key: "voided", label: "Voided", tone: "negative" };
  }
  if (vault.settled) {
    const label =
      vault.winningSide === 1
        ? "Player A Won"
        : vault.winningSide === 2
          ? "Player B Won"
          : "Settled";
    return { key: "settled", label, tone: "positive" };
  }
  if (vault.refunding) {
    return { key: "refunding", label: "Refunding", tone: "negative" };
  }
  if (vault.launched) {
    if (now >= toTsNumber(vault.marketEndTs)) {
      return { key: "awaiting-resolution", label: "Awaiting Resolution", tone: "warning" };
    }
    return { key: "live-trading", label: "Live Trading", tone: "positive" };
  }
  if (now < toTsNumber(vault.commitEndTs)) {
    return { key: "opening-stakes", label: "Opening Stakes Open", tone: "warning" };
  }
  return { key: "ready-to-launch", label: "Ready to Launch", tone: "warning" };
}

export function formatShortKey(key: string): string {
  if (key.length <= 10) return key;
  return `${key.slice(0, 4)}…${key.slice(-4)}`;
}

export function formatCountdown(targetTs: number, nowSecs = Math.floor(Date.now() / 1000)): string {
  const diff = targetTs - nowSecs;
  if (diff <= 0) return "Ended";
  const d = Math.floor(diff / 86400);
  const h = Math.floor((diff % 86400) / 3600);
  const m = Math.floor((diff % 3600) / 60);
  const s = diff % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}
