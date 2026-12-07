import { describe, expect, it } from "vitest";
import {
  SESSION_NETWORK_STORAGE_KEY,
  readSessionNetwork,
  writeSessionNetwork,
} from "@/lib/network-session";

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

describe("network-session", () => {
  it("defaults to Practice Mode (devnet) when storage is empty, missing, or invalid", () => {
    expect(readSessionNetwork(null)).toBe("devnet");
    expect(readSessionNetwork(createMemoryStorage())).toBe("devnet");
    expect(
      readSessionNetwork(createMemoryStorage({ [SESSION_NETWORK_STORAGE_KEY]: "testnet" })),
    ).toBe("devnet");
  });

  it("persists and restores Live Mode (mainnet) and Practice Mode (devnet)", () => {
    const storage = createMemoryStorage();

    writeSessionNetwork("mainnet", storage);
    expect(readSessionNetwork(storage)).toBe("mainnet");

    writeSessionNetwork("devnet", storage);
    expect(readSessionNetwork(storage)).toBe("devnet");
  });

  it("handles storage access errors without throwing", () => {
    const brokenStorage = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };

    expect(readSessionNetwork(brokenStorage)).toBe("devnet");
    expect(() => writeSessionNetwork("mainnet", brokenStorage)).not.toThrow();
  });
});
