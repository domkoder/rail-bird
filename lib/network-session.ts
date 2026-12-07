import { isNetworkId, type NetworkId } from "@/lib/network-constants";

export const SESSION_NETWORK_STORAGE_KEY = "railbird.session.network";

type StorageReader = Pick<Storage, "getItem">;
type StorageWriter = Pick<Storage, "setItem">;

function getBrowserSessionStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Reads the tab-scoped mode ("devnet" = Practice Mode, "mainnet" = Live Mode).
 * Always defaults to Practice Mode ("devnet") for fresh tabs, SSR, or invalid values.
 */
export function readSessionNetwork(storage?: StorageReader | null): NetworkId {
  const target = storage === undefined ? getBrowserSessionStorage() : storage;
  if (!target) return "devnet";
  try {
    const raw = target.getItem(SESSION_NETWORK_STORAGE_KEY);
    return raw !== null && isNetworkId(raw) ? raw : "devnet";
  } catch {
    return "devnet";
  }
}

/**
 * Persists the active mode for the current browser tab so refreshes stay in Live Mode
 * while new tabs still default to Practice Mode.
 */
export function writeSessionNetwork(
  network: NetworkId,
  storage?: StorageWriter | null,
): void {
  const target = storage === undefined ? getBrowserSessionStorage() : storage;
  if (!target) return;
  try {
    target.setItem(SESSION_NETWORK_STORAGE_KEY, network);
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}
