import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Keypair } from "@solana/web3.js";
import { POST } from "@/app/api/faucet/route";

function makeRequest(body: unknown): Request {
  return new Request("http://127.0.0.1:3000/api/faucet", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/faucet", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    delete process.env.DEVNET_FAUCET_URL;
    delete process.env.NEXT_PUBLIC_DEVNET_FAUCET_URL;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("rejects invalid wallet addresses with 400", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const res = await POST(makeRequest({ wallet: "not-a-pubkey" }));

    expect(res.status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("proxies valid wallet requests to Predict Devnet faucet", async () => {
    const wallet = Keypair.generate().publicKey.toBase58();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true, amount: 100, sol: 0.02, signature: "sig-1" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const res = await POST(makeRequest({ wallet }));

    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://pm-amm-devnet.vercel.app/api/faucet",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ wallet }),
      }),
    );
    expect(await res.json()).toEqual({ ok: true, amount: 100, sol: 0.02, signature: "sig-1" });
  });

  it("returns 502 cleanly when upstream faucet is unreachable", async () => {
    const wallet = Keypair.generate().publicKey.toBase58();
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error("ECONNREFUSED"));

    const res = await POST(makeRequest({ wallet }));

    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.error).toMatch(/unavailable/i);
  });
});
