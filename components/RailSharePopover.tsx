"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import QRCode from "qrcode";
import { Popover } from "@astryxdesign/core/Popover";
import { Button } from "@astryxdesign/core/Button";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Divider } from "@astryxdesign/core/Divider";
import { Spinner } from "@astryxdesign/core/Spinner";
import { buildRailShareLinks, type SolscanCluster } from "@/lib/rail-lifecycle";

const emptySubscribe = () => () => {};

export function RailSharePopover({
  pda,
  cluster,
}: {
  pda: string;
  cluster: SolscanCluster;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const origin = useSyncExternalStore(
    emptySubscribe,
    () => window.location.origin,
    () => "https://railbird.app",
  );
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<"rail" | "overlay" | null>(null);

  const links = useMemo(
    () => buildRailShareLinks({ origin, pda, cluster }),
    [origin, pda, cluster],
  );

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    void QRCode.toDataURL(links.railUrl, {
      width: 180,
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
  }, [isOpen, links.railUrl]);

  async function handleCopy(field: "rail" | "overlay", value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 2000);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  }

  return (
    <Popover
      label="Share & QR"
      isOpen={isOpen}
      onOpenChange={setIsOpen}
      placement="below"
      alignment="end"
      width={340}
      padding={4}
      content={
        <VStack gap={3}>
          <VStack gap={1}>
            <Heading level={3}>Share this Rail</Heading>
            <Text type="supporting" color="secondary">
              Scan at the table or share links with watch-party spectators.
            </Text>
          </VStack>

          <HStack justify="center" align="center" padding={2}>
            {qrDataUrl ? (
              <Image
                src={qrDataUrl}
                alt={`QR code for Rail ${pda}`}
                width={180}
                height={180}
                unoptimized
              />
            ) : (
              <Spinner size="sm" />
            )}
          </HStack>

          <Divider />

          <VStack gap={2}>
            <HStack justify="between" align="center" gap={2}>
              <VStack gap={0.5}>
                <Text type="label" weight="semibold">
                  Rail Link
                </Text>
                <Text type="code" color="secondary" maxLines={1}>
                  {links.railUrl}
                </Text>
              </VStack>
              <Button
                label={copiedField === "rail" ? "Copied" : "Copy Rail Link"}
                variant="secondary"
                size="sm"
                onClick={() => void handleCopy("rail", links.railUrl)}
              />
            </HStack>

            <HStack justify="between" align="center" gap={2}>
              <VStack gap={0.5}>
                <Text type="label" weight="semibold">
                  OBS Overlay URL
                </Text>
                <Text type="code" color="secondary" maxLines={1}>
                  {links.overlayUrl}
                </Text>
              </VStack>
              <Button
                label={copiedField === "overlay" ? "Copied" : "Copy Overlay URL"}
                variant="secondary"
                size="sm"
                onClick={() => void handleCopy("overlay", links.overlayUrl)}
              />
            </HStack>
          </VStack>

          <Divider />

          <HStack justify="between" align="center">
            <Text type="supporting" color="secondary">
              On-chain Escrow
            </Text>
            <Link href={links.solscanUrl} isExternalLink>
              View on Solscan
            </Link>
          </HStack>
        </VStack>
      }
    >
      <Button label="Share & QR" variant="secondary" />
    </Popover>
  );
}
