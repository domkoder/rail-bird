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
import { TextInput } from "@astryxdesign/core/TextInput";
import { Banner } from "@astryxdesign/core/Banner";
import { buildRailShareLinks, type SolscanCluster } from "@/lib/rail-lifecycle";

const emptySubscribe = () => () => {};

async function copyTextWithFallback(value: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fall through to execCommand fallback (e.g. non-HTTPS origin or popover focus trap)
    }
  }

  if (typeof document !== "undefined") {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = value;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.top = "-9999px";
      textarea.style.left = "-9999px";
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const copied = document.execCommand("copy");
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  }

  return false;
}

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
  const [copyError, setCopyError] = useState<string | null>(null);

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
    setCopyError(null);
    const ok = await copyTextWithFallback(value);
    if (ok) {
      setCopiedField(field);
      setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 2000);
    } else {
      setCopyError("Clipboard access was blocked. Select and copy the URL directly above.");
    }
  }

  return (
    <Popover
      label="Share & QR"
      isOpen={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);
        if (!open) {
          setCopyError(null);
          setCopiedField(null);
        }
      }}
      placement="below"
      alignment="end"
      presentation="adaptive"
      width="min(380px, calc(100vw - 32px))"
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

          <VStack gap={3}>
            <VStack gap={1.5}>
              <TextInput
                label="Rail Link"
                value={links.railUrl}
                onChange={() => undefined}
                isReadOnly
              />
              <HStack justify="end">
                <Button
                  label={copiedField === "rail" ? "Copied!" : "Copy Rail Link"}
                  variant={copiedField === "rail" ? "primary" : "secondary"}
                  size="sm"
                  onClick={() => void handleCopy("rail", links.railUrl)}
                />
              </HStack>
            </VStack>

            <VStack gap={1.5}>
              <TextInput
                label="OBS Overlay URL"
                value={links.overlayUrl}
                onChange={() => undefined}
                isReadOnly
              />
              <HStack justify="end">
                <Button
                  label={copiedField === "overlay" ? "Copied!" : "Copy Overlay URL"}
                  variant={copiedField === "overlay" ? "primary" : "secondary"}
                  size="sm"
                  onClick={() => void handleCopy("overlay", links.overlayUrl)}
                />
              </HStack>
            </VStack>

            {copyError ? <Banner status="warning" title={copyError} /> : null}
          </VStack>

          <Divider />

          <HStack justify="between" align="center" wrap="wrap" gap={2}>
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
