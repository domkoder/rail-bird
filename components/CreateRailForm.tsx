"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { PublicKey } from "@solana/web3.js";
import { mapAnchorError } from "@pm-amm/sdk";
import { ed25519 } from "@noble/curves/ed25519";
import bs58 from "bs58";
import { Layout, LayoutContent, LayoutHeader } from "@astryxdesign/core/Layout";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Grid } from "@astryxdesign/core/Grid";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Selector } from "@astryxdesign/core/Selector";
import { Switch } from "@astryxdesign/core/Switch";
import { Banner } from "@astryxdesign/core/Banner";
import { Divider } from "@astryxdesign/core/Divider";
import { AppShellNav } from "./AppShellNav";
import { useRailBird } from "./RailBirdProvider";
import { createBurnerSigningClient } from "@/lib/solana-config";
import { PRACTICE_TOPUP_TARGET_SOL } from "@/lib/network-constants";
import { DISCIPLINES, previewRailBirdName, type Discipline } from "@/lib/match-format";
import {
  getRailPreset,
  RACE_OPTIONS,
  RAIL_PRESETS,
  resolveRailCreationParams,
  validateRailTitle,
  validateStreamUrl,
  validateVenue,
  type RailPresetId,
} from "@/lib/rail-presets";
import { buildRailMetadataSignMessage } from "@/lib/metadata-signing";

function parsePositiveNumberInput(raw: string, label: string): number {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error(`${label} is required when Advanced overrides are enabled.`);
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error(`${label} must be a positive number.`);
  }
  return num;
}

export function CreateRailForm() {
  const router = useRouter();
  const {
    network,
    networkConfig,
    isPracticeMode,
    burnerKeypair,
    publicKey,
    balances,
    refreshBalances,
  } = useRailBird();

  const initialPreset = getRailPreset("quick-hall");

  const [presetId, setPresetId] = useState<RailPresetId>("quick-hall");
  const [playerA, setPlayerA] = useState("Ronnie O'Sullivan");
  const [playerB, setPlayerB] = useState("Judd Trump");
  const [discipline, setDiscipline] = useState<Discipline>(initialPreset.defaultDiscipline);
  const [race, setRace] = useState<string>(initialPreset.defaultRace);

  const [railTitle, setRailTitle] = useState("");
  const [streamUrl, setStreamUrl] = useState("");
  const [venue, setVenue] = useState("");

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [minTotalInput, setMinTotalInput] = useState(String(initialPreset.minTotal));
  const [lpPctInput, setLpPctInput] = useState(String(initialPreset.lpPct));
  const [commitMinsInput, setCommitMinsInput] = useState(String(initialPreset.commitMins));
  const [matchMinsInput, setMatchMinsInput] = useState(String(initialPreset.matchMins));
  const [voidGraceMinsInput, setVoidGraceMinsInput] = useState(
    String(initialPreset.voidGraceMinsDevnet),
  );
  const [resolverInput, setResolverInput] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [progressMessage, setProgressMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const selectedPreset = useMemo(() => getRailPreset(presetId), [presetId]);

  const namePreview = useMemo(
    () => previewRailBirdName({ discipline, race, playerA, playerB }),
    [discipline, race, playerA, playerB],
  );

  const titleValidation = useMemo(() => validateRailTitle(railTitle), [railTitle]);
  const streamValidation = useMemo(() => validateStreamUrl(streamUrl), [streamUrl]);
  const venueValidation = useMemo(() => validateVenue(venue), [venue]);

  const disciplineOptions = useMemo(
    () => DISCIPLINES.map((d) => ({ value: d, label: d })),
    [],
  );

  const raceOptions = useMemo(
    () => RACE_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label })),
    [],
  );

  function handleSelectPreset(nextId: RailPresetId) {
    const preset = getRailPreset(nextId);
    setPresetId(nextId);
    setDiscipline(preset.defaultDiscipline);
    setRace(preset.defaultRace);
    setMinTotalInput(String(preset.minTotal));
    setLpPctInput(String(preset.lpPct));
    setCommitMinsInput(String(preset.commitMins));
    setMatchMinsInput(String(preset.matchMins));
    setVoidGraceMinsInput(
      String(network === "devnet" ? preset.voidGraceMinsDevnet : preset.voidGraceMinsMainnet),
    );
  }

  async function handleSubmit() {
    setErrorMessage(null);
    setProgressMessage(null);

    if (!isPracticeMode || !burnerKeypair || !publicKey) {
      setErrorMessage(
        isPracticeMode
          ? "Practice Mode burner wallet is still initializing. Wait a moment and retry."
          : "Live Mode wallet signing is coming in #8. Switch to Practice Mode to create a Rail on Devnet.",
      );
      return;
    }

    if (!namePreview.isValid) {
      setErrorMessage(namePreview.error ?? "Fix the Match title before submitting.");
      return;
    }

    if (!titleValidation.ok) {
      setErrorMessage(titleValidation.error);
      return;
    }

    if (!streamValidation.ok) {
      setErrorMessage(streamValidation.error);
      return;
    }

    if (!venueValidation.ok) {
      setErrorMessage(venueValidation.error);
      return;
    }

    let resolvedParams;
    try {
      const overrides = showAdvanced
        ? {
            minTotal: parsePositiveNumberInput(minTotalInput, "Minimum Pot"),
            lpPct: parsePositiveNumberInput(lpPctInput, "AMM Liquidity Slice (%)"),
            commitMins: parsePositiveNumberInput(commitMinsInput, "Opening Stakes Window"),
            matchMins: parsePositiveNumberInput(matchMinsInput, "Live Match Window"),
            voidGraceMins: parsePositiveNumberInput(voidGraceMinsInput, "Void Grace Window"),
            resolver: resolverInput.trim() || undefined,
          }
        : {};
      resolvedParams = resolveRailCreationParams(
        presetId,
        network,
        publicKey.toBase58(),
        overrides,
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Invalid protocol parameters.");
      return;
    }

    setIsSubmitting(true);
    try {
      // 1. Automatic Practice Mode SOL top-up when below 0.08 SOL rent threshold
      if (isPracticeMode && balances.sol < PRACTICE_TOPUP_TARGET_SOL) {
        setProgressMessage("Topping up Practice Mode Devnet SOL for Rail rent…");
        const topupRes = await fetch("/api/practice-topup", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            wallet: publicKey.toBase58(),
            network: "devnet",
          }),
        });
        if (!topupRes.ok) {
          const errBody = (await topupRes.json().catch(() => ({}))) as { error?: string };
          throw new Error(
            errBody.error || `Practice SOL top-up failed (${topupRes.status}).`,
          );
        }
        await refreshBalances();
      }

      // 2. Create on-chain Bet Vault via @pm-amm/sdk
      setProgressMessage("Creating Rail on Solana…");
      const client = createBurnerSigningClient(network, burnerKeypair);
      const created = await client.send.createBetVault({
        name: namePreview.formatted,
        commitDurationSecs: resolvedParams.commitDurationSecs,
        marketDurationSecs: resolvedParams.marketDurationSecs,
        minTotal: resolvedParams.minTotal,
        lpBps: resolvedParams.lpBps,
        resolver: new PublicKey(resolvedParams.resolver),
        voidGraceSecs: resolvedParams.voidGraceSecs,
      });

      // 3. Always record signed Rail metadata row (title, streamUrl, venue, and created_at for newest-first board order)
      setProgressMessage("Saving Rail metadata…");
      const timestamp = Date.now();
      const message = buildRailMetadataSignMessage({
        pda: created.betVaultPda,
        network,
        timestamp,
        title: titleValidation.title,
        streamUrl: streamValidation.url,
        venue: venueValidation.venue,
        scoreA: null,
        scoreB: null,
        raceTarget: null,
        frameNote: null,
      });
      const sigBytes = ed25519.sign(
        new TextEncoder().encode(message),
        burnerKeypair.secretKey.slice(0, 32),
      );

      await fetch(`/api/rails/${encodeURIComponent(created.betVaultPda)}/metadata`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          network,
          signer: publicKey.toBase58(),
          signature: bs58.encode(sigBytes),
          timestamp,
          title: titleValidation.title,
          streamUrl: streamValidation.url,
          venue: venueValidation.venue,
        }),
      }).catch(() => undefined);

      await refreshBalances();
      setProgressMessage(`Rail created! Redirecting to /rail/${created.betVaultPda}…`);
      router.push(`/rail/${created.betVaultPda}`);
    } catch (err) {
      const mapped = mapAnchorError(err);
      setErrorMessage(
        mapped
          ? `Solana program error ${mapped.code} (${mapped.name}): ${mapped.msg || ""}`
          : err instanceof Error
            ? err.message
            : "Failed to create Rail.",
      );
      setProgressMessage(null);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Layout
      contentWidth={960}
      header={
        <LayoutHeader>
          <AppShellNav />
        </LayoutHeader>
      }
      content={
        <LayoutContent role="main" padding={4}>
          <VStack gap={6}>
            <HStack gap={3} align="center" justify="between" wrap="wrap">
              <VStack gap={1}>
                <HStack gap={2} align="center" wrap="wrap">
                  <Heading level={1}>Create a Rail</Heading>
                  <Token
                    label={`${networkConfig.clusterLabel} · ${networkConfig.usdcSymbol}`}
                    size="sm"
                    color={isPracticeMode ? "blue" : "orange"}
                  />
                </HStack>
                <Text color="secondary">
                  Pick a cue-sports preset, enter the Match players, and launch an escrowed
                  prediction market on Solana in seconds.
                </Text>
              </VStack>
              <Button label="Back to Main Board" variant="ghost" href="/" />
            </HStack>

            {!isPracticeMode ? (
              <Banner
                status="warning"
                title="Live Mode (Solana Mainnet)"
                description="Switch to Practice Mode to create risk-free Devnet Rails with automatic SOL rent top-up. Mainnet wallet signing arrives in #8."
              />
            ) : null}

            <VStack gap={3}>
              <Heading level={2}>1. Choose a Cue-Sports Preset</Heading>
              <Grid columns={{ minWidth: 240, max: 3 }} gap={4}>
                {RAIL_PRESETS.map((preset) => {
                  const isSelected = preset.id === presetId;
                  return (
                    <Card
                      key={preset.id}
                      variant={isSelected ? "blue" : "default"}
                      elevation={isSelected ? "low" : "none"}
                    >
                      <VStack gap={3}>
                        <HStack gap={2} align="center" justify="between">
                          <Text weight="semibold">{preset.name}</Text>
                          {isSelected ? (
                            <Token label="Selected" size="sm" color="green" />
                          ) : null}
                        </HStack>
                        <Text type="supporting" color="secondary">
                          {preset.tagline}
                        </Text>
                        <HStack gap={2} wrap="wrap">
                          <Token label={`${preset.commitMins}m stakes`} size="sm" />
                          <Token label={`${preset.matchMins}m live`} size="sm" />
                          <Token label={`$${preset.minTotal} min pot`} size="sm" />
                          <Token label={`${preset.lpPct}% AMM`} size="sm" />
                        </HStack>
                        <Button
                          label={isSelected ? "Selected Preset" : `Select ${preset.name}`}
                          variant={isSelected ? "primary" : "secondary"}
                          size="sm"
                          onClick={() => handleSelectPreset(preset.id)}
                        />
                      </VStack>
                    </Card>
                  );
                })}
              </Grid>
            </VStack>

            <Card>
              <VStack gap={5}>
                <Heading level={2}>2. Match Details</Heading>

                <Grid columns={{ minWidth: 220, max: 2 }} gap={4}>
                  <TextInput
                    label="Player A"
                    value={playerA}
                    onChange={setPlayerA}
                    placeholder="e.g. Ronnie O'Sullivan"
                    isRequired
                  />
                  <TextInput
                    label="Player B"
                    value={playerB}
                    onChange={setPlayerB}
                    placeholder="e.g. Judd Trump"
                    isRequired
                  />
                </Grid>

                <Grid columns={{ minWidth: 220, max: 2 }} gap={4}>
                  <Selector
                    label="Discipline"
                    options={disciplineOptions}
                    value={discipline}
                    onChange={(val) => {
                      if (val && (DISCIPLINES as readonly string[]).includes(val)) {
                        setDiscipline(val as Discipline);
                      }
                    }}
                  />
                  <Selector
                    label="Format / Race"
                    options={raceOptions}
                    value={race}
                    onChange={(val) => {
                      if (val) setRace(val);
                    }}
                  />
                </Grid>

                <VStack gap={1}>
                  <HStack gap={2} align="center" justify="between" wrap="wrap">
                    <Text type="supporting" color="secondary">
                      On-chain Match Title Preview
                    </Text>
                    <Token
                      label={`${namePreview.byteLength}/64 bytes`}
                      size="sm"
                      color={namePreview.isValid ? "green" : "red"}
                    />
                  </HStack>
                  <Text weight="medium">{namePreview.formatted}</Text>
                  {namePreview.error ? (
                    <Banner status="error" title={namePreview.error} />
                  ) : null}
                </VStack>

                <Divider />

                <VStack gap={3}>
                  <Heading level={3}>Tournament Title, Stream & Venue (Optional)</Heading>
                  <TextInput
                    label="Rail Title (Tournament / Round)"
                    isOptional
                    placeholder="e.g. Quarter-Final · Phoenix Open 2026"
                    value={railTitle}
                    onChange={setRailTitle}
                    status={
                      !titleValidation.ok
                        ? { type: "error", message: titleValidation.error }
                        : undefined
                    }
                  />
                  <Grid columns={{ minWidth: 220, max: 2 }} gap={4}>
                    <TextInput
                      label="Stream URL (YouTube or Twitch)"
                      type="url"
                      isOptional
                      placeholder="https://www.youtube.com/watch?v=..."
                      value={streamUrl}
                      onChange={setStreamUrl}
                      status={
                        !streamValidation.ok
                          ? { type: "error", message: streamValidation.error }
                          : undefined
                      }
                    />
                    <TextInput
                      label="Venue / Hall"
                      isOptional
                      placeholder="e.g. York Barbican"
                      value={venue}
                      onChange={setVenue}
                      status={
                        !venueValidation.ok
                          ? { type: "error", message: venueValidation.error }
                          : undefined
                      }
                    />
                  </Grid>
                </VStack>

                <Divider />

                <VStack gap={3}>
                  <Switch
                    label="Advanced protocol overrides"
                    description={`Using ${selectedPreset.name} defaults ($${selectedPreset.minTotal} min pot · ${selectedPreset.lpPct}% AMM liquidity · ${selectedPreset.commitMins}m stakes · ${selectedPreset.matchMins}m live).`}
                    value={showAdvanced}
                    onChange={setShowAdvanced}
                  />

                  {showAdvanced ? (
                    <VStack gap={4}>
                      <Grid columns={{ minWidth: 220, max: 2 }} gap={4}>
                        <TextInput
                          label={`Minimum Pot (${networkConfig.usdcSymbol})`}
                          inputMode="numeric"
                          value={minTotalInput}
                          onChange={setMinTotalInput}
                        />
                        <TextInput
                          label="AMM Liquidity Slice (%)"
                          inputMode="numeric"
                          value={lpPctInput}
                          onChange={setLpPctInput}
                        />
                      </Grid>
                      <Grid columns={{ minWidth: 180, max: 3 }} gap={4}>
                        <TextInput
                          label="Opening Stakes Window (min)"
                          inputMode="numeric"
                          value={commitMinsInput}
                          onChange={setCommitMinsInput}
                        />
                        <TextInput
                          label="Live Match Window (min)"
                          inputMode="numeric"
                          value={matchMinsInput}
                          onChange={setMatchMinsInput}
                        />
                        <TextInput
                          label="Void Grace Window (min)"
                          inputMode="numeric"
                          value={voidGraceMinsInput}
                          onChange={setVoidGraceMinsInput}
                        />
                      </Grid>
                      <TextInput
                        label="Custom Resolver Public Key"
                        isOptional
                        placeholder={
                          publicKey
                            ? `Defaults to your wallet (${publicKey.toBase58()})`
                            : "Defaults to creator wallet"
                        }
                        value={resolverInput}
                        onChange={setResolverInput}
                      />
                    </VStack>
                  ) : null}
                </VStack>

                {errorMessage ? (
                  <Banner status="error" title="Could not create Rail" description={errorMessage} />
                ) : null}

                {progressMessage ? (
                  <Banner status="info" title={progressMessage} />
                ) : null}

                <HStack gap={3} align="center" justify="between" wrap="wrap">
                  <Text type="supporting" color="secondary">
                    {isPracticeMode
                      ? "Practice Mode automatically tops up your Devnet SOL to 0.08 SOL if needed for account rent."
                      : "Live Mode requires a connected Solana Mainnet wallet."}
                  </Text>
                  <Button
                    label={
                      isSubmitting
                        ? "Creating Rail…"
                        : `Create Rail on ${networkConfig.clusterLabel}`
                    }
                    variant="primary"
                    isDisabled={
                      isSubmitting ||
                      !namePreview.isValid ||
                      !titleValidation.ok ||
                      !streamValidation.ok ||
                      !venueValidation.ok ||
                      !isPracticeMode
                    }
                    onClick={() => void handleSubmit()}
                  />
                </HStack>
              </VStack>
            </Card>
          </VStack>
        </LayoutContent>
      }
    />
  );
}
