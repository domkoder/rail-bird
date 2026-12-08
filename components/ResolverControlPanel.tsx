"use client";

import { useState } from "react";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Banner } from "@astryxdesign/core/Banner";
import { Divider } from "@astryxdesign/core/Divider";
import {
  submitSignedRailMetadata,
  type RailMetadata,
} from "@/lib/enrichment";
import { validateFrameScores } from "@/lib/fair-odds";
import type { NetworkId } from "@/lib/network-constants";
import { validateRailTitle, validateStreamUrl, validateVenue } from "@/lib/rail-presets";

export function ResolverControlPanel({
  pda,
  network,
  signer,
  signMessage,
  playerA,
  playerB,
  defaultRaceTarget,
  metadata,
  onMetadataSaved,
}: {
  pda: string;
  network: NetworkId;
  signer: string;
  signMessage: ((message: Uint8Array) => Promise<Uint8Array>) | null;
  playerA: string;
  playerB: string;
  defaultRaceTarget: number | null;
  metadata: RailMetadata | null;
  onMetadataSaved: (next: RailMetadata) => void;
}) {
  const [scoreA, setScoreA] = useState<number>(metadata?.scoreA ?? 0);
  const [scoreB, setScoreB] = useState<number>(metadata?.scoreB ?? 0);
  const [raceTargetInput, setRaceTargetInput] = useState<string>(
    String(metadata?.raceTarget ?? defaultRaceTarget ?? 10),
  );
  const [railTitleInput, setRailTitleInput] = useState<string>(metadata?.title ?? "");
  const [frameNoteInput, setFrameNoteInput] = useState<string>(metadata?.frameNote ?? "");
  const [streamUrlInput, setStreamUrlInput] = useState<string>(metadata?.streamUrl ?? "");
  const [venueInput, setVenueInput] = useState<string>(metadata?.venue ?? "");
  const [isSaving, setIsSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const raceTargetResult:
    | { ok: true; value: number | null }
    | { ok: false; error: string } = (() => {
    const trimmed = raceTargetInput.trim();
    if (!trimmed) return { ok: true, value: null };
    const n = Number(trimmed);
    if (!Number.isInteger(n) || n < 1 || n > 999) {
      return { ok: false, error: "Race target must be a whole number between 1 and 999." };
    }
    return { ok: true, value: n };
  })();

  async function persistUpdate(next: {
    nextScoreA: number;
    nextScoreB: number;
    successText: string;
  }) {
    setErrorMsg(null);
    setStatusMsg(null);

    if (!signMessage) {
      setErrorMsg("Connect your Resolver wallet to sign scoreboard and stream updates.");
      return;
    }

    if (!raceTargetResult.ok) {
      setErrorMsg(raceTargetResult.error);
      return;
    }

    const scoreCheck = validateFrameScores(
      next.nextScoreA,
      next.nextScoreB,
      raceTargetResult.value,
    );
    if (!scoreCheck.ok) {
      setErrorMsg(scoreCheck.error);
      return;
    }

    const titleCheck = validateRailTitle(railTitleInput);
    if (!titleCheck.ok) {
      setErrorMsg(titleCheck.error);
      return;
    }

    const streamCheck = validateStreamUrl(streamUrlInput);
    if (!streamCheck.ok) {
      setErrorMsg(streamCheck.error);
      return;
    }

    const venueCheck = validateVenue(venueInput);
    if (!venueCheck.ok) {
      setErrorMsg(venueCheck.error);
      return;
    }

    setIsSaving(true);
    try {
      const result = await submitSignedRailMetadata({
        pda,
        network,
        signer,
        signMessage,
        title: titleCheck.title,
        streamUrl: streamCheck.url,
        venue: venueCheck.venue,
        scoreA: next.nextScoreA,
        scoreB: next.nextScoreB,
        raceTarget: raceTargetResult.value,
        frameNote: frameNoteInput.trim() || null,
      });

      if (!result.ok) {
        setErrorMsg(result.error ?? "Failed to update Rail metadata.");
        return;
      }

      setScoreA(next.nextScoreA);
      setScoreB(next.nextScoreB);

      const resolvedMetadata: RailMetadata = result.metadata ?? {
        betVaultPda: pda,
        network,
        title: titleCheck.title,
        streamUrl: streamCheck.url,
        venue: venueCheck.venue,
        scoreA: next.nextScoreA,
        scoreB: next.nextScoreB,
        raceTarget: raceTargetResult.value,
        frameNote: frameNoteInput.trim() || null,
        createdAt: metadata?.createdAt ?? new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        updatedBy: signer,
      };
      onMetadataSaved(resolvedMetadata);
      setStatusMsg(next.successText);
    } finally {
      setIsSaving(false);
    }
  }

  function handleBumpScore(side: "a" | "b", delta: 1 | -1) {
    const nextA = side === "a" ? Math.max(0, scoreA + delta) : scoreA;
    const nextB = side === "b" ? Math.max(0, scoreB + delta) : scoreB;
    const label = side === "a" ? playerA : playerB;
    const dir = delta > 0 ? "+1" : "-1";
    void persistUpdate({
      nextScoreA: nextA,
      nextScoreB: nextB,
      successText: `Updated frame score (${dir} ${label}): ${nextA}–${nextB}.`,
    });
  }

  const maxTarget =
    raceTargetResult.ok && raceTargetResult.value !== null ? raceTargetResult.value : 999;

  return (
    <Card>
      <VStack gap={4}>
        <HStack justify="between" align="center" wrap="wrap" gap={2}>
          <Heading level={2}>Resolver Control Panel</Heading>
          <Token label="Verified by Resolver Signature" size="sm" color="purple" />
        </HStack>

        <Text type="supporting" color="secondary">
          Updates are cryptographically signed by your Resolver wallet and verified server-side
          against the on-chain Rail account.
        </Text>

        {!signMessage ? (
          <Banner
            status="warning"
            title="Wallet message signing unavailable"
            description="Connect a wallet that supports Solana message signing to update the live scoreboard or stream URL."
          />
        ) : null}

        {statusMsg ? <Banner status="success" title={statusMsg} /> : null}
        {errorMsg ? (
          <Banner status="error" title="Update rejected" description={errorMsg} />
        ) : null}

        {/* One-Click Frame Score Controls */}
        <VStack gap={2}>
          <Text type="label" weight="semibold">
            One-Click Frame Score
          </Text>

          <HStack justify="between" align="center" wrap="wrap" gap={2}>
            <HStack gap={2} align="center">
              <Text weight="semibold">{playerA}</Text>
              <Token label={String(scoreA)} size="sm" color="blue" />
            </HStack>
            <HStack gap={2} align="center">
              <Button
                label="-1"
                variant="secondary"
                size="sm"
                isDisabled={isSaving || !signMessage || scoreA <= 0}
                onClick={() => handleBumpScore("a", -1)}
              />
              <Button
                label={`+1 ${playerA}`}
                variant="primary"
                size="sm"
                isDisabled={
                  isSaving ||
                  !signMessage ||
                  scoreA >= maxTarget ||
                  (scoreA + 1 === maxTarget && scoreB === maxTarget)
                }
                onClick={() => handleBumpScore("a", 1)}
              />
            </HStack>
          </HStack>

          <HStack justify="between" align="center" wrap="wrap" gap={2}>
            <HStack gap={2} align="center">
              <Text weight="semibold">{playerB}</Text>
              <Token label={String(scoreB)} size="sm" color="orange" />
            </HStack>
            <HStack gap={2} align="center">
              <Button
                label="-1"
                variant="secondary"
                size="sm"
                isDisabled={isSaving || !signMessage || scoreB <= 0}
                onClick={() => handleBumpScore("b", -1)}
              />
              <Button
                label={`+1 ${playerB}`}
                variant="primary"
                size="sm"
                isDisabled={
                  isSaving ||
                  !signMessage ||
                  scoreB >= maxTarget ||
                  (scoreB + 1 === maxTarget && scoreA === maxTarget)
                }
                onClick={() => handleBumpScore("b", 1)}
              />
            </HStack>
          </HStack>
        </VStack>

        <Divider />

        {/* Rail Title, Stream URL, Race Target, Venue & Frame Note */}
        <VStack gap={3}>
          <TextInput
            label="Rail Title (Tournament / Round)"
            isOptional
            value={railTitleInput}
            onChange={setRailTitleInput}
            placeholder="e.g. Quarter-Final · Phoenix Open 2026"
          />

          <TextInput
            label="Livestream URL (YouTube or Twitch)"
            value={streamUrlInput}
            onChange={setStreamUrlInput}
            placeholder="https://www.youtube.com/watch?v=... or https://www.twitch.tv/..."
          />

          <HStack gap={3} wrap="wrap">
            <TextInput
              label="Race Target (Frames to Win)"
              value={raceTargetInput}
              onChange={setRaceTargetInput}
              placeholder="10"
            />
            <TextInput
              label="Venue (Optional)"
              value={venueInput}
              onChange={setVenueInput}
              placeholder="York Barbican"
            />
          </HStack>

          <TextInput
            label="Frame Note (Optional)"
            value={frameNoteInput}
            onChange={setFrameNoteInput}
            placeholder="e.g. Frame 15 · Mid-session interval"
          />

          <Button
            label={isSaving ? "Signing & Saving…" : "Save Stream & Scoreboard"}
            variant="secondary"
            isDisabled={isSaving || !signMessage}
            onClick={() =>
              void persistUpdate({
                nextScoreA: scoreA,
                nextScoreB: scoreB,
                successText: "Watch-party stream & scoreboard saved.",
              })
            }
          />
        </VStack>
      </VStack>
    </Card>
  );
}
