"use client";

import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Link } from "@astryxdesign/core/Link";
import { useRailBird } from "./RailBirdProvider";
import { DOCS_CONTEXTUAL_LINKS } from "@/lib/docs-anchors";
import { LIVE_MODE_MAX_STAKE_USDC } from "@/lib/rail-lifecycle";

export function LiveModeDisclosureBanner() {
  const { isPracticeMode, isWalletConnected, openWalletPicker } = useRailBird();

  if (isPracticeMode) return null;

  return (
    <Banner
      status="warning"
      title={`Live Mode — Unaudited Software ($${LIVE_MODE_MAX_STAKE_USDC} USDC Cap)`}
      description={`Experimental, unaudited software using Live Mode USDC. Opening Stakes and Live Trade buys are capped at $${LIVE_MODE_MAX_STAKE_USDC} USDC per action before any wallet signature prompt. Switch back to Practice Mode anytime for risk-free play money.`}
      endContent={
        <HStack gap={3} align="center" wrap="wrap">
          <Link href={DOCS_CONTEXTUAL_LINKS.liveModeBanner.href} type="supporting">
            {DOCS_CONTEXTUAL_LINKS.liveModeBanner.label}
          </Link>
          {!isWalletConnected ? (
            <Button
              label="Connect Wallet"
              variant="primary"
              size="sm"
              onClick={openWalletPicker}
            />
          ) : null}
        </HStack>
      }
    />
  );
}
