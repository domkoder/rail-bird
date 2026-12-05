"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
  const [pendingWalletName, setPendingWalletName] = useState<WalletName | null>(null);
  const pendingConnectRef = useRef<WalletName | null>(null);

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

  // Complete connect() once select(name) updates the active wallet adapter.
  useEffect(() => {
    const targetName = pendingConnectRef.current;
    if (!targetName) return;
    if (wallet?.adapter.name !== targetName) return;
    if (connected || connecting) return;

    pendingConnectRef.current = null;
    void (async () => {
      try {
        await connect();
        setPendingWalletName(null);
        setLocalError(null);
        onOpenChange(false);
      } catch (err) {
        setPendingWalletName(null);
        setLocalError(err instanceof Error ? err.message : "Failed to connect wallet.");
      }
    })();
  }, [wallet, connected, connecting, connect, onOpenChange]);

  async function handleSelectWallet(targetName: WalletName) {
    setLocalError(null);
    clearWalletError();

    if (connected && wallet?.adapter.name === targetName) {
      onOpenChange(false);
      return;
    }

    setPendingWalletName(targetName);

    try {
      if (connected) {
        await disconnect();
      }

      if (wallet?.adapter.name === targetName) {
        await connect();
        setPendingWalletName(null);
        onOpenChange(false);
        return;
      }

      pendingConnectRef.current = targetName;
      select(targetName);
    } catch (err) {
      pendingConnectRef.current = null;
      setPendingWalletName(null);
      setLocalError(err instanceof Error ? err.message : "Failed to connect wallet.");
    }
  }

  async function handleDisconnect() {
    setLocalError(null);
    clearWalletError();
    pendingConnectRef.current = null;
    setPendingWalletName(null);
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
          pendingConnectRef.current = null;
          setPendingWalletName(null);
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
          subtitle="Powered by Solana Wallet Standard. Real USDC on Solana Mainnet."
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
                label={signMessage ? "signMessage Ready" : "No signMessage"}
                size="sm"
                color={signMessage ? "purple" : "orange"}
              />
            </HStack>

            <VStack gap={1}>
              <Text type="supporting" color="secondary">
                Mainnet Public Address
              </Text>
              <Text weight="medium">{connectedAddress}</Text>
              <Text type="supporting" color="secondary">
                {isLoadingBalances
                  ? "Loading Mainnet balances…"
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
                  (connecting || pendingWalletName === name) &&
                  (wallet?.adapter.name === name || pendingWalletName === name);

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
                    isDisabled={isConnectingThis || disconnecting}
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
