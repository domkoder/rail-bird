import type { NetworkId } from "./network-constants";

export interface MetadataSigningFields {
  pda: string;
  network: NetworkId;
  timestamp: number;
  title?: string | null;
  streamUrl: string | null;
  venue: string | null;
  scoreA: number | null;
  scoreB: number | null;
  raceTarget: number | null;
  frameNote: string | null;
}

/**
 * Deterministic canonical message signed by a Rail's Resolver (or creator authority)
 * before posting updates to POST /api/rails/[pda]/metadata.
 */
export function buildRailMetadataSignMessage(fields: MetadataSigningFields): string {
  return [
    "RailBird Metadata Update v1",
    `pda:${fields.pda}`,
    `network:${fields.network}`,
    `timestamp:${fields.timestamp}`,
    `title:${fields.title ?? ""}`,
    `streamUrl:${fields.streamUrl ?? ""}`,
    `venue:${fields.venue ?? ""}`,
    `scoreA:${fields.scoreA ?? ""}`,
    `scoreB:${fields.scoreB ?? ""}`,
    `raceTarget:${fields.raceTarget ?? ""}`,
    `frameNote:${fields.frameNote ?? ""}`,
  ].join("\n");
}
