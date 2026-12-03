import { isNetworkId, PUBLIC_RPC_URLS, type NetworkId } from "@/lib/network-constants";

const MAX_BODY_BYTES = 256 * 1024; // 256 KiB

const ALLOWED_METHODS = new Set<string>([
  "getAccountInfo",
  "getBalance",
  "getBlockHeight",
  "getEpochInfo",
  "getFeeForMessage",
  "getHealth",
  "getLatestBlockhash",
  "getMinimumBalanceForRentExemption",
  "getMultipleAccounts",
  "getParsedAccountInfo",
  "getParsedTokenAccountsByOwner",
  "getProgramAccounts",
  "getRecentPrioritizationFees",
  "getSignatureStatuses",
  "getSignaturesForAddress",
  "getSlot",
  "getTokenAccountBalance",
  "getTokenAccountsByOwner",
  "getTransaction",
  "getVersion",
  "isBlockhashValid",
  "sendTransaction",
  "simulateTransaction",
]);

function resolveUpstreamRpcUrl(network: NetworkId): string {
  const configured =
    network === "devnet"
      ? process.env.SOLANA_DEVNET_RPC_URL?.trim()
      : process.env.SOLANA_MAINNET_RPC_URL?.trim();
  return configured || PUBLIC_RPC_URLS[network];
}

function validateRpcPayload(parsed: unknown): { ok: true } | { ok: false; status: number; message: string } {
  const items = Array.isArray(parsed) ? parsed : [parsed];
  if (items.length === 0 || items.length > 50) {
    return { ok: false, status: 400, message: "Invalid JSON-RPC payload." };
  }

  for (const item of items) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, status: 400, message: "Invalid JSON-RPC request object." };
    }
    const method = (item as { method?: unknown }).method;
    if (typeof method !== "string" || !method) {
      return { ok: false, status: 400, message: "Missing JSON-RPC method." };
    }
    if (!ALLOWED_METHODS.has(method)) {
      return { ok: false, status: 403, message: `RPC method '${method}' is not allowed.` };
    }
  }

  return { ok: true };
}

export async function POST(
  request: Request,
  context: { params: Promise<{ network: string }> },
): Promise<Response> {
  const { network } = await context.params;
  if (!isNetworkId(network)) {
    return Response.json(
      { error: "Invalid network. Expected 'devnet' or 'mainnet'." },
      { status: 400 },
    );
  }

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32600, message: "Payload too large." } },
      { status: 413 },
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32700, message: "Invalid JSON body." } },
      { status: 400 },
    );
  }

  const validation = validateRpcPayload(parsed);
  if (!validation.ok) {
    return Response.json(
      {
        jsonrpc: "2.0",
        error: {
          code: validation.status === 403 ? -32601 : -32600,
          message: validation.message,
        },
      },
      { status: validation.status },
    );
  }

  const upstreamUrl = resolveUpstreamRpcUrl(network);
  try {
    const upstreamRes = await fetch(upstreamUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: rawBody,
      cache: "no-store",
    });

    const responseText = await upstreamRes.text();
    return new Response(responseText, {
      status: upstreamRes.status,
      headers: {
        "content-type": upstreamRes.headers.get("content-type") ?? "application/json",
        "cache-control": "no-store",
      },
    });
  } catch {
    return Response.json(
      {
        jsonrpc: "2.0",
        error: {
          code: -32000,
          message: "Upstream Solana RPC unavailable.",
        },
      },
      { status: 502 },
    );
  }
}
