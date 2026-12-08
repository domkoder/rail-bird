"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { TopNav, TopNavHeading, TopNavItem } from "@astryxdesign/core/TopNav";
import { HStack } from "@astryxdesign/core/HStack";
import { VStack } from "@astryxdesign/core/VStack";
import { Button } from "@astryxdesign/core/Button";
import { Token } from "@astryxdesign/core/Token";
import { Text } from "@astryxdesign/core/Text";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Banner } from "@astryxdesign/core/Banner";
import { Divider } from "@astryxdesign/core/Divider";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { useRailBird } from "./RailBirdProvider";
import { WalletPickerDialog } from "./WalletPickerDialog";
import { formatShortKey } from "@/lib/match-format";
import { isNetworkId } from "@/lib/network-constants";

function formatSol(value: number): string {
  return value.toFixed(3);
}

function formatUsdc(value: number): string {
  return value.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function AppShellNav() {
  const {
    network,
    networkConfig,
    isPracticeMode,
    setNetwork,
    publicKey,
    isWalletConnected,
    connectedWalletName,
    balances,
    isLoadingBalances,
    isFunding,
    faucetNotice,
    isWalletPickerOpen,
    openWalletPicker,
    closeWalletPicker,
    topUpPracticeWallet,
    resetPracticeBurner,
    exportPracticeKey,
    importPracticeKey,
  } = useRailBird();

  const pathname = usePathname();
  const [isBurnerDialogOpen, setIsBurnerDialogOpen] = useState(false);
  const [showExportedKey, setShowExportedKey] = useState(false);
  const [importValue, setImportValue] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [dialogStatus, setDialogStatus] = useState<string | null>(null);

  const exportedKey = showExportedKey ? (exportPracticeKey() ?? "") : "";
  const pubkeyStr = publicKey?.toBase58() ?? "";

  async function handleCopyKey() {
    const key = exportPracticeKey();
    if (!key) return;
    try {
      await navigator.clipboard.writeText(key);
      setDialogStatus("Copied burner secret key to clipboard.");
    } catch {
      setDialogStatus("Reveal the key below and copy it manually.");
      setShowExportedKey(true);
    }
  }

  async function handleImport() {
    setImportError(null);
    setDialogStatus(null);
    try {
      await importPracticeKey(importValue);
      setImportValue("");
      setShowExportedKey(false);
      setDialogStatus("Burner wallet imported successfully.");
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Failed to import burner key.");
    }
  }

  async function handleReset() {
    setImportError(null);
    setDialogStatus(null);
    setShowExportedKey(false);
    const result = await resetPracticeBurner();
    if (result.ok) {
      setDialogStatus("Created and funded a fresh Practice Mode burner wallet.");
    }
  }

  return (
    <>
      <TopNav
        label="RailBird navigation"
        heading={
          <TopNavHeading
            logo={
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="-20 -10 40 37.32"
                width={22}
                height={20}
                aria-hidden="true"
              >
                <path
                  fill="currentColor"
                  d="M-10.00 0.00a10.00 10.00 0 1 0 20.00 0a10.00 10.00 0 1 0 -20.00 0ZM-20.00 17.32a10.00 10.00 0 1 0 20.00 0a10.00 10.00 0 1 0 -20.00 0ZM0.00 17.32a10.00 10.00 0 1 0 20.00 0a10.00 10.00 0 1 0 -20.00 0Z"
                />
              </svg>
            }
            heading="RailBird"
            headingHref="/"
          />
        }
        startContent={
          <HStack gap={1} align="center">
            <TopNavItem label="Main Board" href="/" isSelected={pathname === "/"} />
            <TopNavItem
              label="Analytics"
              href="/analytics"
              isSelected={pathname === "/analytics"}
            />
            <TopNavItem label="Docs" href="/docs" isSelected={pathname === "/docs"} />
          </HStack>
        }
        endContent={
          <HStack gap={2} align="center" wrap="wrap" justify="end">
            <SegmentedControl
              label="Mode"
              size="sm"
              value={network}
              onChange={(val) => {
                if (isNetworkId(val)) setNetwork(val);
              }}
            >
              <SegmentedControlItem value="devnet" label="Practice" />
              <SegmentedControlItem value="mainnet" label="Live" />
            </SegmentedControl>

            {isPracticeMode ? (
              <HStack gap={2} align="center" wrap="wrap">
                <Token
                  label={
                    isLoadingBalances
                      ? "Loading…"
                      : `$${formatUsdc(balances.usdc)} ${networkConfig.usdcSymbol}`
                  }
                  size="lg"
                  color="green"
                  onClick={() => {
                    setDialogStatus(null);
                    setImportError(null);
                    setIsBurnerDialogOpen(true);
                  }}
                />
                <Button
                  label={pubkeyStr ? formatShortKey(pubkeyStr) : "Wallet"}
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setDialogStatus(null);
                    setImportError(null);
                    setIsBurnerDialogOpen(true);
                  }}
                />
              </HStack>
            ) : isWalletConnected && pubkeyStr ? (
              <HStack gap={2} align="center" wrap="wrap">
                <Token
                  label={
                    isLoadingBalances
                      ? "Loading…"
                      : `$${formatUsdc(balances.usdc)} ${networkConfig.usdcSymbol}`
                  }
                  size="lg"
                  color="orange"
                  onClick={openWalletPicker}
                />
                <Button
                  label={
                    connectedWalletName
                      ? `${connectedWalletName} · ${formatShortKey(pubkeyStr)}`
                      : formatShortKey(pubkeyStr)
                  }
                  variant="secondary"
                  size="sm"
                  onClick={openWalletPicker}
                />
              </HStack>
            ) : (
              <Button
                label="Connect Wallet"
                variant="primary"
                size="sm"
                onClick={openWalletPicker}
              />
            )}
          </HStack>
        }
      />

      <Dialog
        isOpen={isBurnerDialogOpen}
        onOpenChange={(open) => {
          setIsBurnerDialogOpen(open);
          if (!open) {
            setShowExportedKey(false);
            setImportError(null);
          }
        }}
        width="min(520px, calc(100vw - 32px))"
        padding={5}
      >
        <VStack gap={4}>
          <DialogHeader
            title="Practice Mode Burner Wallet"
            subtitle="Play-money Practice Mode keypair stored locally in your browser."
            onOpenChange={setIsBurnerDialogOpen}
          />

          <VStack gap={2}>
            <Text type="supporting" color="secondary">
              Public Address
            </Text>
            <Text weight="medium">{pubkeyStr || "Initializing…"}</Text>
            <Text type="supporting" color="secondary">
              Balance: {formatSol(balances.sol)} SOL · {formatUsdc(balances.usdc)}{" "}
              {networkConfig.usdcSymbol}
            </Text>
          </VStack>

          {faucetNotice ? (
            <Banner
              status={faucetNotice.ok ? "info" : "error"}
              title={faucetNotice.message}
            />
          ) : null}
          {dialogStatus ? <Banner status="success" title={dialogStatus} /> : null}

          <HStack gap={2} wrap="wrap">
            <Button
              label={isFunding ? "Topping Up…" : "Top Up Play Money"}
              variant="primary"
              isDisabled={isFunding || !publicKey}
              onClick={() => void topUpPracticeWallet()}
            />
            <Button
              label="Reset Burner"
              variant="destructive"
              isDisabled={isFunding}
              onClick={() => void handleReset()}
            />
          </HStack>

          <Divider />

          <VStack gap={2}>
            <Text weight="semibold">Export Burner Key</Text>
            <Text type="supporting" color="secondary">
              Back up your Practice Mode key to keep the same Resolver identity across browsers.
            </Text>
            <HStack gap={2} wrap="wrap">
              <Button
                label={showExportedKey ? "Hide Secret Key" : "Reveal Secret Key"}
                variant="secondary"
                size="sm"
                onClick={() => setShowExportedKey((prev) => !prev)}
              />
              <Button
                label="Copy Secret Key"
                variant="ghost"
                size="sm"
                onClick={() => void handleCopyKey()}
              />
            </HStack>
            {showExportedKey ? (
              <TextInput
                label="Base58 Secret Key"
                value={exportedKey}
                onChange={() => undefined}
                isReadOnly
              />
            ) : null}
          </VStack>

          <Divider />

          <VStack gap={2}>
            <Text weight="semibold">Import Burner Key</Text>
            <TextInput
              label="Secret key (base58 or 64-byte JSON array)"
              placeholder="Paste base58 secret key…"
              value={importValue}
              onChange={setImportValue}
              status={importError ? { type: "error", message: importError } : undefined}
            />
            <HStack gap={2}>
              <Button
                label="Import Key"
                variant="secondary"
                size="sm"
                isDisabled={!importValue.trim()}
                onClick={() => void handleImport()}
              />
            </HStack>
          </VStack>
        </VStack>
      </Dialog>

      <WalletPickerDialog
        isOpen={isWalletPickerOpen}
        onOpenChange={(open) => {
          if (open) openWalletPicker();
          else closeWalletPicker();
        }}
      />
    </>
  );
}
