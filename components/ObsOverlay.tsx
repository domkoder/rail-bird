"use client";

import "@/lib/polyfills";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import QRCode from "qrcode";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Divider } from "@astryxdesign/core/Divider";
import { Spinner } from "@astryxdesign/core/Spinner";
import {
  fetchSingleRailEnrichment,
  type SingleRailEnrichmentPayload,
} from "@/lib/enrichment";
import {
  OVERLAY_POLL_INTERVAL_MS,
  deriveOverlayViewModel,
} from "@/lib/obs-overlay";
import { fetchRailDetail, type LoadedRailDetail } from "@/lib/rail-detail";
import { createReadOnlyClient, type NetworkId } from "@/lib/solana-config";

const emptySubscribe = () => () => {};

function tokenColorForTone(
  tone: "positive" | "warning" | "negative" | "neutral",
): "green" | "orange" | "red" | "gray" {
  if (tone === "positive") return "green";
  if (tone === "warning") return "orange";
  if (tone === "negative") return "red";
  return "gray";
}

interface OverlayFetchState {
  detail: LoadedRailDetail | null;
  enrichment: SingleRailEnrichmentPayload | null;
  hasLoaded: boolean;
  notFound: boolean;
  error: string | null;
}

export function ObsOverlay({
  pda,
  network = "devnet",
  pollIntervalMs = OVERLAY_POLL_INTERVAL_MS,
}: {
  pda: string;
  network?: NetworkId;
  pollIntervalMs?: number;
}) {
  const origin = useSyncExternalStore(
    emptySubscribe,
    () => window.location.origin,
    () => "https://railbird.app",
  );

  const [state, setState] = useState<OverlayFetchState>({
    detail: null,
    enrichment: null,
    hasLoaded: false,
    notFound: false,
    error: null,
  });
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    const client = createReadOnlyClient(network);

    async function loadSnapshot() {
      if (inFlight) return;
      inFlight = true;
      try {
        const [detail, enrichment] = await Promise.all([
          fetchRailDetail(client, pda, null),
          fetchSingleRailEnrichment(network, pda),
        ]);
        if (cancelled) return;
        if (!detail) {
          setState({
            detail: null,
            enrichment,
            hasLoaded: true,
            notFound: true,
            error: null,
          });
          return;
        }
        setState({
          detail,
          enrichment,
          hasLoaded: true,
          notFound: false,
          error: null,
        });
      } catch (err) {
        if (cancelled) return;
        setState((prev) => {
          // Keep showing the last good snapshot on transient poll errors
          if (prev.detail) return prev;
          return {
            detail: null,
            enrichment: null,
            hasLoaded: true,
            notFound: false,
            error: err instanceof Error ? err.message : "Unable to load Rail.",
          };
        });
      } finally {
        inFlight = false;
      }
    }

    void loadSnapshot();
    const timer = setInterval(() => {
      void loadSnapshot();
    }, pollIntervalMs);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [network, pda, pollIntervalMs]);

  const vm = useMemo(() => {
    if (!state.detail) return null;
    return deriveOverlayViewModel({
      detail: state.detail,
      enrichment: state.enrichment,
      network,
      origin,
    });
  }, [network, origin, state.detail, state.enrichment]);

  useEffect(() => {
    if (!vm?.railUrl) return;
    let cancelled = false;
    void QRCode.toDataURL(vm.railUrl, {
      width: 120,
      margin: 1,
      errorCorrectionLevel: "M",
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [vm?.railUrl]);

  if (!state.hasLoaded) {
    return (
      <VStack padding={4} align="start">
        <Card padding={4} elevation="high" maxWidth={680} width="100%">
          <HStack gap={2} align="center">
            <Spinner size="sm" />
            <Text type="supporting" color="secondary">
              Loading live RailBird odds…
            </Text>
          </HStack>
        </Card>
      </VStack>
    );
  }

  if (state.notFound || state.error || !vm) {
    return (
      <VStack padding={4} align="start">
        <Card padding={4} elevation="high" maxWidth={680} width="100%">
          <VStack gap={1}>
            <Heading level={3}>RailBird Overlay</Heading>
            <Text type="supporting" color="secondary">
              {state.error || "Rail not found on-chain."}
            </Text>
          </VStack>
        </Card>
      </VStack>
    );
  }

  return (
    <VStack padding={4} align="start">
      <Card padding={4} elevation="high" maxWidth={720} width="100%">
        <HStack gap={4} align="center" justify="between">
          <VStack gap={3} width="100%">
            {/* Header tokens + Matchup title */}
            <VStack gap={1.5}>
              <HStack gap={1.5} align="center" wrap="wrap">
                <Token label="RailBird" size="sm" color="blue" />
                <Token label={vm.discipline} size="sm" color="gray" />
                <Token label={vm.raceLabel} size="sm" color="gray" />
                <Token
                  label={vm.status.label}
                  size="sm"
                  color={tokenColorForTone(vm.status.tone)}
                />
                {vm.verifiedResolver ? (
                  <Token
                    label={`Verified Resolver · ${vm.verifiedResolver.displayName}`}
                    size="sm"
                    color="green"
                  />
                ) : null}
              </HStack>
              <Heading level={2}>{vm.title}</Heading>
            </VStack>

            {/* Live Frame Score (when present in Supabase metadata) */}
            {vm.liveScore ? (
              <HStack justify="between" align="center" wrap="wrap" gap={2}>
                <HStack gap={2} align="center">
                  <Text type="label" weight="semibold">
                    Frame Score
                  </Text>
                  <Token label={vm.liveScore.summary} size="sm" color="purple" />
                </HStack>
                {vm.liveScore.frameNote ? (
                  <Text type="supporting" color="secondary">
                    {vm.liveScore.frameNote}
                  </Text>
                ) : null}
              </HStack>
            ) : null}

            {/* Real-time pm-AMM Odds Bar */}
            <VStack gap={1.5}>
              <HStack justify="between" align="center" gap={2}>
                <HStack gap={1.5} align="center">
                  <Text type="label" weight="semibold">
                    {vm.playerA}
                  </Text>
                  <Text weight="bold">{vm.yesPct}%</Text>
                </HStack>
                <Text type="supporting" color="secondary">
                  {vm.oddsSourceLabel}
                </Text>
                <HStack gap={1.5} align="center">
                  <Text weight="bold">{vm.noPct}%</Text>
                  <Text type="label" weight="semibold">
                    {vm.playerB}
                  </Text>
                </HStack>
              </HStack>

              <ProgressBar
                label={`Live odds for ${vm.playerA} vs ${vm.playerB}`}
                isLabelHidden
                value={vm.yesPct}
                max={100}
                variant="accent"
              />
            </VStack>

            <Divider />

            {/* Escrowed Pot Footer */}
            <HStack justify="between" align="center" wrap="wrap" gap={2}>
              <HStack gap={1.5} align="center">
                <Text type="supporting" color="secondary">
                  Total Escrowed Pot
                </Text>
                <Text type="label" weight="semibold">
                  {vm.formattedPot}
                </Text>
              </HStack>
              <Text type="supporting" color="secondary">
                {network === "mainnet" ? "Live Mode" : "Practice Mode"}
              </Text>
            </HStack>
          </VStack>

          {/* Scannable QR Code -> /rail/[pda] */}
          <VStack gap={1.5} align="center">
            {qrDataUrl ? (
              <Image
                src={qrDataUrl}
                alt={`Scan to trade ${vm.title} on RailBird`}
                width={96}
                height={96}
                unoptimized
              />
            ) : (
              <Spinner size="sm" />
            )}
            <Text type="supporting" color="secondary">
              Scan to trade
            </Text>
          </VStack>
        </HStack>
      </Card>
    </VStack>
  );
}
