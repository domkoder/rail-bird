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
  | { outcome: "selecting"; targetName: WalletName }
  | { outcome: "error"; message: string };

/**
 * Coordinates switching or connecting a Solana Wallet Standard adapter when
 * `WalletProvider` has `autoConnect={true}` in Live Mode:
 * - Already connected to `targetName` -> no-op.
 * - Already selected (`currentWalletName === targetName`) but disconnected -> call `connect()` directly,
 *   because `WalletProvider.select(sameName)` is a no-op.
 * - Connected to a different wallet -> `await disconnect()` first so the old adapter's `disconnect`
 *   event finishes before `select(targetName)` triggers `WalletProvider`'s built-in connect flow.
 * - Disconnected with a different wallet selected -> `select(targetName)` directly.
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
    }

    if (currentWalletName === targetName) {
      await connect();
      return { outcome: "connected" };
    }

    select(targetName);
    return { outcome: "selecting", targetName };
  } catch (err) {
    return {
      outcome: "error",
      message: err instanceof Error ? err.message : "Failed to connect wallet.",
    };
  }
}
