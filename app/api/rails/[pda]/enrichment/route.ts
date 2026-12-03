import { PublicKey } from "@solana/web3.js";
import { isNetworkId, type NetworkId } from "@/lib/network-constants";
import { readSingleRailEnrichment } from "@/lib/supabase-server";

function isValidSolanaPubkey(value: string): boolean {
  try {
    const parsed = new PublicKey(value);
    return parsed.toBase58() === value;
  } catch {
    return false;
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ pda: string }> },
): Promise<Response> {
  const { pda } = await context.params;
  if (!isValidSolanaPubkey(pda)) {
    return Response.json(
      { error: "Invalid Rail PDA. Expected a base58 Solana public key." },
      { status: 400 },
    );
  }

  const { searchParams } = new URL(request.url);
  const rawNetwork = searchParams.get("network") ?? "devnet";

  if (!isNetworkId(rawNetwork)) {
    return Response.json(
      { error: "Invalid network. Expected 'devnet' or 'mainnet'." },
      { status: 400 },
    );
  }

  const network: NetworkId = rawNetwork;
  const payload = await readSingleRailEnrichment(network, pda);

  return Response.json(payload, {
    status: 200,
    headers: {
      "cache-control": "no-store",
    },
  });
}
