import { PublicKey } from "@solana/web3.js";
import type { Discipline } from "./match-format";
import type { NetworkId } from "./network-constants";

export type RailPresetId = "quick-hall" | "stream-league" | "pro-final";

export interface RailPreset {
  id: RailPresetId;
  name: string;
  tagline: string;
  defaultDiscipline: Discipline;
  defaultRace: string;
  minTotal: number;
  lpPct: number;
  commitMins: number;
  matchMins: number;
  voidGraceMinsDevnet: number;
  voidGraceMinsMainnet: number;
}

export const RAIL_PRESETS: readonly RailPreset[] = [
  {
    id: "quick-hall",
    name: "Quick Hall Match",
    tagline: "Fast in-hall money match or casual set with a 5-min Opening Stakes window.",
    defaultDiscipline: "9-Ball",
    defaultRace: "R7",
    minTotal: 10,
    lpPct: 50,
    commitMins: 5,
    matchMins: 60,
    voidGraceMinsDevnet: 10,
    voidGraceMinsMainnet: 120,
  },
  {
    id: "stream-league",
    name: "Stream / League Set",
    tagline: "Livestreamed league or club match with deeper liquidity and a 2-hour live window.",
    defaultDiscipline: "9-Ball",
    defaultRace: "R9",
    minTotal: 25,
    lpPct: 50,
    commitMins: 15,
    matchMins: 120,
    voidGraceMinsDevnet: 60,
    voidGraceMinsMainnet: 360,
  },
  {
    id: "pro-final",
    name: "Pro Watch-Party Final",
    tagline: "Flagship multi-session final (e.g., Snooker Race to 10) with 60% AMM liquidity.",
    defaultDiscipline: "Snooker",
    defaultRace: "R10",
    minTotal: 50,
    lpPct: 60,
    commitMins: 30,
    matchMins: 240,
    voidGraceMinsDevnet: 120,
    voidGraceMinsMainnet: 1440,
  },
] as const;

export const RACE_OPTIONS = [
  { value: "R5", label: "Race to 5" },
  { value: "R7", label: "Race to 7" },
  { value: "R9", label: "Race to 9" },
  { value: "R10", label: "Race to 10" },
  { value: "R11", label: "Race to 11" },
  { value: "R15", label: "Race to 15" },
  { value: "BO11", label: "Best of 11" },
  { value: "BO19", label: "Best of 19" },
] as const;

export function getRailPreset(id: RailPresetId): RailPreset {
  const found = RAIL_PRESETS.find((preset) => preset.id === id);
  return found ?? RAIL_PRESETS[0];
}

export function isRailPresetId(value: string): value is RailPresetId {
  return value === "quick-hall" || value === "stream-league" || value === "pro-final";
}

export interface RailCreationOverrides {
  minTotal?: number;
  lpPct?: number;
  commitMins?: number;
  matchMins?: number;
  voidGraceMins?: number;
  resolver?: string;
}

export interface ResolvedRailCreationParams {
  minTotal: number;
  lpBps: number;
  commitDurationSecs: number;
  marketDurationSecs: number;
  voidGraceSecs: number;
  resolver: string;
}

export function isValidSolanaPubkey(value: string): boolean {
  try {
    const parsed = new PublicKey(value);
    return parsed.toBase58() === value;
  } catch {
    return false;
  }
}

function pickFiniteNumber(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function resolveRailCreationParams(
  presetId: RailPresetId,
  network: NetworkId,
  creatorPubkey: string,
  overrides: RailCreationOverrides = {},
): ResolvedRailCreationParams {
  const preset = getRailPreset(presetId);

  const rawResolver = overrides.resolver?.trim() || creatorPubkey.trim();
  if (!isValidSolanaPubkey(rawResolver)) {
    throw new Error("Invalid Resolver public key. Enter a valid Solana base58 address.");
  }

  const minTotal = Math.max(2, Math.round(pickFiniteNumber(overrides.minTotal, preset.minTotal)));
  const lpBps = Math.min(
    9000,
    Math.max(1000, Math.round(pickFiniteNumber(overrides.lpPct, preset.lpPct) * 100)),
  );
  const commitDurationSecs = Math.max(
    60,
    Math.round(pickFiniteNumber(overrides.commitMins, preset.commitMins) * 60),
  );
  // Solana pm-AMM launchBetVault requires >= 300s remaining at launch time (after commitEndTs),
  // so enforce at least 600s (10 min) match duration to guarantee a 5-min launch buffer.
  const marketDurationSecs = Math.max(
    600,
    Math.round(pickFiniteNumber(overrides.matchMins, preset.matchMins) * 60),
  );

  const defaultVoidMins =
    network === "devnet" ? preset.voidGraceMinsDevnet : preset.voidGraceMinsMainnet;
  const voidGraceSecs = Math.min(
    30 * 86400,
    Math.max(300, Math.round(pickFiniteNumber(overrides.voidGraceMins, defaultVoidMins) * 60)),
  );

  return {
    minTotal,
    lpBps,
    commitDurationSecs,
    marketDurationSecs,
    voidGraceSecs,
    resolver: rawResolver,
  };
}

export const MAX_RAIL_TITLE_LEN = 160;

export function validateRailTitle(
  raw: string | null | undefined,
): { ok: true; title: string | null } | { ok: false; error: string } {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    return { ok: true, title: null };
  }
  if (trimmed.length > MAX_RAIL_TITLE_LEN) {
    return { ok: false, error: `Rail title must be ${MAX_RAIL_TITLE_LEN} characters or fewer.` };
  }
  return { ok: true, title: trimmed };
}

export const MAX_VENUE_LEN = 120;

export function validateVenue(
  raw: string | null | undefined,
): { ok: true; venue: string | null } | { ok: false; error: string } {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    return { ok: true, venue: null };
  }
  if (trimmed.length > MAX_VENUE_LEN) {
    return { ok: false, error: `Venue must be ${MAX_VENUE_LEN} characters or fewer.` };
  }
  return { ok: true, venue: trimmed };
}

const ALLOWED_STREAM_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be",
  "twitch.tv",
  "www.twitch.tv",
  "m.twitch.tv",
]);

export function validateStreamUrl(
  raw: string | null | undefined,
): { ok: true; url: string | null } | { ok: false; error: string } {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    return { ok: true, url: null };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Enter a valid HTTPS YouTube or Twitch URL." };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, error: "Stream URL must use HTTPS." };
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_STREAM_HOSTS.has(host)) {
    return {
      ok: false,
      error: "Only YouTube (youtube.com, youtu.be) and Twitch (twitch.tv) stream URLs are supported.",
    };
  }

  return { ok: true, url: parsed.toString() };
}
