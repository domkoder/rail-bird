"use client";

import { useMemo, useSyncExternalStore } from "react";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { Link } from "@astryxdesign/core/Link";
import { parseStreamEmbed } from "@/lib/stream-embed";

const emptySubscribe = () => () => {};

export function StreamEmbedCard({
  streamUrl,
  matchTitle,
  venue,
}: {
  streamUrl: string | null | undefined;
  matchTitle: string;
  venue?: string | null;
}) {
  const hostname = useSyncExternalStore(
    emptySubscribe,
    () => window.location.hostname,
    () => "localhost",
  );

  const embed = useMemo(
    () => parseStreamEmbed(streamUrl, hostname),
    [streamUrl, hostname],
  );

  if (!embed) return null;

  return (
    <Card>
      <VStack gap={3}>
        <HStack justify="between" align="center" wrap="wrap" gap={2}>
          <HStack gap={2} align="center" wrap="wrap">
            <Heading level={2}>Live Broadcast</Heading>
            <Token
              label={embed.label}
              size="sm"
              color={embed.provider === "youtube" ? "red" : "purple"}
            />
            {venue ? (
              <Text type="supporting" color="secondary">
                {venue}
              </Text>
            ) : null}
          </HStack>
          <Link href={embed.originalUrl} isExternalLink>
            Open on {embed.label}
          </Link>
        </HStack>

        <iframe
          src={embed.embedUrl}
          title={`Live stream for ${matchTitle}`}
          className="w-full aspect-video rounded-md border-0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </VStack>
    </Card>
  );
}
