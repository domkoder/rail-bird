import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/rpc/[network]/route";
import { resetRpcProxyTransportForTests } from "@/lib/rpc-proxy-transport";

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
    resetRpcProxyTransportForTests();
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

  it("coalesces identical concurrent read-only RPC requests and preserves each caller's JSON-RPC id", async () => {
    let resolveUpstream!: (res: Response) => void;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveUpstream = resolve;
        }),
    );

    const p1 = POST(
      makeRequest(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 101,
          method: "getBalance",
          params: ["4KCrYgkYoU9CCJgbn34RwsZr82Shw9NGQKBtJ2v8HeQg", { commitment: "confirmed" }],
        }),
      ),
      { params: Promise.resolve({ network: "devnet" }) },
    );
    const p2 = POST(
      makeRequest(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 202,
          method: "getBalance",
          params: ["4KCrYgkYoU9CCJgbn34RwsZr82Shw9NGQKBtJ2v8HeQg", { commitment: "confirmed" }],
        }),
      ),
      { params: Promise.resolve({ network: "devnet" }) },
    );

    // Let both requests reach the upstream fetch seam.
    await new Promise((r) => setTimeout(r, 10));
    resolveUpstream(
      new Response(JSON.stringify({ jsonrpc: "2.0", id: 101, result: { value: 42 } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(await r1.json()).toEqual({ jsonrpc: "2.0", id: 101, result: { value: 42 } });
    expect(await r2.json()).toEqual({ jsonrpc: "2.0", id: 202, result: { value: 42 } });
  });

  it("caps concurrent upstream calls to public Solana RPC so a 4-request burst does not 429", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      const body = JSON.parse(String(init?.body ?? "{}"));
      await new Promise((r) => setTimeout(r, 25));
      const exceeded = inFlight > 2;
      inFlight -= 1;
      if (exceeded) {
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            error: { code: 429, message: "Connection rate limits exceeded" },
            id: body.id,
          }),
          { status: 429, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: "ok" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const responses = await Promise.all(
      [1, 2, 3, 4].map((id) =>
        POST(
          makeRequest(
            JSON.stringify({
              jsonrpc: "2.0",
              id,
              method: "getBalance",
              params: [`Wallet${id}11111111111111111111111111111111111`],
            }),
          ),
          { params: Promise.resolve({ network: "devnet" }) },
        ),
      ),
    );

    expect(maxInFlight).toBeLessThanOrEqual(2);
    expect(responses.map((r) => r.status)).toEqual([200, 200, 200, 200]);
  });

  it("retries upstream 429 responses with backoff before returning to the client", async () => {
    let calls = 0;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            error: { code: 429, message: "Connection rate limits exceeded" },
            id: 7,
          }),
          {
            status: 429,
            headers: { "content-type": "application/json", "retry-after": "0" },
          },
        );
      }
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 7, result: { value: 99 } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const res = await POST(
      makeRequest(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 7,
          method: "getBalance",
          params: ["RetryWallet1111111111111111111111111111111"],
        }),
      ),
      { params: Promise.resolve({ network: "devnet" }) },
    );

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ jsonrpc: "2.0", id: 7, result: { value: 99 } });
  });

  it("does not coalesce or cache sendTransaction calls", async () => {
    let calls = 0;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      calls += 1;
      const body = JSON.parse(String(init?.body ?? "{}"));
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: `sig-${calls}` }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const payload = JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "sendTransaction",
      params: ["base64tx"],
    });
    const r1 = await POST(makeRequest(payload), { params: Promise.resolve({ network: "devnet" }) });
    const r2 = await POST(makeRequest(payload), { params: Promise.resolve({ network: "devnet" }) });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect((await r1.json()).result).toBe("sig-1");
    expect((await r2.json()).result).toBe("sig-2");
  });
});
