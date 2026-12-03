"use client";

import { Layout, LayoutContent, LayoutHeader } from "@astryxdesign/core/Layout";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { Button } from "@astryxdesign/core/Button";
import { AppShellNav } from "./AppShellNav";
import { useRailBird } from "./RailBirdProvider";

export function RailPageStub({ pda }: { pda: string }) {
  const { networkConfig, isPracticeMode } = useRailBird();

  return (
    <Layout
      contentWidth={1080}
      header={
        <LayoutHeader>
          <AppShellNav />
        </LayoutHeader>
      }
      content={
        <LayoutContent role="main" padding={6}>
          <VStack gap={6}>
            <HStack gap={3} align="center" justify="between" wrap="wrap">
              <VStack gap={1}>
                <HStack gap={2} align="center" wrap="wrap">
                  <Heading level={1}>Rail Terminal</Heading>
                  <Token
                    label={`${networkConfig.clusterLabel} · ${networkConfig.usdcSymbol}`}
                    size="sm"
                    color={isPracticeMode ? "blue" : "orange"}
                  />
                </HStack>
                <Text type="supporting" color="secondary">
                  Rail PDA: {pda}
                </Text>
              </VStack>
              <Button label="Back to Main Board" variant="secondary" href="/" />
            </HStack>

            <Card>
              <VStack gap={2}>
                <Heading level={2}>Rail Confirmed On-Chain</Heading>
                <Text color="secondary">
                  This Rail is live on Solana {networkConfig.clusterLabel}. Opening Stakes,
                  Launch, Live Trading, and Settlement controls are being wired in #5–#7.
                </Text>
              </VStack>
            </Card>
          </VStack>
        </LayoutContent>
      }
    />
  );
}
