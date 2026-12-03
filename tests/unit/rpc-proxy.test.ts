import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/rpc/[network]/route";

function makeRequest(body: string, contentType = "application/json"): Request {
  return new Request("http://127.0.0.1:3000/api/rpc/devnet", {
    method: "POST",
    headers: { "content-type": contentType },
    body,
  });
}

describe("POST /api/rpc/[network]", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    delete process.env.SOLANA_DEVNET_RPC_URL;
    delete process.env.SOLANA_MAINNET_RPC_URL;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("rejects invalid networks with 400", async () => {
    const res = await POST(
      makeRequest(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSlot", params: [] })),
      { params: Promise.resolve({ network: "testnet" }) },
    );

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toMatch(/invalid network/i);
  });

  it("rejects disallowed RPC methods with 403", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const res = await POST(
      makeRequest(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "validatorExit", params: [] })),
      { params: Promise.resolve({ network: "devnet" }) },
    );

    expect(res.status).toBe(403);
    expect(fetchSpy).not.toHaveBeenCalled();
    const json = await res.json();
    expect(json.error?.message).toMatch(/not allowed/i);
  });

  it("rejects batch requests containing any disallowed method", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const res = await POST(
      makeRequest(
        JSON.stringify([
          { jsonrpc: "2.0", id: 1, method: "getSlot", params: [] },
          { jsonrpc: "2.0", id: 2, method: "setLogFilter", params: ["debug"] },
        ]),
      ),
      { params: Promise.resolve({ network: "devnet" }) },
    );

    expect(res.status).toBe(403);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("proxies allowed methods to the configured server-side RPC URL", async () => {
    process.env.SOLANA_DEVNET_RPC_URL = "https://devnet.helius-rpc.com/?api-key=secret-key-123";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: 123456 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const payload = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSlot", params: [] });
    const res = await POST(makeRequest(payload), {
      params: Promise.resolve({ network: "devnet" }),
    });

    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://devnet.helius-rpc.com/?api-key=secret-key-123",
      expect.objectContaining({
        method: "POST",
        body: payload,
      }),
    );
    expect(await res.json()).toEqual({ jsonrpc: "2.0", id: 1, result: 123456 });
  });

  it("falls back to public Solana RPC when server RPC env var is unconfigured", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ jsonrpc: "2.0", id: 2, result: { value: 500 } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const payload = JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      method: "getBalance",
      params: ["GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y"],
    });
    const res = await POST(makeRequest(payload), {
      params: Promise.resolve({ network: "mainnet" }),
    });

    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://api.mainnet-beta.solana.com",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("never exposes upstream RPC URL or API keys when upstream fetch fails", async () => {
    process.env.SOLANA_DEVNET_RPC_URL = "https://devnet.helius-rpc.com/?api-key=super-secret-xyz";
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(
      new Error("connect ECONNREFUSED https://devnet.helius-rpc.com/?api-key=super-secret-xyz"),
    );

    const res = await POST(
      makeRequest(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSlot", params: [] })),
      { params: Promise.resolve({ network: "devnet" }) },
    );

    expect(res.status).toBe(502);
    const bodyText = await res.text();
    expect(bodyText).not.toContain("super-secret-xyz");
    expect(bodyText).not.toContain("helius-rpc.com");
  });

  it("rejects oversized payloads with 413", async () => {
    const huge = JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getSlot",
      params: ["x".repeat(300_000)],
    });
    const res = await POST(makeRequest(huge), {
      params: Promise.resolve({ network: "devnet" }),
    });

    expect(res.status).toBe(413);
  });
});
