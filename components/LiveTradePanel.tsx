"use client";

import { useMemo, useState } from "react";
import type { MarketAccount, Side } from "@pm-amm/sdk";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { Button } from "@astryxdesign/core/Button";
import { Banner } from "@astryxdesign/core/Banner";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Divider } from "@astryxdesign/core/Divider";
import { DOCS_CONTEXTUAL_LINKS } from "@/lib/docs-anchors";
import {
  DEFAULT_SLIPPAGE_BPS,
  SLIPPAGE_PRESETS_BPS,
  buildLiveTradeQuote,
  type LiveTradeMode,
  type LiveTradeQuote,
} from "@/lib/live-trading";
import {
  LIVE_MODE_MAX_STAKE_USDC,
  getLiveModeQuickAmounts,
} from "@/lib/rail-lifecycle";

export interface LiveTradePanelProps {
  market: MarketAccount;
  playerA: string;
  playerB: string;
  yesPct: number;
  noPct: number;
  usdcSymbol: string;
  isPracticeMode: boolean;
  isWalletConnected: boolean;
  onConnectWallet: () => void;
  walletUsdcBalance: number;
  userYesShares: number;
  userNoShares: number;
  redeemablePairs: number;
  nowSecs: number;
  isSubmitting: boolean;
  actionLabel: string | null;
  onExecuteTrade: (quote: LiveTradeQuote, chosenSide: Side) => Promise<void>;
}

function formatUsdc(amount: number, symbol: string): string {
  return `$${amount.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${symbol}`;
}

export function LiveTradePanel({
  market,
  playerA,
  playerB,
  yesPct,
  noPct,
  usdcSymbol,
  isPracticeMode,
  isWalletConnected,
  onConnectWallet,
  walletUsdcBalance,
  userYesShares,
  userNoShares,
  redeemablePairs,
  nowSecs,
  isSubmitting,
  actionLabel,
  onExecuteTrade,
}: LiveTradePanelProps) {
  const [mode, setMode] = useState<LiveTradeMode>("buy");
  const [side, setSide] = useState<Side>("yes");
  const [rawAmount, setRawAmount] = useState("10");
  const [slippageBps, setSlippageBps] = useState<number>(DEFAULT_SLIPPAGE_BPS);

  const quoteResult = useMemo(
    () =>
      buildLiveTradeQuote({
        market,
        mode,
        side,
        rawAmount,
        slippageBps,
        walletUsdcBalance,
        userYesShares,
        userNoShares,
        isLiveMode: !isPracticeMode,
        now: nowSecs,
      }),
    [
      market,
      mode,
      side,
      rawAmount,
      slippageBps,
      walletUsdcBalance,
      userYesShares,
      userNoShares,
      isPracticeMode,
      nowSecs,
    ],
  );

  const activePlayerName = side === "yes" ? playerA : playerB;
  const targetFlipPlayerName = side === "yes" ? playerB : playerA;
  const availableSharesForSide = side === "yes" ? userYesShares : userNoShares;
  const quickShareBalance = mode === "redeem" ? redeemablePairs : availableSharesForSide;
  const buyQuickAmounts = isPracticeMode ? [5, 10, 25] : getLiveModeQuickAmounts();

  function handleModeChange(next: string) {
    if (next !== "buy" && next !== "sell" && next !== "flip" && next !== "redeem") return;
    setMode(next);
    if (next === "buy") {
      setRawAmount("10");
    } else if (next === "redeem") {
      setRawAmount(redeemablePairs > 0 ? redeemablePairs.toFixed(2) : "");
    } else {
      // Auto-select whichever side the user actually holds if current side is 0
      let nextSide = side;
      if (side === "yes" && userYesShares <= 0 && userNoShares > 0) {
        nextSide = "no";
        setSide("no");
      } else if (side === "no" && userNoShares <= 0 && userYesShares > 0) {
        nextSide = "yes";
        setSide("yes");
      }
      const avail = nextSide === "yes" ? userYesShares : userNoShares;
      setRawAmount(avail > 0 ? Math.min(avail, 10).toFixed(2) : "");
    }
  }

  function applyPercent(available: number, pct: number) {
    const val = Math.floor(available * pct * 100) / 100;
    setRawAmount(val > 0 ? val.toFixed(2) : "");
  }

  const idleButtonLabel =
    mode === "buy"
      ? `Buy ${activePlayerName} Outcome Shares`
      : mode === "sell"
        ? `Cash Out ${activePlayerName} Outcome Shares`
        : mode === "flip"
          ? `Flip ${activePlayerName} → ${targetFlipPlayerName} (0% Fee)`
          : "Redeem Paired Shares 1:1";

  const buttonLabel = isSubmitting && actionLabel ? actionLabel : idleButtonLabel;

  return (
    <Card>
      <VStack gap={4}>
        <HStack justify="between" align="center" wrap="wrap" gap={2}>
          <Heading level={2}>Phase 3 · Live Trading Active</Heading>
          <HStack gap={2} align="center" wrap="wrap">
            <Token
              label={mode === "flip" || mode === "redeem" ? "0% Fee" : "2% USDC-Leg Fee"}
              size="sm"
              color={mode === "flip" || mode === "redeem" ? "green" : "blue"}
            />
            <Link href={DOCS_CONTEXTUAL_LINKS.liveTradePanel.href} type="supporting">
              {DOCS_CONTEXTUAL_LINKS.liveTradePanel.label}
            </Link>
          </HStack>
        </HStack>

        <SegmentedControl
          label="Live Trade mode"
          layout="fill"
          value={mode}
          onChange={handleModeChange}
        >
          <SegmentedControlItem value="buy" label="Buy" />
          <SegmentedControlItem value="sell" label="Cash Out" />
          <SegmentedControlItem value="flip" label="Flip (0%)" />
          <SegmentedControlItem value="redeem" label="Redeem Pair" />
        </SegmentedControl>

        {mode === "flip" ? (
          <Banner
            status="success"
            title="0% Protocol Fee on Flip Side"
            description="Swap your Outcome Shares directly to the opposing player on the live curve with zero protocol fee."
          />
        ) : mode === "redeem" ? (
          <Banner
            status="info"
            title="1:1 Paired Share Redemption"
            description={`Burn equal ${playerA} and ${playerB} Outcome Shares to unlock ${usdcSymbol} 1:1 with zero fee.`}
          />
        ) : null}

        {mode !== "redeem" ? (
          <VStack gap={2}>
            <Text type="label" weight="semibold">
              {mode === "buy"
                ? "Buy Outcome Shares for"
                : mode === "sell"
                  ? "Cash Out Outcome Shares from"
                  : "Flip Outcome Shares"}
            </Text>
            <SegmentedControl
              label="Live Trade player selection"
              layout="fill"
              value={side}
              onChange={(val) => {
                if (val === "yes" || val === "no") setSide(val);
              }}
            >
              <SegmentedControlItem
                value="yes"
                label={
                  mode === "buy"
                    ? `${playerA} (${yesPct}%)`
                    : mode === "sell"
                      ? `${playerA} (${userYesShares.toFixed(2)})`
                      : `${playerA} → ${playerB}`
                }
              />
              <SegmentedControlItem
                value="no"
                label={
                  mode === "buy"
                    ? `${playerB} (${noPct}%)`
                    : mode === "sell"
                      ? `${playerB} (${userNoShares.toFixed(2)})`
                      : `${playerB} → ${playerA}`
                }
              />
            </SegmentedControl>
          </VStack>
        ) : null}

        <VStack gap={2}>
          <TextInput
            label={
              mode === "buy"
                ? `Buy Amount (${usdcSymbol})`
                : mode === "redeem"
                  ? "Paired Shares to Redeem"
                  : `${activePlayerName} Shares Amount`
            }
            value={rawAmount}
            onChange={setRawAmount}
            placeholder={mode === "buy" ? "10" : "5.00"}
            status={
              !quoteResult.ok && rawAmount.trim().length > 0 && mode === "buy" && !isPracticeMode
                ? { type: "error", message: quoteResult.error }
                : undefined
            }
          />
          <Text type="supporting" color="secondary">
            {mode === "buy"
              ? isPracticeMode
                ? `Available wallet balance: ${formatUsdc(walletUsdcBalance, usdcSymbol)}`
                : `Available: ${formatUsdc(walletUsdcBalance, usdcSymbol)} · Live Mode cap $${LIVE_MODE_MAX_STAKE_USDC} USDC`
              : mode === "redeem"
                ? `Redeemable share pairs: ${redeemablePairs.toFixed(2)} (min of ${playerA} & ${playerB} shares)`
                : `Available ${activePlayerName} Outcome Shares: ${availableSharesForSide.toFixed(2)}`}
          </Text>

          {mode === "buy" ? (
            <HStack gap={2} wrap="wrap">
              {buyQuickAmounts.map((amt) => (
                <Button
                  key={amt}
                  label={`$${amt}`}
                  variant="secondary"
                  size="sm"
                  onClick={() => setRawAmount(String(amt))}
                />
              ))}
            </HStack>
          ) : (
            <HStack gap={2} wrap="wrap">
              <Button
                label="25%"
                variant="secondary"
                size="sm"
                isDisabled={quickShareBalance <= 0}
                onClick={() => applyPercent(quickShareBalance, 0.25)}
              />
              <Button
                label="50%"
                variant="secondary"
                size="sm"
                isDisabled={quickShareBalance <= 0}
                onClick={() => applyPercent(quickShareBalance, 0.5)}
              />
              <Button
                label="Max"
                variant="secondary"
                size="sm"
                isDisabled={quickShareBalance <= 0}
                onClick={() => applyPercent(quickShareBalance, 1)}
              />
            </HStack>
          )}
        </VStack>

        {mode !== "redeem" ? (
          <VStack gap={2}>
            <Text type="label" weight="semibold">
              Slippage Tolerance
            </Text>
            <SegmentedControl
              label="Slippage tolerance"
              layout="fill"
              value={String(slippageBps)}
              onChange={(val) => {
                const parsed = Number(val);
                if (Number.isFinite(parsed) && parsed > 0) setSlippageBps(parsed);
              }}
            >
              {SLIPPAGE_PRESETS_BPS.map((bps) => (
                <SegmentedControlItem
                  key={bps}
                  value={String(bps)}
                  label={`${(bps / 100).toFixed(1)}%`}
                />
              ))}
            </SegmentedControl>
          </VStack>
        ) : null}

        <Divider />

        {quoteResult.ok ? (
          <VStack gap={2}>
            <HStack justify="between" align="center">
              <Text type="supporting" color="secondary">
                Estimated Output
              </Text>
              <Text weight="bold">
                {mode === "buy"
                  ? `${quoteResult.quote.estimatedOut.toFixed(2)} ${activePlayerName} Shares`
                  : mode === "flip"
                    ? `${quoteResult.quote.estimatedOut.toFixed(2)} ${targetFlipPlayerName} Shares`
                    : formatUsdc(quoteResult.quote.estimatedOut, usdcSymbol)}
              </Text>
            </HStack>

            <HStack justify="between" align="center">
              <Text type="supporting" color="secondary">
                Protocol Fee
              </Text>
              <Text weight="semibold">
                {quoteResult.quote.feeBps === 0
                  ? "0% (Free)"
                  : `2% (${formatUsdc(quoteResult.quote.feeUsdc, usdcSymbol)})`}
              </Text>
            </HStack>

            <HStack justify="between" align="center">
              <Text type="supporting" color="secondary">
                {mode === "flip" ? "Exchange Rate" : "Average Price"}
              </Text>
              <Text weight="semibold">
                {mode === "flip"
                  ? `${quoteResult.quote.exchangeRate.toFixed(3)} ${targetFlipPlayerName} / ${activePlayerName}`
                  : `$${(quoteResult.quote.avgPriceUsdcPerShare ?? 0).toFixed(3)} / share`}
              </Text>
            </HStack>

            <HStack justify="between" align="center">
              <Text type="supporting" color="secondary">
                {mode === "redeem"
                  ? "Minimum Output (1:1 Fixed)"
                  : `Minimum Output (${(slippageBps / 100).toFixed(1)}% Slippage)`}
              </Text>
              <Text weight="semibold">
                {mode === "buy"
                  ? `${quoteResult.quote.minOut.toFixed(2)} Shares`
                  : mode === "flip"
                    ? `${quoteResult.quote.minOut.toFixed(2)} Shares`
                    : formatUsdc(quoteResult.quote.minOut, usdcSymbol)}
              </Text>
            </HStack>
          </VStack>
        ) : (
          <Text type="supporting" color="secondary">
            {quoteResult.error}
          </Text>
        )}

        {!isPracticeMode && !isWalletConnected ? (
          <Button
            label="Connect Wallet"
            variant="primary"
            onClick={onConnectWallet}
          />
        ) : (
          <Button
            label={buttonLabel}
            variant="primary"
            isDisabled={!quoteResult.ok || isSubmitting}
            onClick={() => {
              if (!quoteResult.ok) return;
              void onExecuteTrade(quoteResult.quote, side);
            }}
          />
        )}
      </VStack>
    </Card>
  );
}
