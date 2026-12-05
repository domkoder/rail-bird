import { Connection } from "@solana/web3.js";
import { PmAmmClient } from "@pm-amm/sdk";
import { aggregateAnalytics } from "./analytics";
import {
  createEmptyBoardEnrichment,
  type BoardEnrichmentPayload,
} from "./enrichment";
import {
  PUBLIC_RPC_URLS,
  isNetworkId,
  type NetworkId,
} from "./network-constants";
import { fetchBoardRails, type BoardRail } from "./rails-board";
import { getNetworkConfig } from "./solana-config";
import { readAnalyticsEnrichment } from "./supabase-server";

export interface AnalyticsServerDeps {
  fetchRails: (network: NetworkId) => Promise<BoardRail[]>;
  readEnrichment: (network: NetworkId) => Promise<BoardEnrichmentPayload>;
}

function resolveServerRpcUrl(network: NetworkId): string {
  const configured =
    network === "devnet"
      ? process.env.SOLANA_DEVNET_RPC_URL?.trim()
      : process.env.SOLANA_MAINNET_RPC_URL?.trim();
  return configured || PUBLIC_RPC_URLS[network];
}

async function defaultFetchRails(network: NetworkId): Promise<BoardRail[]> {
  const cfg = getNetworkConfig(network);
  const connection = new Connection(resolveServerRpcUrl(network), "confirmed");
  const client = PmAmmClient.readOnly(connection, cfg.programId, cfg.usdcMint, {
    commitment: "confirmed",
  });
  return fetchBoardRails(client);
}

const DEFAULT_DEPS: AnalyticsServerDeps = {
  fetchRails: defaultFetchRails,
  readEnrichment: readAnalyticsEnrichment,
};

export async function handleGetAnalytics(
  request: Request,
  deps: Partial<AnalyticsServerDeps> = {},
): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const rawNetwork = searchParams.get("network") ?? "devnet";

  if (!isNetworkId(rawNetwork)) {
    return Response.json(
      { error: "Invalid network. Expected 'devnet' or 'mainnet'." },
      { status: 400 },
    );
  }

  const network: NetworkId = rawNetwork;
  const fetchRails = deps.fetchRails ?? DEFAULT_DEPS.fetchRails;
  const readEnrichment = deps.readEnrichment ?? DEFAULT_DEPS.readEnrichment;

  const [railsOutcome, enrichmentOutcome] = await Promise.allSettled([
    fetchRails(network),
    readEnrichment(network),
  ]);

  if (railsOutcome.status === "rejected") {
    return Response.json(
      { error: "Unable to fetch on-chain Rail metrics from Solana." },
      { status: 502 },
    );
  }

  const enrichment =
    enrichmentOutcome.status === "fulfilled"
      ? enrichmentOutcome.value
      : createEmptyBoardEnrichment(network, true);

  const payload = aggregateAnalytics(network, railsOutcome.value, enrichment);

  return Response.json(payload, {
    status: 200,
    headers: {
      "cache-control": "no-store",
    },
  });
}
