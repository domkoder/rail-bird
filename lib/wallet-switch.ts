import type { WalletName } from "@solana/wallet-adapter-base";

export interface WalletSwitchInput {
  targetName: WalletName;
  currentWalletName: WalletName | null;
  connected: boolean;
  select: (name: WalletName | null) => void;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
}

export type WalletSwitchResult =
  | { outcome: "already-connected" }
  | { outcome: "connected" }
  | { outcome: "disconnected" }
  | { outcome: "selecting" }
  | { outcome: "error"; message: string };

/**
 * Coordinates switching or connecting a Solana Wallet Standard adapter when
 * `WalletProvider` has `autoConnect={true}` in Live Mode:
 * - Already connected to `targetName` -> no-op.
 * - Connected to a different wallet -> `await disconnect()` ONLY and return
 *   `"disconnected"` so the caller waits for React to re-render with a fresh
 *   `select` closure (`adapter === null`) before calling `select(targetName)`.
 *   This prevents `WalletProvider.changeWallet` from firing a second unawaited
 *   `oldAdapter.disconnect()` that can race and clear `walletName`.
 * - Disconnected with `targetName` already selected -> call `connect()` directly,
 *   because `WalletProvider.select(sameName)` is a no-op.
 * - Disconnected with another (or no) wallet selected -> call `select(targetName)`.
 */
export async function executeWalletSwitch({
  targetName,
  currentWalletName,
  connected,
  select,
  connect,
  disconnect,
}: WalletSwitchInput): Promise<WalletSwitchResult> {
  if (connected && currentWalletName === targetName) {
    return { outcome: "already-connected" };
  }

  try {
    if (connected) {
      await disconnect();
      return { outcome: "disconnected" };
    }

    if (currentWalletName === targetName) {
      await connect();
      return { outcome: "connected" };
    }

    select(targetName);
    return { outcome: "selecting" };
  } catch (err) {
    return {
      outcome: "error",
      message: err instanceof Error ? err.message : "Failed to connect wallet.",
    };
  }
}
