import { describe, expect, it, vi } from "vitest";
import type { WalletName } from "@solana/wallet-adapter-base";
import { executeWalletSwitch } from "@/lib/wallet-switch";

const PHANTOM = "Phantom" as WalletName;
const SOLFLARE = "Solflare" as WalletName;

describe("executeWalletSwitch", () => {
  it("returns already-connected without disconnecting when clicking the active connected wallet", async () => {
    const select = vi.fn();
    const connect = vi.fn();
    const disconnect = vi.fn();

    const result = await executeWalletSwitch({
      targetName: PHANTOM,
      currentWalletName: PHANTOM,
      connected: true,
      select,
      connect,
      disconnect,
    });

    expect(result).toEqual({ outcome: "already-connected" });
    expect(disconnect).not.toHaveBeenCalled();
    expect(select).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
  });

  it("calls connect() directly when the target wallet is already selected but disconnected", async () => {
    const select = vi.fn();
    const connect = vi.fn().mockResolvedValue(undefined);
    const disconnect = vi.fn();

    const result = await executeWalletSwitch({
      targetName: PHANTOM,
      currentWalletName: PHANTOM,
      connected: false,
      select,
      connect,
      disconnect,
    });

    expect(result).toEqual({ outcome: "connected" });
    expect(connect).toHaveBeenCalledTimes(1);
    expect(select).not.toHaveBeenCalled();
    expect(disconnect).not.toHaveBeenCalled();
  });

  it("awaits disconnect() before calling select(target) when switching from another connected wallet", async () => {
    const order: string[] = [];
    const disconnect = vi.fn(async () => {
      order.push("disconnect:start");
      await Promise.resolve();
      order.push("disconnect:end");
    });
    const select = vi.fn((name: WalletName | null) => {
      order.push(`select:${String(name)}`);
    });
    const connect = vi.fn();

    const result = await executeWalletSwitch({
      targetName: SOLFLARE,
      currentWalletName: PHANTOM,
      connected: true,
      select,
      connect,
      disconnect,
    });

    expect(result).toEqual({ outcome: "selecting", targetName: SOLFLARE });
    expect(order).toEqual(["disconnect:start", "disconnect:end", "select:Solflare"]);
    expect(connect).not.toHaveBeenCalled();
  });

  it("calls select(target) directly when disconnected and picking a different wallet", async () => {
    const select = vi.fn();
    const connect = vi.fn();
    const disconnect = vi.fn();

    const result = await executeWalletSwitch({
      targetName: SOLFLARE,
      currentWalletName: null,
      connected: false,
      select,
      connect,
      disconnect,
    });

    expect(result).toEqual({ outcome: "selecting", targetName: SOLFLARE });
    expect(select).toHaveBeenCalledWith(SOLFLARE);
    expect(disconnect).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
  });

  it("returns an error outcome when disconnect or connect throws", async () => {
    const result = await executeWalletSwitch({
      targetName: PHANTOM,
      currentWalletName: PHANTOM,
      connected: false,
      select: vi.fn(),
      connect: vi.fn().mockRejectedValue(new Error("User rejected the request.")),
      disconnect: vi.fn(),
    });

    expect(result).toEqual({
      outcome: "error",
      message: "User rejected the request.",
    });
  });
});
