import { isNetworkId, type NetworkId } from "@/lib/network-constants";
import { readBoardEnrichment } from "@/lib/supabase-server";

export async function GET(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const rawNetwork = searchParams.get("network") ?? "devnet";

  if (!isNetworkId(rawNetwork)) {
    return Response.json(
      { error: "Invalid network. Expected 'devnet' or 'mainnet'." },
      { status: 400 },
    );
  }

  const network: NetworkId = rawNetwork;
  const payload = await readBoardEnrichment(network);

  return Response.json(payload, {
    status: 200,
    headers: {
      "cache-control": "no-store",
    },
  });
}
