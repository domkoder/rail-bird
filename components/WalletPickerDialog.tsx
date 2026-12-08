"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletReadyState, type WalletName } from "@solana/wallet-adapter-base";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { Button } from "@astryxdesign/core/Button";
import { Banner } from "@astryxdesign/core/Banner";
import { Divider } from "@astryxdesign/core/Divider";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { List, ListItem } from "@astryxdesign/core/List";
import { Spinner } from "@astryxdesign/core/Spinner";
import { useRailBird } from "./RailBirdProvider";
import { LIVE_MODE_MAX_STAKE_USDC } from "@/lib/rail-lifecycle";
import { executeWalletSwitch } from "@/lib/wallet-switch";

const WALLET_SWITCH_TIMEOUT_MS = 15_000;

function formatSol(value: number): string {
  return value.toFixed(3);
}

function formatUsdc(value: number): string {
  return value.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function WalletPickerDialog({
  isOpen,
  onOpenChange,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const {
    networkConfig,
    setNetwork,
    balances,
    isLoadingBalances,
    walletError,
    clearWalletError,
  } = useRailBird();

  const {
    wallets,
    wallet,
    publicKey,
    connected,
    connecting,
    disconnecting,
    signMessage,
    select,
    connect,
    disconnect,
  } = useWallet();

  const [localError, setLocalError] = useState<string | null>(null);
  const [switchingTarget, setSwitchingTarget] = useState<WalletName | null>(null);
  const [awaitingDisconnect, setAwaitingDisconnect] = useState(false);
  const sawConnectingRef = useRef(false);

  const resetSwitchingState = useCallback(() => {
    sawConnectingRef.current = false;
    setAwaitingDisconnect(false);
    setSwitchingTarget(null);
  }, []);

  const availableWallets = useMemo(() => {
    const filtered = wallets.filter(
      (w) =>
        w.readyState === WalletReadyState.Installed ||
        w.readyState === WalletReadyState.Loadable,
    );
    return filtered.sort((a, b) => {
      if (a.readyState === b.readyState) {
        return a.adapter.name.localeCompare(b.adapter.name);
      }
      return a.readyState === WalletReadyState.Installed ? -1 : 1;
    });
  }, [wallets]);

  // Complete phase 2 of a switch once disconnect settles and `select` has a fresh adapter-free closure.
  useEffect(() => {
    if (!awaitingDisconnect || !switchingTarget) return;
    if (connected || disconnecting || wallet !== null) return;

    queueMicrotask(() => {
      setAwaitingDisconnect(false);
      select(switchingTarget);
    });
  }, [awaitingDisconnect, switchingTarget, connected, disconnecting, wallet, select]);

  // Observe WalletProvider's built-in connect lifecycle after select(targetName).
  useEffect(() => {
    if (!switchingTarget) {
      sawConnectingRef.current = false;
      return;
    }

    if (awaitingDisconnect) {
      return;
    }

    if (connecting) {
      sawConnectingRef.current = true;
      return;
    }

    if (connected && wallet?.adapter.name === switchingTarget) {
      queueMicrotask(() => {
        resetSwitchingState();
        setLocalError(null);
        onOpenChange(false);
      });
      return;
    }

    if (walletError || sawConnectingRef.current) {
      queueMicrotask(() => {
        resetSwitchingState();
      });
    }
  }, [
    awaitingDisconnect,
    switchingTarget,
    connecting,
    connected,
    wallet,
    walletError,
    onOpenChange,
    resetSwitchingState,
  ]);

  // Safety timeout so an unresponsive wallet extension popup can never leave the spinner stuck.
  useEffect(() => {
    if (!switchingTarget) return;
    const timer = window.setTimeout(() => {
      resetSwitchingState();
      setLocalError(
        `Timed out waiting for ${switchingTarget}. Check your wallet extension popup and try again.`,
      );
    }, WALLET_SWITCH_TIMEOUT_MS);

    return () => window.clearTimeout(timer);
  }, [switchingTarget, resetSwitchingState]);

  async function handleSelectWallet(targetName: WalletName) {
    setLocalError(null);
    clearWalletError();
    sawConnectingRef.current = false;
    setAwaitingDisconnect(false);
    setSwitchingTarget(targetName);

    const result = await executeWalletSwitch({
      targetName,
      currentWalletName: wallet?.adapter.name ?? null,
      connected,
      select,
      connect,
      disconnect,
    });

    if (result.outcome === "disconnected") {
      setAwaitingDisconnect(true);
    } else if (result.outcome === "already-connected" || result.outcome === "connected") {
      resetSwitchingState();
      onOpenChange(false);
    } else if (result.outcome === "error") {
      resetSwitchingState();
      setLocalError(result.message);
    }
  }

  async function handleDisconnect() {
    setLocalError(null);
    clearWalletError();
    resetSwitchingState();
    try {
      await disconnect();
      select(null);
      onOpenChange(false);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Failed to disconnect wallet.");
    }
  }

  const displayError = localError ?? walletError;
  const connectedAddress = connected && publicKey ? publicKey.toBase58() : null;

  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          resetSwitchingState();
          setLocalError(null);
          clearWalletError();
        }
        onOpenChange(open);
      }}
      width="min(520px, calc(100vw - 32px))"
      padding={5}
    >
      {isOpen ? (
      <VStack gap={4}>
        <DialogHeader
          title={connectedAddress ? "Live Mode Wallet" : "Connect a Solana Wallet"}
          subtitle="Powered by Solana Wallet Standard for Live Mode USDC."
          onOpenChange={onOpenChange}
        />

        <Banner
          status="warning"
          title={`Live Mode · $${LIVE_MODE_MAX_STAKE_USDC} USDC per-action cap`}
          description="Experimental, unaudited software. Opening Stakes and Live Trade buys are capped before any wallet signature prompt."
        />

        {displayError ? (
          <Banner status="error" title="Wallet error" description={displayError} />
        ) : null}

        {connectedAddress ? (
          <VStack gap={3}>
            <HStack justify="between" align="center" wrap="wrap" gap={2}>
              <HStack gap={2} align="center">
                <Text weight="semibold">{wallet?.adapter.name ?? "Solana Wallet"}</Text>
                <Token label="Connected" size="sm" color="green" />
              </HStack>
              <Token
                label={
                  signMessage
                    ? "Resolver Scoring Ready"
                    : "Trading Only (No Message Signing)"
                }
                size="sm"
                color={signMessage ? "purple" : "orange"}
              />
            </HStack>

            <VStack gap={1}>
              <Text type="supporting" color="secondary">
                Live Mode Public Address
              </Text>
              <Text weight="medium">{connectedAddress}</Text>
              <Text type="supporting" color="secondary">
                {isLoadingBalances
                  ? "Loading Live Mode balances…"
                  : `Balance: ${formatSol(balances.sol)} SOL · ${formatUsdc(balances.usdc)} ${networkConfig.usdcSymbol}`}
              </Text>
            </VStack>

            <HStack gap={2} wrap="wrap">
              <Button
                label={disconnecting ? "Disconnecting…" : "Disconnect Wallet"}
                variant="destructive"
                size="sm"
                isDisabled={disconnecting}
                onClick={() => void handleDisconnect()}
              />
            </HStack>

            <Divider />
          </VStack>
        ) : null}

        {availableWallets.length === 0 ? (
          <EmptyState
            title="No Solana wallets detected"
            description="Install a Solana Wallet Standard browser extension (such as Phantom, Solflare, or Backpack) and refresh to use Live Mode."
            actions={
              <Button
                label="Switch to Practice Mode"
                variant="secondary"
                onClick={() => {
                  setNetwork("devnet");
                  onOpenChange(false);
                }}
              />
            }
          />
        ) : (
          <VStack gap={2}>
            <Text type="label" weight="semibold">
              {connectedAddress ? "Switch Wallet" : "Detected Solana Wallets"}
            </Text>
            <List hasDividers edge="flush">
              {availableWallets.map((item) => {
                const name = item.adapter.name;
                const isCurrent = connected && wallet?.adapter.name === name;
                const isConnectingThis =
                  switchingTarget === name || (connecting && wallet?.adapter.name === name);
                const isBusy = Boolean(switchingTarget) || connecting || disconnecting;

                return (
                  <ListItem
                    key={name}
                    label={name}
                    description={
                      isCurrent
                        ? "Currently connected in Live Mode"
                        : item.readyState === WalletReadyState.Installed
                          ? "Detected via Solana Wallet Standard"
                          : "Available"
                    }
                    isSelected={isCurrent}
                    isDisabled={isBusy}
                    endContent={
                      isConnectingThis ? (
                        <Spinner size="sm" />
                      ) : isCurrent ? (
                        <Token label="Active" size="sm" color="green" />
                      ) : (
                        <Token
                          label={connectedAddress ? "Switch" : "Connect"}
                          size="sm"
                          color="blue"
                        />
                      )
                    }
                    onClick={() => void handleSelectWallet(name)}
                  />
                );
              })}
            </List>
          </VStack>
        )}
      </VStack>
      ) : null}
    </Dialog>
  );
}
