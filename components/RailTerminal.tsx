"use client";

import { useEffect, useMemo, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { mapAnchorError, solscanTxUrl, type Side } from "@pm-amm/sdk";
import { Layout, LayoutContent, LayoutHeader } from "@astryxdesign/core/Layout";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Grid } from "@astryxdesign/core/Grid";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { Button } from "@astryxdesign/core/Button";
import { Banner } from "@astryxdesign/core/Banner";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Divider } from "@astryxdesign/core/Divider";
import { Spinner } from "@astryxdesign/core/Spinner";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Link } from "@astryxdesign/core/Link";
import { AppShellNav } from "./AppShellNav";
import { LiveModeDisclosureBanner } from "./LiveModeDisclosureBanner";
import { LiveTradePanel } from "./LiveTradePanel";
import { OddsHistoryChart } from "./OddsHistoryChart";
import { RailSharePopover } from "./RailSharePopover";
import { ResolverControlPanel } from "./ResolverControlPanel";
import { ScoreboardFairOddsCard } from "./ScoreboardFairOddsCard";
import { StreamEmbedCard } from "./StreamEmbedCard";
import { useRailBird } from "./RailBirdProvider";
import { DOCS_CONTEXTUAL_LINKS } from "@/lib/docs-anchors";
import {
  createReadOnlyClient,
  type NetworkId,
} from "@/lib/solana-config";
import type { PmAmmClient } from "@pm-amm/sdk";
import {
  createEmptySingleRailEnrichment,
  fetchSingleRailEnrichment,
  formatLiveFrameScore,
  recordRailSnapshot,
  type OddsSnapshotEventType,
  type OddsSnapshotTradeSide,
  type RailMetadata,
  type SingleRailEnrichmentPayload,
} from "@/lib/enrichment";
import { parseRaceTargetFromMatchRace } from "@/lib/fair-odds";
import {
  estimateOutcomeShareCashOut,
  type LiveTradeQuote,
} from "@/lib/live-trading";
import { formatCountdown, formatShortKey } from "@/lib/match-format";
import {
  fetchRailDetail,
  toLifecycleStateInput,
  type LoadedRailDetail,
} from "@/lib/rail-detail";
import {
  LIVE_MODE_MAX_STAKE_USDC,
  deriveRailActions,
  getLiveModeQuickAmounts,
  validateOpeningStakeAmount,
} from "@/lib/rail-lifecycle";

function tokenColorForTone(
  tone: "positive" | "warning" | "negative" | "neutral",
): "green" | "orange" | "red" | "gray" {
  if (tone === "positive") return "green";
  if (tone === "warning") return "orange";
  if (tone === "negative") return "red";
  return "gray";
}

function formatUsdc(amount: number, symbol: string): string {
  return `$${amount.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${symbol}`;
}

function formatActionError(err: unknown): string {
  const mapped = mapAnchorError(err);
  if (mapped) {
    return `Solana program error ${mapped.code} (${mapped.name}): ${mapped.msg || ""}`;
  }
  return err instanceof Error ? err.message : "Transaction failed.";
}

interface RailFetchState {
  network: NetworkId | null;
  pda: string | null;
  walletKey: string | null;
  nonce: number;
  detail: LoadedRailDetail | null;
  enrichment: SingleRailEnrichmentPayload | null;
  notFound: boolean;
  error: string | null;
}

export function RailTerminal({ pda }: { pda: string }) {
  const {
    network,
    networkConfig,
    isPracticeMode,
    publicKey,
    isWalletConnected,
    openWalletPicker,
    createSigningClient,
    signMessage,
    balances,
    refreshBalances,
  } = useRailBird();

  const walletKeyStr = publicKey?.toBase58() ?? null;

  const [refreshNonce, setRefreshNonce] = useState(0);
  const [nowSecs, setNowSecs] = useState(() => Math.floor(Date.now() / 1000));
  const [fetchState, setFetchState] = useState<RailFetchState>({
    network: null,
    pda: null,
    walletKey: null,
    nonce: -1,
    detail: null,
    enrichment: null,
    notFound: false,
    error: null,
  });

  const [stakeSide, setStakeSide] = useState<Side>("yes");
  const [stakeAmountInput, setStakeAmountInput] = useState("10");
  const [resolveSide, setResolveSide] = useState<Side>("yes");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionLabel, setActionLabel] = useState<string | null>(null);
  const [txNotice, setTxNotice] = useState<{
    network: NetworkId;
    success: { message: string; signature: string } | null;
    error: string | null;
  } | null>(null);

  const txSuccess = txNotice?.network === network ? txNotice.success : null;
  const txError = txNotice?.network === network ? txNotice.error : null;

  useEffect(() => {
    const id = setInterval(() => {
      setNowSecs(Math.floor(Date.now() / 1000));
    }, 5_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const client = createReadOnlyClient(network);
        const [detail, enrichment] = await Promise.all([
          fetchRailDetail(client, pda, publicKey),
          fetchSingleRailEnrichment(network, pda),
        ]);
        if (cancelled) return;
        setFetchState({
          network,
          pda,
          walletKey: walletKeyStr,
          nonce: refreshNonce,
          detail,
          enrichment,
          notFound: detail === null,
          error: null,
        });
      } catch (err) {
        if (cancelled) return;
        setFetchState({
          network,
          pda,
          walletKey: walletKeyStr,
          nonce: refreshNonce,
          detail: null,
          enrichment: createEmptySingleRailEnrichment(network, pda, true),
          notFound: false,
          error: err instanceof Error ? err.message : "Failed to load Rail from Solana.",
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [network, pda, publicKey, walletKeyStr, refreshNonce]);

  const isLoading =
    fetchState.network !== network ||
    fetchState.pda !== pda ||
    fetchState.walletKey !== walletKeyStr ||
    fetchState.nonce !== refreshNonce;

  const detail = fetchState.pda === pda && fetchState.network === network ? fetchState.detail : null;
  const enrichment =
    fetchState.pda === pda && fetchState.network === network && fetchState.enrichment
      ? fetchState.enrichment
      : createEmptySingleRailEnrichment(network, pda, false);

  const actions = useMemo(() => {
    if (!detail) return null;
    return deriveRailActions(toLifecycleStateInput(detail, walletKeyStr, nowSecs));
  }, [detail, walletKeyStr, nowSecs]);

  const resolverPubkey = detail?.vault.resolver.toBase58() ?? "";
  const verifiedResolver = useMemo(() => {
    if (!resolverPubkey) return null;
    const candidate = enrichment.verifiedResolvers[resolverPubkey];
    return candidate && candidate.isActive ? candidate : null;
  }, [enrichment.verifiedResolvers, resolverPubkey]);

  const liveFrameScore = useMemo(
    () => formatLiveFrameScore(enrichment.railMetadata),
    [enrichment.railMetadata],
  );

  const isConnectedResolver = Boolean(walletKeyStr && resolverPubkey && walletKeyStr === resolverPubkey);

  const defaultRaceTarget = useMemo(
    () => (detail ? parseRaceTargetFromMatchRace(detail.match.race) : null),
    [detail],
  );

  function handleMetadataSaved(nextMetadata: RailMetadata) {
    setFetchState((prev) => {
      if (prev.pda !== pda || prev.network !== network) return prev;
      const baseEnrichment =
        prev.enrichment ?? createEmptySingleRailEnrichment(network, pda, false);
      return {
        ...prev,
        enrichment: {
          ...baseEnrichment,
          railMetadata: nextMetadata,
        },
      };
    });
  }

  const shareValuation = useMemo(() => {
    if (!detail) return null;
    return estimateOutcomeShareCashOut(
      detail.market,
      detail.userYesSharesUsdc,
      detail.userNoSharesUsdc,
      nowSecs,
    );
  }, [detail, nowSecs]);

  async function runTxAction(
    label: string,
    fn: (client: PmAmmClient, vaultPda: PublicKey) => Promise<string>,
    successMessage: string,
    snapshotMeta?: {
      eventType: OddsSnapshotEventType;
      tradeSide?: OddsSnapshotTradeSide | null;
      tradeAmountUsdc?: number | null;
    },
  ) {
    setTxNotice(null);
    setIsSubmitting(true);
    setActionLabel(label);
    try {
      const client = createSigningClient();
      const vaultPda = new PublicKey(pda);
      const signature = await fn(client, vaultPda);
      if (snapshotMeta) {
        await recordRailSnapshot({
          network,
          pda,
          txSignature: signature,
          eventType: snapshotMeta.eventType,
          tradeSide: snapshotMeta.tradeSide ?? null,
          tradeAmountUsdc: snapshotMeta.tradeAmountUsdc ?? null,
        });
      }
      setTxNotice({
        network,
        success: { message: successMessage, signature },
        error: null,
      });
      await refreshBalances();
      setRefreshNonce((n) => n + 1);
    } catch (err) {
      setTxNotice({
        network,
        success: null,
        error: formatActionError(err),
      });
    } finally {
      setIsSubmitting(false);
      setActionLabel(null);
    }
  }

  async function handleCommitOpeningStake() {
    if (!detail) return;
    const validation = validateOpeningStakeAmount({
      rawAmount: stakeAmountInput,
      walletUsdcBalance: balances.usdc,
      isLiveMode: !isPracticeMode,
    });
    if (!validation.ok) {
      setTxNotice({ network, success: null, error: validation.error });
      return;
    }
    const chosenPlayer =
      stakeSide === "yes" ? detail.match.playerA : detail.match.playerB;
    await runTxAction(
      "Placing Opening Stake…",
      (client, vaultPda) =>
        client.send.betCommit(vaultPda, stakeSide, validation.amountUsdc),
      `Locked ${formatUsdc(validation.amountUsdc, networkConfig.usdcSymbol)} Opening Stake on ${chosenPlayer}.`,
    );
  }

  async function handleLaunchLiveTrading() {
    await runTxAction(
      "Launching Live Trading…",
      async (client, vaultPda) => {
        const res = await client.send.launchBetVault(vaultPda);
        return res.signature;
      },
      "Live Trading launched on Solana.",
      { eventType: "launch" },
    );
  }

  async function handleExecuteLiveTrade(quote: LiveTradeQuote, chosenSide: Side) {
    if (!detail?.marketPda) return;
    const marketPda = new PublicKey(detail.marketPda);
    const playerName = chosenSide === "yes" ? detail.match.playerA : detail.match.playerB;
    const oppositePlayer = chosenSide === "yes" ? detail.match.playerB : detail.match.playerA;

    if (quote.mode === "redeem") {
      await runTxAction(
        "Redeeming Paired Shares…",
        (client) => client.send.redeemPair(marketPda, quote.amountInMicro),
        `Redeemed ${quote.amountIn.toFixed(2)} paired Outcome Shares 1:1 for ${formatUsdc(quote.estimatedOut, networkConfig.usdcSymbol)}.`,
      );
      return;
    }

    if (!quote.direction) return;
    const direction = quote.direction;

    const actionText =
      quote.mode === "buy"
        ? "Buying Outcome Shares…"
        : quote.mode === "sell"
          ? "Cashing Out Outcome Shares…"
          : "Flipping Outcome Shares (0% Fee)…";

    const successText =
      quote.mode === "buy"
        ? `Bought ~${quote.estimatedOut.toFixed(2)} ${playerName} Outcome Shares for ${formatUsdc(quote.amountIn, networkConfig.usdcSymbol)}.`
        : quote.mode === "sell"
          ? `Cashed out ${quote.amountIn.toFixed(2)} ${playerName} Outcome Shares for ~${formatUsdc(quote.estimatedOut, networkConfig.usdcSymbol)}.`
          : `Flipped ${quote.amountIn.toFixed(2)} ${playerName} Shares → ~${quote.estimatedOut.toFixed(2)} ${oppositePlayer} Shares at 0% fee.`;

    await runTxAction(
      actionText,
      (client) =>
        client.send.swap(marketPda, direction, quote.amountInMicro, quote.minOutMicro),
      successText,
      {
        eventType: "trade",
        tradeSide: quote.snapshotTradeSide,
        tradeAmountUsdc: quote.snapshotTradeAmountUsdc,
      },
    );
  }

  async function handleRefundOpeningStake() {
    await runTxAction(
      "Refunding Opening Stake…",
      (client, vaultPda) => client.send.refundBet(vaultPda),
      "Opening Stake refunded to your wallet.",
    );
  }

  async function handleResolveWinner() {
    if (!detail) return;
    const winnerName =
      resolveSide === "yes" ? detail.match.playerA : detail.match.playerB;
    await runTxAction(
      "Resolving Winner…",
      (client, vaultPda) => client.send.resolveBetVault(vaultPda, resolveSide),
      `Declared ${winnerName} as the Match winner.`,
      { eventType: "resolve" },
    );
  }

  async function handleSettlePool() {
    await runTxAction(
      "Settling Rail…",
      (client, vaultPda) => client.send.settleBetVault(vaultPda),
      "Rail settled. Opening Stake payouts are now unlocked for claiming.",
    );
  }

  async function handleVoidAndRefund() {
    await runTxAction(
      "Voiding Rail…",
      (client, vaultPda) => client.send.voidBetVault(vaultPda),
      "Rail voided. Opening Stakes can now be claimed for pro-rata refund.",
    );
  }

  async function handleClaimOpeningStake() {
    await runTxAction(
      "Claiming Opening Stake Payout…",
      (client, vaultPda) => client.send.claimBet(vaultPda),
      "Opening Stake payout claimed.",
    );
  }

  async function handleClaimOutcomeShares() {
    if (!detail?.marketPda) return;
    const marketPda = new PublicKey(detail.marketPda);
    await runTxAction(
      "Claiming Outcome Share Winnings…",
      (client) => client.send.claimWinnings(marketPda),
      "Winning Outcome Shares redeemed for collateral.",
    );
  }

  const quickStakeAmounts = isPracticeMode ? [5, 10, 25] : getLiveModeQuickAmounts();
  const openingStakeCapExceeded = useMemo(() => {
    if (isPracticeMode) return false;
    const parsed = Number(stakeAmountInput.trim());
    return Number.isFinite(parsed) && parsed > LIVE_MODE_MAX_STAKE_USDC;
  }, [isPracticeMode, stakeAmountInput]);
  const submitLabel = (idle: string) =>
    isSubmitting && actionLabel ? actionLabel : idle;
  const winnerLabel =
    detail && actions
      ? actions.effectiveWinningSide === 1
        ? detail.match.playerA
        : actions.effectiveWinningSide === 2
          ? detail.match.playerB
          : null
      : null;

  return (
    <Layout
      contentWidth={1080}
      header={
        <LayoutHeader>
          <AppShellNav />
        </LayoutHeader>
      }
      content={
        <LayoutContent role="main" padding={4}>
          <VStack gap={6}>
            <HStack gap={3} align="center" justify="between" wrap="wrap">
              <Button label="Back to Main Board" variant="secondary" href="/" />
              <HStack gap={2} align="center">
                <Button
                  label="Refresh"
                  variant="secondary"
                  isDisabled={isLoading || isSubmitting}
                  onClick={() => setRefreshNonce((n) => n + 1)}
                />
                <RailSharePopover pda={pda} cluster={networkConfig.solscanCluster} />
              </HStack>
            </HStack>

            <LiveModeDisclosureBanner />

            {isLoading && !detail ? (
              <Card>
                <HStack gap={3} align="center" justify="center" padding={6}>
                  <Spinner size="md" />
                  <Text color="secondary">
                    Loading Rail state in {networkConfig.label}…
                  </Text>
                </HStack>
              </Card>
            ) : fetchState.error ? (
              <Banner
                status="error"
                title="Unable to load Rail"
                description={fetchState.error}
              />
            ) : fetchState.notFound || !detail || !actions ? (
              <EmptyState
                title="Rail not found on-chain"
                description={`No Rail account exists at ${pda} in ${networkConfig.label}.`}
                actions={<Button label="Return to Main Board" variant="primary" href="/" />}
              />
            ) : (
              <VStack gap={6}>
                {/* Match Header */}
                <Card>
                  <VStack gap={4}>
                    <HStack gap={2} align="center" justify="between" wrap="wrap">
                      <HStack gap={2} align="center" wrap="wrap">
                        <Token label={detail.match.discipline} size="sm" color="blue" />
                        <Token label={detail.match.race} size="sm" color="gray" />
                        <Token
                          label={actions.phaseLabel}
                          size="sm"
                          color={tokenColorForTone(actions.phaseTone)}
                        />
                        <Token
                          label={`${networkConfig.label} · ${networkConfig.usdcSymbol}`}
                          size="sm"
                          color={isPracticeMode ? "blue" : "orange"}
                        />
                        {detail.allowlist.length > 0 ? (
                          <Token
                            label={`Allowlist (${detail.allowlist.length})`}
                            size="sm"
                            color="purple"
                          />
                        ) : null}
                      </HStack>
                      {verifiedResolver ? (
                        <Token
                          label={`Verified Resolver · ${verifiedResolver.displayName}`}
                          size="sm"
                          color="green"
                        />
                      ) : (
                        <Token label="Community Rail" size="sm" color="orange" />
                      )}
                    </HStack>

                    <VStack gap={1}>
                      {enrichment.railMetadata?.title ? (
                        <Text type="label" weight="semibold" color="accent">
                          {enrichment.railMetadata.title}
                        </Text>
                      ) : null}
                      <Heading level={1}>{detail.match.displayTitle}</Heading>
                      <HStack gap={3} align="center" wrap="wrap">
                        {verifiedResolver ? (
                          <Text type="supporting" color="secondary">
                            Verified Resolver: {verifiedResolver.displayName} ({verifiedResolver.role})
                            {verifiedResolver.xHandle ? ` · ${verifiedResolver.xHandle}` : ""}
                          </Text>
                        ) : (
                          <Text type="supporting" color="secondary">
                            Resolver: {formatShortKey(resolverPubkey)}
                          </Text>
                        )}
                        {enrichment.railMetadata?.venue ? (
                          <Text type="supporting" color="secondary">
                            Venue: {enrichment.railMetadata.venue}
                          </Text>
                        ) : null}
                        {liveFrameScore ? (
                          <Token label={`Frame Score ${liveFrameScore}`} size="sm" color="purple" />
                        ) : null}
                      </HStack>
                    </VStack>

                    {!verifiedResolver ? (
                      <Banner
                        status="warning"
                        title="Community Rail — Unverified Resolver"
                        description={`This permissionless Rail is resolved by ${formatShortKey(resolverPubkey)}, who is not a RailBird Verified Resolver. Only stake with a Resolver you trust.`}
                        endContent={
                          <Link
                            href={DOCS_CONTEXTUAL_LINKS.communityRailWarning.href}
                            type="supporting"
                          >
                            {DOCS_CONTEXTUAL_LINKS.communityRailWarning.label}
                          </Link>
                        }
                      />
                    ) : null}

                    {txSuccess ? (
                      <Banner
                        status="success"
                        title={txSuccess.message}
                        endContent={
                          <Link
                            href={solscanTxUrl(txSuccess.signature, networkConfig.solscanCluster)}
                            isExternalLink
                          >
                            View tx
                          </Link>
                        }
                      />
                    ) : null}

                    {txError ? (
                      <Banner
                        status="error"
                        title="Action failed"
                        description={txError}
                      />
                    ) : null}
                  </VStack>
                </Card>

                {/* Odds & Opening Stake Escrow Overview */}
                <Card>
                  <VStack gap={4}>
                    <HStack justify="between" align="center" wrap="wrap" gap={2}>
                      <VStack gap={0.5}>
                        <Text type="label" weight="semibold">
                          {detail.match.playerA}
                        </Text>
                        <Text size="lg" weight="bold">
                          {detail.odds.yesPct}%
                        </Text>
                        <Text type="supporting" color="secondary">
                          Opening Stakes: {formatUsdc(detail.yesTotalUsdc, networkConfig.usdcSymbol)}
                        </Text>
                      </VStack>

                      <VStack gap={0.5} align="center">
                        <Text type="supporting" color="secondary">
                          {detail.odds.source === "live-pool"
                            ? "Live Trading Odds"
                            : "Implied Opening Odds"}
                        </Text>
                        <Text weight="semibold">
                          Total Pot: {formatUsdc(actions.totalPotUsdc, networkConfig.usdcSymbol)}
                        </Text>
                        <Text type="supporting" color="secondary">
                          Min Pot: {formatUsdc(detail.minTotalUsdc, networkConfig.usdcSymbol)} ·{" "}
                          {detail.vault.commitCount} staker{detail.vault.commitCount === 1 ? "" : "s"}
                        </Text>
                      </VStack>

                      <VStack gap={0.5} align="end">
                        <Text type="label" weight="semibold">
                          {detail.match.playerB}
                        </Text>
                        <Text size="lg" weight="bold">
                          {detail.odds.noPct}%
                        </Text>
                        <Text type="supporting" color="secondary">
                          Opening Stakes: {formatUsdc(detail.noTotalUsdc, networkConfig.usdcSymbol)}
                        </Text>
                      </VStack>
                    </HStack>

                    <ProgressBar
                      label={`Odds split between ${detail.match.playerA} and ${detail.match.playerB}`}
                      isLabelHidden
                      value={detail.odds.yesPct}
                      max={100}
                      variant="accent"
                    />

                    <HStack justify="between" align="center" wrap="wrap" gap={2}>
                      <Text type="supporting" color="secondary">
                        {actions.phase === "opening-stakes"
                          ? `Opening Stakes close in ${formatCountdown(detail.vault.commitEndTs.toNumber(), nowSecs)}`
                          : actions.phase === "live-trading"
                            ? `Match window ends in ${formatCountdown(detail.vault.marketEndTs.toNumber(), nowSecs)}`
                            : actions.phase === "awaiting-resolution"
                              ? actions.canVoid
                                ? "Void grace window elapsed — permissionless Void & Refund is open"
                                : `Void & Refund unlocks in ${formatCountdown(actions.voidOpensAtTs, nowSecs)}`
                              : winnerLabel
                                ? `Declared Winner: ${winnerLabel}`
                                : actions.phaseLabel}
                      </Text>
                      <Text type="supporting" color="secondary">
                        Liquidity Slice: {(detail.vault.lpBps / 100).toFixed(0)}%
                      </Text>
                    </HStack>
                  </VStack>
                </Card>

                {/* Main Watch-Party & Trading Workspace */}
                <Grid columns={{ minWidth: 280, max: 2 }} gap={6}>
                  {/* Left Column: Watch-Party Stage (Stream, Scoreboard & Fair Odds, Odds Chart, Resolver Panel) */}
                  <VStack gap={4}>
                    <StreamEmbedCard
                      streamUrl={enrichment.railMetadata?.streamUrl}
                      matchTitle={detail.match.displayTitle}
                      venue={enrichment.railMetadata?.venue}
                    />

                    <ScoreboardFairOddsCard
                      playerA={detail.match.playerA}
                      playerB={detail.match.playerB}
                      raceLabel={detail.match.race}
                      poolProbA={detail.odds.yesPct / 100}
                      poolOddsSource={detail.odds.source}
                      metadata={enrichment.railMetadata}
                    />

                    <OddsHistoryChart
                      snapshots={enrichment.oddsSnapshots}
                      playerA={detail.match.playerA}
                      playerB={detail.match.playerB}
                      usdcSymbol={networkConfig.usdcSymbol}
                    />

                    {isConnectedResolver && walletKeyStr ? (
                      <ResolverControlPanel
                        key={`${pda}:${network}:${fetchState.nonce}`}
                        pda={pda}
                        network={network}
                        signer={walletKeyStr}
                        signMessage={signMessage}
                        playerA={detail.match.playerA}
                        playerB={detail.match.playerB}
                        defaultRaceTarget={defaultRaceTarget}
                        metadata={enrichment.railMetadata}
                        onMetadataSaved={handleMetadataSaved}
                      />
                    ) : null}
                  </VStack>

                  {/* Right Column: Active Phase / Live Trade Terminal, Positions & Rail Details */}
                  <VStack gap={4}>
                    {/* Phase 1: Opening Stakes */}
                    {actions.phase === "opening-stakes" ? (
                      <Card>
                        <VStack gap={4}>
                          <Heading level={2}>Phase 1 · Place Opening Stake</Heading>

                          <Banner
                            status="info"
                            title="Opening Stakes remain locked until settlement"
                            description="Opening Stakes seed initial odds and live liquidity. They stay locked in escrow until final settlement and earn a pro-rata share of live trading fees."
                            endContent={
                              <Link
                                href={DOCS_CONTEXTUAL_LINKS.openingStakeLockup.href}
                                type="supporting"
                              >
                                {DOCS_CONTEXTUAL_LINKS.openingStakeLockup.label}
                              </Link>
                            }
                          />

                          <VStack gap={2}>
                            <Text type="label" weight="semibold">
                              Choose Player
                            </Text>
                            <SegmentedControl
                              label="Opening Stake player selection"
                              layout="fill"
                              value={stakeSide}
                              onChange={(val) => {
                                if (val === "yes" || val === "no") setStakeSide(val);
                              }}
                            >
                              <SegmentedControlItem
                                value="yes"
                                label={`${detail.match.playerA} (${detail.odds.yesPct}%)`}
                              />
                              <SegmentedControlItem
                                value="no"
                                label={`${detail.match.playerB} (${detail.odds.noPct}%)`}
                              />
                            </SegmentedControl>
                          </VStack>

                          <VStack gap={2}>
                            <TextInput
                              label={`Opening Stake Amount (${networkConfig.usdcSymbol})`}
                              value={stakeAmountInput}
                              onChange={setStakeAmountInput}
                              placeholder="10"
                              status={
                                openingStakeCapExceeded
                                  ? {
                                      type: "error",
                                      message: `Live Mode caps each Opening Stake at $${LIVE_MODE_MAX_STAKE_USDC} USDC.`,
                                    }
                                  : undefined
                              }
                            />
                            <Text type="supporting" color="secondary">
                              {isPracticeMode
                                ? `Available: ${formatUsdc(balances.usdc, networkConfig.usdcSymbol)} (min $1)`
                                : `Available: ${formatUsdc(balances.usdc, networkConfig.usdcSymbol)} · Live Mode cap $${LIVE_MODE_MAX_STAKE_USDC} USDC`}
                            </Text>
                            <HStack gap={2} wrap="wrap">
                              {quickStakeAmounts.map((amt) => (
                                <Button
                                  key={amt}
                                  label={`$${amt}`}
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => setStakeAmountInput(String(amt))}
                                />
                              ))}
                            </HStack>
                          </VStack>

                          {!actions.canCommitOpeningStake && actions.commitDisabledReason ? (
                            <Banner
                              status="warning"
                              title="Opening Stakes unavailable"
                              description={actions.commitDisabledReason}
                            />
                          ) : null}

                          {!isPracticeMode && !isWalletConnected ? (
                            <Button
                              label="Connect Wallet"
                              variant="primary"
                              onClick={openWalletPicker}
                            />
                          ) : (
                            <Button
                              label={submitLabel(
                                `Lock Opening Stake on ${stakeSide === "yes" ? detail.match.playerA : detail.match.playerB}`,
                              )}
                              variant="primary"
                              isDisabled={!actions.canCommitOpeningStake || isSubmitting}
                              onClick={() => void handleCommitOpeningStake()}
                            />
                          )}
                        </VStack>
                      </Card>
                    ) : null}

                    {/* Phase 2: Launch Live Trading or Refund Opening Stake */}
                    {actions.phase === "ready-to-launch" ? (
                      <Card>
                        <VStack gap={4}>
                          <Heading level={2}>Phase 2 · Launch Live Trading</Heading>
                          <Text color="secondary">
                            The Opening Stakes window has closed and the minimum pot of{" "}
                            {formatUsdc(detail.minTotalUsdc, networkConfig.usdcSymbol)} is met
                            with stakes on both players. Launch Live Trading to open live
                            Outcome Share trading.
                          </Text>

                          {!actions.canLaunch && actions.launchDisabledReason ? (
                            <Banner
                              status="info"
                              title="Waiting for Creator or Resolver"
                              description={actions.launchDisabledReason}
                            />
                          ) : null}

                          <Button
                            label={submitLabel("Launch Live Trading")}
                            variant="primary"
                            isDisabled={!actions.canLaunch || isSubmitting}
                            onClick={() => void handleLaunchLiveTrading()}
                          />
                        </VStack>
                      </Card>
                    ) : null}

                    {actions.phase === "refunding" ? (
                      <Card>
                        <VStack gap={4}>
                          <Heading level={2}>Phase 2 · Refund Opening Stake</Heading>
                          <Banner
                            status="warning"
                            title="Rail did not launch"
                            description={
                              nowSecs >= detail.vault.marketEndTs.toNumber() && !detail.vault.launched
                                ? "The Match window ended before Live Trading launched. Anyone with an Opening Stake can refund permissionlessly."
                                : !actions.minPotMet
                                  ? `Minimum pot (${formatUsdc(detail.minTotalUsdc, networkConfig.usdcSymbol)}) was not met before the Opening Stakes window closed. Anyone with an Opening Stake can refund permissionlessly.`
                                  : !actions.hasValidTwoSidedOdds
                                    ? "Opening Stakes were not placed on both players within [1%, 99%] odds. Anyone with an Opening Stake can refund permissionlessly."
                                    : "This Rail is in Refunding state. Claim your full Opening Stake refund below."
                            }
                          />

                          <Button
                            label={submitLabel("Refund Opening Stake")}
                            variant="primary"
                            isDisabled={!actions.canRefundOpeningStake || isSubmitting}
                            onClick={() => void handleRefundOpeningStake()}
                          />
                        </VStack>
                      </Card>
                    ) : null}

                    {/* Phase 3: Live Trading Active */}
                    {actions.phase === "live-trading" && detail.market && detail.marketPda ? (
                      <LiveTradePanel
                        market={detail.market}
                        playerA={detail.match.playerA}
                        playerB={detail.match.playerB}
                        yesPct={detail.odds.yesPct}
                        noPct={detail.odds.noPct}
                        usdcSymbol={networkConfig.usdcSymbol}
                        isPracticeMode={isPracticeMode}
                        isWalletConnected={isWalletConnected}
                        onConnectWallet={openWalletPicker}
                        walletUsdcBalance={balances.usdc}
                        userYesShares={detail.userYesSharesUsdc}
                        userNoShares={detail.userNoSharesUsdc}
                        redeemablePairs={shareValuation?.redeemablePairs ?? 0}
                        nowSecs={nowSecs}
                        isSubmitting={isSubmitting}
                        actionLabel={actionLabel}
                        onExecuteTrade={handleExecuteLiveTrade}
                      />
                    ) : null}

                    {/* Phase 4: Resolve Winner, Settle Pool, Void & Refund, Claim Payout */}
                    {actions.phase === "awaiting-resolution" ? (
                      <Card>
                        <VStack gap={4}>
                          <Heading level={2}>Phase 4 · Resolve Match Winner</Heading>

                          {actions.canResolve ? (
                            <VStack gap={3}>
                              <Text color="secondary">
                                The Match window has ended. As the designated Resolver, select the
                                official winning player to settle this Rail.
                              </Text>
                              <SegmentedControl
                                label="Select Match winner"
                                layout="fill"
                                value={resolveSide}
                                onChange={(val) => {
                                  if (val === "yes" || val === "no") setResolveSide(val);
                                }}
                              >
                                <SegmentedControlItem
                                  value="yes"
                                  label={`${detail.match.playerA} Won`}
                                />
                                <SegmentedControlItem
                                  value="no"
                                  label={`${detail.match.playerB} Won`}
                                />
                              </SegmentedControl>
                              <Button
                                label={submitLabel(
                                  `Resolve Winner: ${resolveSide === "yes" ? detail.match.playerA : detail.match.playerB}`,
                                )}
                                variant="primary"
                                isDisabled={isSubmitting}
                                onClick={() => void handleResolveWinner()}
                              />
                            </VStack>
                          ) : (
                            <Banner
                              status="info"
                              title="Awaiting Resolver decision"
                              description={`Only the designated Resolver (${verifiedResolver ? verifiedResolver.displayName : formatShortKey(resolverPubkey)}) can declare the Match winner.`}
                            />
                          )}

                          <Divider />

                          <VStack gap={2}>
                            <Heading level={3}>Permissionless Void & Refund Protection</Heading>
                            <Text type="supporting" color="secondary">
                              {actions.canVoid
                                ? "The Resolver missed the void grace window. Anyone can void this Rail now to unlock pro-rata refunds for all Opening Stakes."
                                : `If the Resolver does not resolve in time, permissionless Void & Refund unlocks in ${formatCountdown(actions.voidOpensAtTs, nowSecs)}.`}
                            </Text>
                            <Button
                              label={submitLabel("Void & Refund")}
                              variant="secondary"
                              isDisabled={!actions.canVoid || isSubmitting}
                              onClick={() => void handleVoidAndRefund()}
                            />
                          </VStack>
                        </VStack>
                      </Card>
                    ) : null}

                    {actions.phase === "awaiting-settlement" ? (
                      <Card>
                        <VStack gap={4}>
                          <Heading level={2}>Phase 4 · Settle Rail</Heading>
                          <Banner
                            status="success"
                            title={`Winner Declared: ${winnerLabel ?? "Resolved"}`}
                            description="Anyone can trigger Settle Rail to withdraw live trading liquidity and accrued trading fees back into escrow so Opening Stake winners can claim."
                          />
                          <Button
                            label={submitLabel("Settle Rail")}
                            variant="primary"
                            isDisabled={!actions.canSettle || isSubmitting}
                            onClick={() => void handleSettlePool()}
                          />
                        </VStack>
                      </Card>
                    ) : null}

                    {actions.phase === "settled" ||
                    actions.phase === "voided" ||
                    actions.canClaimOutcomeShares ? (
                      <Card>
                        <VStack gap={4}>
                          <Heading level={2}>Phase 4 · Claim Payout</Heading>

                          {actions.phase === "voided" ? (
                            <Banner
                              status="warning"
                              title="Rail Voided — Pro-Rata Refund Available"
                              description="All Opening Stake participants can claim a pro-rata refund from the Rail escrow."
                            />
                          ) : actions.phase === "settled" ? (
                            <Banner
                              status="success"
                              title={`Rail Settled · ${winnerLabel ?? "Winner"} Won`}
                              description={`Final Opening Stake payout: ${formatUsdc(detail.payoutPoolUsdc, networkConfig.usdcSymbol)}.`}
                            />
                          ) : null}

                          {actions.phase === "settled" || actions.phase === "voided" ? (
                            <VStack gap={2}>
                              <Text type="label" weight="semibold">
                                Opening Stake Claim
                              </Text>
                              {actions.canClaimOpeningStake ? (
                                <VStack gap={2}>
                                  <Text color="secondary">
                                    {actions.hasOpeningStakePayout
                                      ? `Estimated Opening Stake payout: ${formatUsdc(
                                          actions.openingStakeClaimEstimateUsdc,
                                          networkConfig.usdcSymbol,
                                        )}`
                                      : "Your Opening Stake was on the non-winning side ($0.00 payout). Close your position to reclaim account rent."}
                                  </Text>
                                  <Button
                                    label={submitLabel(
                                      actions.phase === "voided"
                                        ? "Claim Void Refund"
                                        : actions.hasOpeningStakePayout
                                          ? "Claim Opening Stake Payout"
                                          : "Close Position & Reclaim Rent",
                                    )}
                                    variant={actions.hasOpeningStakePayout ? "primary" : "secondary"}
                                    isDisabled={isSubmitting}
                                    onClick={() => void handleClaimOpeningStake()}
                                  />
                                </VStack>
                              ) : (
                                <Text type="supporting" color="secondary">
                                  No unclaimed Opening Stake position for your wallet.
                                </Text>
                              )}
                            </VStack>
                          ) : null}

                          {detail.marketPda ? (
                            <>
                              <Divider />
                              <VStack gap={2}>
                                <Text type="label" weight="semibold">
                                  Outcome Share Claim
                                </Text>
                                {actions.canClaimOutcomeShares ? (
                                  <VStack gap={2}>
                                    <Text color="secondary">
                                      Winning Outcome Shares redeemable 1:1:{" "}
                                      {formatUsdc(
                                        actions.winningOutcomeSharesUsdc,
                                        networkConfig.usdcSymbol,
                                      )}
                                    </Text>
                                    <Button
                                      label={submitLabel("Claim Outcome Share Payout")}
                                      variant="primary"
                                      isDisabled={isSubmitting}
                                      onClick={() => void handleClaimOutcomeShares()}
                                    />
                                  </VStack>
                                ) : (
                                  <Text type="supporting" color="secondary">
                                    No winning Outcome Shares to claim for your wallet.
                                  </Text>
                                )}
                              </VStack>
                            </>
                          ) : null}
                        </VStack>
                      </Card>
                    ) : null}
                    {/* User Locked Opening Stake Position Card */}
                    <Card>
                      <VStack gap={3}>
                        <HStack justify="between" align="center" wrap="wrap" gap={2}>
                          <Heading level={2}>Your Locked Opening Stake</Heading>
                          <Token
                            label={
                              detail.userYesStakeUsdc + detail.userNoStakeUsdc > 0
                                ? actions.phase === "settled" || actions.phase === "voided"
                                  ? actions.hasOpeningStakePayout
                                    ? "Claimable"
                                    : "Settled (No Payout)"
                                  : actions.phase === "refunding"
                                    ? "Refundable"
                                    : "Locked in Escrow"
                                : "No Position"
                            }
                            size="sm"
                            color={
                              detail.userYesStakeUsdc + detail.userNoStakeUsdc > 0
                                ? actions.phase === "settled" && !actions.hasOpeningStakePayout
                                  ? "gray"
                                  : "blue"
                                : "gray"
                            }
                          />
                        </HStack>

                        {detail.userYesStakeUsdc + detail.userNoStakeUsdc > 0 ? (
                          <VStack gap={2}>
                            <HStack justify="between" align="center">
                              <Text color="secondary">{detail.match.playerA}</Text>
                              <Text weight="semibold">
                                {formatUsdc(detail.userYesStakeUsdc, networkConfig.usdcSymbol)}
                              </Text>
                            </HStack>
                            <HStack justify="between" align="center">
                              <Text color="secondary">{detail.match.playerB}</Text>
                              <Text weight="semibold">
                                {formatUsdc(detail.userNoStakeUsdc, networkConfig.usdcSymbol)}
                              </Text>
                            </HStack>
                            <Divider />
                            <HStack justify="between" align="center">
                              <Text weight="semibold">Total Locked</Text>
                              <Text weight="bold">
                                {formatUsdc(
                                  detail.userYesStakeUsdc + detail.userNoStakeUsdc,
                                  networkConfig.usdcSymbol,
                                )}
                              </Text>
                            </HStack>
                            <Text type="supporting" color="secondary">
                              Locked in escrow until settlement — earns a pro-rata share of live
                              trading fees.
                            </Text>
                          </VStack>
                        ) : (
                          <Text color="secondary">
                            You have no Opening Stake locked on this Rail.
                          </Text>
                        )}
                      </VStack>
                    </Card>

                    {/* Tradeable Outcome Shares Card (separate from Locked Opening Stakes) */}
                    {detail.vault.launched && shareValuation ? (
                      <Card>
                        <VStack gap={3}>
                          <HStack justify="between" align="center" wrap="wrap" gap={2}>
                            <Heading level={2}>Tradeable Outcome Shares</Heading>
                            <Token
                              label={
                                actions.phase === "live-trading"
                                  ? "Live Tradeable"
                                  : detail.market?.resolved
                                    ? "Resolved"
                                    : "Trading Closed"
                              }
                              size="sm"
                              color={actions.phase === "live-trading" ? "green" : "gray"}
                            />
                          </HStack>

                          <VStack gap={2}>
                            <HStack justify="between" align="center">
                              <VStack gap={0.5}>
                                <Text color="secondary">{detail.match.playerA} Shares</Text>
                                <Text type="supporting" color="secondary">
                                  Est. cash-out:{" "}
                                  {formatUsdc(
                                    shareValuation.yesCashOutUsdc,
                                    networkConfig.usdcSymbol,
                                  )}
                                </Text>
                              </VStack>
                              <Text weight="semibold">
                                {detail.userYesSharesUsdc.toFixed(2)}
                              </Text>
                            </HStack>

                            <HStack justify="between" align="center">
                              <VStack gap={0.5}>
                                <Text color="secondary">{detail.match.playerB} Shares</Text>
                                <Text type="supporting" color="secondary">
                                  Est. cash-out:{" "}
                                  {formatUsdc(
                                    shareValuation.noCashOutUsdc,
                                    networkConfig.usdcSymbol,
                                  )}
                                </Text>
                              </VStack>
                              <Text weight="semibold">
                                {detail.userNoSharesUsdc.toFixed(2)}
                              </Text>
                            </HStack>

                            <Divider />

                            <HStack justify="between" align="center">
                              <Text weight="semibold">Est. Cash-Out Value</Text>
                              <Text weight="bold">
                                {formatUsdc(
                                  shareValuation.totalCashOutUsdc,
                                  networkConfig.usdcSymbol,
                                )}
                              </Text>
                            </HStack>

                            {shareValuation.canRedeemPairs ? (
                              <Text type="supporting" color="secondary">
                                {shareValuation.redeemablePairs.toFixed(2)} paired shares can be
                                redeemed 1:1 for{" "}
                                {formatUsdc(
                                  shareValuation.redeemablePairs,
                                  networkConfig.usdcSymbol,
                                )}{" "}
                                at 0% fee.
                              </Text>
                            ) : null}

                            <Text type="supporting" color="secondary">
                              Separate from your locked Opening Stake — buy, cash out, or flip
                              sides at 0% fee while Live Trading is active.
                            </Text>
                          </VStack>
                        </VStack>
                      </Card>
                    ) : null}

                    {/* Rail Escrow Details */}
                    <Card>
                      <VStack gap={2}>
                        <Heading level={3}>Rail Escrow Details</Heading>
                        <HStack justify="between" align="center">
                          <Text type="supporting" color="secondary">
                            Rail Escrow Address
                          </Text>
                          <Text type="code">{formatShortKey(detail.pda)}</Text>
                        </HStack>
                        <HStack justify="between" align="center">
                          <Text type="supporting" color="secondary">
                            Creator
                          </Text>
                          <Text type="code">
                            {formatShortKey(detail.vault.authority.toBase58())}
                          </Text>
                        </HStack>
                        <HStack justify="between" align="center">
                          <Text type="supporting" color="secondary">
                            Resolver
                          </Text>
                          <Text type="code">
                            {verifiedResolver
                              ? verifiedResolver.displayName
                              : formatShortKey(resolverPubkey)}
                          </Text>
                        </HStack>
                        <HStack justify="between" align="center">
                          <Text type="supporting" color="secondary">
                            Void Grace Window
                          </Text>
                          <Text type="supporting">
                            {Math.round(detail.vault.voidGraceSecs.toNumber() / 60)} min
                          </Text>
                        </HStack>
                        <HStack justify="between" align="center">
                          <Text type="supporting" color="secondary">
                            Access
                          </Text>
                          <Text type="supporting">
                            {detail.allowlist.length > 0
                              ? `Allowlist (${detail.allowlist.length} wallets)`
                              : "Open to all spectators"}
                          </Text>
                        </HStack>
                      </VStack>
                    </Card>
                  </VStack>
                </Grid>
              </VStack>
            )}
          </VStack>
        </LayoutContent>
      }
    />
  );
}
