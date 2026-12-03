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

  const rawMinTotal =
    typeof overrides.minTotal === "number" && Number.isFinite(overrides.minTotal)
      ? overrides.minTotal
      : preset.minTotal;
  const minTotal = Math.max(2, Math.round(rawMinTotal));

  const rawLpPct =
    typeof overrides.lpPct === "number" && Number.isFinite(overrides.lpPct)
      ? overrides.lpPct
      : preset.lpPct;
  const lpBps = Math.min(9000, Math.max(1000, Math.round(rawLpPct * 100)));

  const rawCommitMins =
    typeof overrides.commitMins === "number" && Number.isFinite(overrides.commitMins)
      ? overrides.commitMins
      : preset.commitMins;
  const commitDurationSecs = Math.max(60, Math.round(rawCommitMins * 60));

  const rawMatchMins =
    typeof overrides.matchMins === "number" && Number.isFinite(overrides.matchMins)
      ? overrides.matchMins
      : preset.matchMins;
  const marketDurationSecs = Math.max(300, Math.round(rawMatchMins * 60));

  const defaultVoidMins =
    network === "devnet" ? preset.voidGraceMinsDevnet : preset.voidGraceMinsMainnet;
  const rawVoidMins =
    typeof overrides.voidGraceMins === "number" && Number.isFinite(overrides.voidGraceMins)
      ? overrides.voidGraceMins
      : defaultVoidMins;
  const voidGraceSecs = Math.min(30 * 86400, Math.max(300, Math.round(rawVoidMins * 60)));

  return {
    minTotal,
    lpBps,
    commitDurationSecs,
    marketDurationSecs,
    voidGraceSecs,
    resolver: rawResolver,
  };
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
