import { DEVNET_FAUCET_URL } from "@/lib/network-constants";
import { isValidSolanaPubkey } from "@/lib/rail-presets";

export async function POST(request: Request): Promise<Response> {
  let body: { wallet?: unknown; address?: unknown };
  try {
    body = (await request.json()) as { wallet?: unknown; address?: unknown };
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const rawWallet =
    typeof body.wallet === "string"
      ? body.wallet.trim()
      : typeof body.address === "string"
        ? body.address.trim()
        : "";

  if (!isValidSolanaPubkey(rawWallet)) {
    return Response.json(
      { error: "Invalid wallet address. Expected a base58 Solana public key." },
      { status: 400 },
    );
  }

  const upstreamUrl =
    process.env.DEVNET_FAUCET_URL?.trim() ||
    process.env.NEXT_PUBLIC_DEVNET_FAUCET_URL?.trim() ||
    DEVNET_FAUCET_URL;

  try {
    const upstreamRes = await fetch(upstreamUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ wallet: rawWallet }),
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
      { error: "Upstream Devnet faucet is currently unavailable." },
      { status: 502 },
    );
  }
}
