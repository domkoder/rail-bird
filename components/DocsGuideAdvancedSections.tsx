"use client";

import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Grid } from "@astryxdesign/core/Grid";
import { Section } from "@astryxdesign/core/Section";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { Banner } from "@astryxdesign/core/Banner";
import { Divider } from "@astryxdesign/core/Divider";
import { Table, type TableColumn } from "@astryxdesign/core/Table";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { DOCS_ANCHOR_ID } from "@/lib/docs-anchors";
import {
  LIVE_MODE_MAX_STAKE_USDC,
  MIN_OPENING_STAKE_USDC,
} from "@/lib/rail-lifecycle";
import { SLIPPAGE_PRESETS_BPS, SWAP_FEE_BPS } from "@/lib/live-trading";
import { PRACTICE_TOPUP_TARGET_SOL, PROGRAM_ID_STR } from "@/lib/network-constants";
import { RAIL_PRESETS } from "@/lib/rail-presets";
import {
  MAX_OVERLAY_POLL_INTERVAL_MS,
  MIN_OVERLAY_POLL_INTERVAL_MS,
  OVERLAY_POLL_INTERVAL_MS,
} from "@/lib/obs-overlay";

type ThreeColRow = {
  id: string;
  col1: string;
  col2: string;
  col3: string;
};

type TwoColRow = {
  id: string;
  term: string;
  definition: string;
};

const FEE_PCT = `${SWAP_FEE_BPS / 100}%`;
const SLIPPAGE_LABELS = SLIPPAGE_PRESETS_BPS.map((bps) => `${(bps / 100).toFixed(1)}%`).join(
  " / ",
);

const STAKE_VS_TRADE_ROWS: ThreeColRow[] = [
  {
    id: "timing",
    col1: "When It Happens",
    col2: "Before break-off (Phase 1: Opening Stakes window)",
    col3: "While the Match is live (Phase 3: Live Trading)",
  },
  {
    id: "minimum",
    col1: "Minimum / Cap",
    col2: `$${MIN_OPENING_STAKE_USDC} minimum; $${LIVE_MODE_MAX_STAKE_USDC} USDC per-action cap in Live Mode`,
    col3: `$${LIVE_MODE_MAX_STAKE_USDC} USDC per-action cap on Live Mode Buys`,
  },
  {
    id: "liquidity",
    col1: "Can You Exit Mid-Match?",
    col2: "No — locked in escrow until final settlement or Void & Refund",
    col3: "Yes — Cash Out, Flip to the other player, or Redeem Pairs anytime while live",
  },
  {
    id: "fees",
    col1: "Trading Fees",
    col2: "No entry fee; winning Opening Stakes earn a pro-rata share of accrued Live Trade fees",
    col3: `${FEE_PCT} fee on Buy & Cash Out; 0% fee on Flip and Redeem Pair`,
  },
  {
    id: "payout",
    col1: "Winning Payout",
    col2: "Pro-rata share of the final escrowed Opening Stake payout plus accrued LP fees",
    col3: "1:1 collateral per winning Outcome Share ($1.00 per share)",
  },
];

const STAKE_VS_TRADE_COLUMNS: TableColumn<ThreeColRow>[] = [
  { key: "col1", header: "Dimension" },
  { key: "col2", header: "Opening Stake (Pre-Match)" },
  { key: "col3", header: "Live Trade (In-Play)" },
];

const LIVE_TRADE_ACTION_ROWS: ThreeColRow[] = [
  {
    id: "buy",
    col1: "Buy",
    col2: `${FEE_PCT} fee`,
    col3: `Spend collateral to acquire Player A or Player B Outcome Shares (capped at $${LIVE_MODE_MAX_STAKE_USDC} USDC per buy in Live Mode).`,
  },
  {
    id: "cash-out",
    col1: "Cash Out",
    col2: `${FEE_PCT} fee`,
    col3: "Sell your Outcome Shares back into the live Rail for collateral before the Match finishes.",
  },
  {
    id: "flip",
    col1: "Flip",
    col2: "0% fee",
    col3: "Swap Outcome Shares directly from one player to the other in a single transaction without cashing out first.",
  },
  {
    id: "redeem-pair",
    col1: "Redeem Pair",
    col2: "0% fee",
    col3: "Exchange equal amounts of both players' Outcome Shares for $1.00 of collateral per pair immediately before settlement.",
  },
];

const LIVE_TRADE_ACTION_COLUMNS: TableColumn<ThreeColRow>[] = [
  { key: "col1", header: "Action" },
  { key: "col2", header: "Protocol Fee" },
  { key: "col3", header: "What It Does" },
];

const PRESET_ROWS: ThreeColRow[] = RAIL_PRESETS.map((preset) => ({
  id: preset.id,
  col1: preset.name,
  col2: `${preset.defaultDiscipline} · ${preset.defaultRace} · $${preset.minTotal} min pot · ${preset.lpPct}% LP`,
  col3: `${preset.commitMins}m Opening Stakes · ${preset.matchMins}m Live Window · Void grace ${preset.voidGraceMinsDevnet}m (Practice) / ${preset.voidGraceMinsMainnet}m (Live)`,
}));

const PRESET_COLUMNS: TableColumn<ThreeColRow>[] = [
  { key: "col1", header: "Preset" },
  { key: "col2", header: "Default Format & Pot" },
  { key: "col3", header: "Default Windows" },
];

const GLOSSARY_ROWS: TwoColRow[] = [
  {
    id: "match",
    term: "Match",
    definition:
      "A real-world head-to-head cue-sports contest defined by a discipline, race length, and two competing players.",
  },
  {
    id: "rail",
    term: "Rail",
    definition:
      "A single prediction market attached to a Match, spanning Opening Stakes, Live Trading, and final settlement.",
  },
  {
    id: "opening-stake",
    term: "Opening Stake",
    definition:
      "Pre-match collateral locked on one player to establish initial odds and seed live trading liquidity until settlement.",
  },
  {
    id: "outcome-share",
    term: "Outcome Share",
    definition:
      "A tradeable claim acquired via a Live Trade that pays $1.00 if its player wins and $0.00 otherwise.",
  },
  {
    id: "live-trade",
    term: "Live Trade",
    definition:
      "Buying, cashing out, flipping, or redeeming pairs of Outcome Shares while a Match is underway.",
  },
  {
    id: "flip",
    term: "Flip",
    definition:
      "A 0%-fee Live Trade that swaps Outcome Shares directly from one player to the other without cashing out to collateral.",
  },
  {
    id: "redeem-pair",
    term: "Redeem Pair",
    definition:
      "A 0%-fee redemption exchanging equal amounts of both players' Outcome Shares for $1.00 per pair before settlement.",
  },
  {
    id: "fair-odds",
    term: "Score-Implied Fair Odds",
    definition:
      "The theoretical win probability implied purely by remaining frames in a race-format Match assuming 50/50 frames.",
  },
  {
    id: "void-refund",
    term: "Void & Refund",
    definition:
      "Permissionless cancellation of a Rail that unlocks pro-rata refunds of Opening Stakes if the Resolver misses the void grace window.",
  },
  {
    id: "broadcast-overlay",
    term: "Broadcast Overlay",
    definition:
      "A chromeless live status display (/overlay/[pda]) showing Match score, live odds, escrowed pot, and QR link for OBS streams.",
  },
  {
    id: "resolver",
    term: "Resolver",
    definition:
      "The single designated wallet authorized to post live frame scores and declare the winning player once a Match finishes.",
  },
  {
    id: "verified-resolver",
    term: "Verified Resolver",
    definition:
      "A Resolver curated and badged by the RailBird team (such as an official watch-party desk, broadcaster, or hall referee). Their Rails are featured as Verified Rails.",
  },
  {
    id: "community-rail",
    term: "Community Rail",
    definition:
      "A permissionless Rail whose Resolver is not a Verified Resolver, shown separately with an explicit trust warning.",
  },
  {
    id: "modes",
    term: "Practice Mode & Live Mode",
    definition: `Practice Mode is the default zero-risk play-money mode (mUSDC). Live Mode is the opt-in real-money mode (USDC) with a $${LIVE_MODE_MAX_STAKE_USDC} per-action cap.`,
  },
];

const GLOSSARY_COLUMNS: TableColumn<TwoColRow>[] = [
  { key: "term", header: "Term" },
  { key: "definition", header: "Plain-English Meaning" },
];

export function DocsGuideAdvancedSections() {
  return (
    <VStack gap={6}>
      {/* Section 4: Rail Lifecycle, Opening Stakes & Live Trades */}
      <Section padding={5}>
        <VStack gap={4}>
          <Heading level={2} id={DOCS_ANCHOR_ID.railLifecycle} className="scroll-mt-20">
            4. How a Rail Works: Lifecycle, Opening Stakes &amp; Live Trades
          </Heading>
          <Text>
            Every Rail follows a deterministic four-phase lifecycle enforced by Solana escrow. From
            pre-match staking to final payout claims, each phase unlocks only the actions valid at
            that point in the Match.
          </Text>

          {/* Visual Rail Lifecycle Diagram */}
          <Card padding={4} data-testid="docs-lifecycle-diagram">
            <VStack gap={3}>
              <Text weight="semibold">Rail Lifecycle Flow</Text>
              <Grid columns={{ minWidth: 165, max: 5 }} gap={3}>
                <Card padding={3}>
                  <VStack gap={1.5}>
                    <Token label="1 · Pre-Match" size="sm" color="blue" />
                    <Text weight="semibold">Opening Stakes</Text>
                    <Text type="supporting" color="secondary">
                      Backers lock at least ${MIN_OPENING_STAKE_USDC} on Player A or B to set
                      starting odds and seed liquidity.
                    </Text>
                  </VStack>
                </Card>
                <Card padding={3}>
                  <VStack gap={1.5}>
                    <Token label="2 · Gate" size="sm" color="orange" />
                    <Text weight="semibold">Launch or Refund</Text>
                    <Text type="supporting" color="secondary">
                      Creator/Resolver launches if pot &amp; two-sided odds pass; otherwise anyone
                      refunds 100%.
                    </Text>
                  </VStack>
                </Card>
                <Card padding={3}>
                  <VStack gap={1.5}>
                    <Token label="3 · In-Play" size="sm" color="green" />
                    <Text weight="semibold">Live Trading</Text>
                    <Text type="supporting" color="secondary">
                      Spectators Buy, Cash Out, Flip, or Redeem Pairs of Outcome Shares as frames
                      unfold.
                    </Text>
                  </VStack>
                </Card>
                <Card padding={3}>
                  <VStack gap={1.5}>
                    <Token label="4 · Finish" size="sm" color="purple" />
                    <Text weight="semibold">Resolve &amp; Settle</Text>
                    <Text type="supporting" color="secondary">
                      Resolver declares the winner; anyone triggers Settle Rail to finalize escrow
                      payouts.
                    </Text>
                  </VStack>
                </Card>
                <Card padding={3}>
                  <VStack gap={1.5}>
                    <Token label="5 · Payout" size="sm" />
                    <Text weight="semibold">Claims / Void</Text>
                    <Text type="supporting" color="secondary">
                      Winners claim escrow payouts. If the Resolver disappears past grace, anyone
                      triggers Void &amp; Refund.
                    </Text>
                  </VStack>
                </Card>
              </Grid>
            </VStack>
          </Card>

          <VStack gap={2}>
            <Heading level={3}>Opening Stake vs. Live Trade</Heading>
            <Table
              data={STAKE_VS_TRADE_ROWS}
              columns={STAKE_VS_TRADE_COLUMNS}
              idKey="id"
              density="compact"
            />
          </VStack>

          <VStack gap={2}>
            <Heading level={3}>Launch Requirements (Phase 2)</Heading>
            <Text color="secondary">
              Once the Opening Stakes countdown ends, the Rail creator or Resolver can click Launch
              Live Trading only when all three conditions hold:
            </Text>
            <VStack gap={1.5}>
              <Text>
                • Minimum Pot Met — Combined Opening Stakes meet or exceed the Rail&apos;s minimum
                pot.
              </Text>
              <Text>
                • Two-Sided Odds (1%–99%) — Both players have Opening Stakes so implied odds sit
                strictly between 1% and 99%.
              </Text>
              <Text>
                • 5-Minute Launch Buffer — At least 5 minutes (300 seconds) remain before the live
                trading window closes.
              </Text>
            </VStack>
            <Text type="supporting" color="secondary">
              If any requirement fails—or if the Match window expires unlaunched—the Rail moves to
              Refunding and every participant can claim a 100% refund of their Opening Stake.
            </Text>
          </VStack>

          <Divider />

          {/* #live-trading sub-anchor */}
          <VStack gap={3}>
            <Heading level={3} id={DOCS_ANCHOR_ID.liveTrading} className="scroll-mt-20">
              Live Trades: Buy, Cash Out, Flip &amp; Redeem Pair
            </Heading>
            <Text>
              During Phase 3, Outcome Share prices adjust continuously based on live trading flow.
              Every trade lets you choose a slippage tolerance preset ({SLIPPAGE_LABELS}, defaulting
              to 1.0%) so your transaction reverts rather than executing at a worse price.
            </Text>
            <Table
              data={LIVE_TRADE_ACTION_ROWS}
              columns={LIVE_TRADE_ACTION_COLUMNS}
              idKey="id"
              density="compact"
            />
          </VStack>

          <Divider />

          {/* Worked Numerical Payout Example */}
          <Card padding={4} data-testid="docs-worked-example">
            <VStack gap={3}>
              <HStack gap={2} align="center" wrap="wrap">
                <Heading level={3}>Worked Payout Example</Heading>
                <Token label="Illustrative Numbers" size="sm" color="blue" />
              </HStack>
              <Text color="secondary">
                Suppose a 9-Ball Rail collects $100 in pre-match Opening Stakes ($40 on Player A,
                $60 on Player B — starting odds 40% / 60%) and launches into Live Trading:
              </Text>
              <VStack gap={1.5}>
                <Text>
                  1. Opening Stake (Alice): Alice locked a $10 Opening Stake on Player A (25% of
                  Player A&apos;s $40 side). Her stake stays locked until settlement.
                </Text>
                <Text>
                  2. Live Buy (Bob): Player A wins two quick frames and trades near $0.60/share. Bob
                  buys $10.00 of Player A Outcome Shares. After the {FEE_PCT} fee ($0.20), $9.80
                  buys roughly 15.0 Player A shares.
                </Text>
                <Text>
                  3. Cash Out or Flip (Carol): Carol bought 10.0 Player B shares earlier at $0.45
                  ($4.50 total), now priced near $0.40/share. Mid-match, Cashing Out returns $4.00
                  gross minus the {FEE_PCT} fee ($0.08) = $3.92 net. Alternatively, Flipping her
                  10.0 Player B shares directly into Player A shares (~$0.60/share) yields roughly
                  6.67 Player A shares with a 0% fee ($0.00).
                </Text>
                <Text>
                  4. Resolution &amp; Settlement: Player A wins the Match. The Resolver declares
                  Player A the winner, and anyone clicks Settle Rail. Suppose live trading accrued
                  $8.00 in fees, bringing the final Opening Stake payout to $108.00.
                </Text>
                <Text>
                  5. Claims: Alice claims her 25% share of the winning Opening Stake side = $27.00
                  ($108.00 × $10 / $40). Bob claims his 15.0 winning Outcome Shares at $1.00 each =
                  $15.00. Losing Opening Stake backers can still click Close Position to reclaim
                  their temporary Solana account rent.
                </Text>
              </VStack>
            </VStack>
          </Card>

          <VStack gap={2}>
            <Heading level={3}>Resolution, Settlement &amp; Reclaiming Rent</Heading>
            <Text color="secondary">
              After the Match finishes, only the designated Resolver can declare the winning player.
              Once resolved, any spectator can click Settle Rail to return live trading liquidity
              and accrued fees into escrow. Winning Opening Stakes claim their pro-rata payout,
              winning Outcome Shares redeem 1:1 for collateral, and losing Opening Stake holders can
              close their position account to reclaim Solana rent.
            </Text>
          </VStack>
        </VStack>
      </Section>

      {/* Section 5: Trust Model, Refunds & Edge Cases */}
      <Section padding={5}>
        <VStack gap={4}>
          <Heading level={2} id={DOCS_ANCHOR_ID.trustAndEdgeCases} className="scroll-mt-20">
            5. Trust Model, Refunds &amp; Edge Cases
          </Heading>
          <Text>
            RailBird is non-custodial: all Opening Stakes and Live Trade collateral live in Solana
            escrow accounts, never in a RailBird company wallet. However, knowing who resolves a
            Match is essential before risking real funds.
          </Text>

          <Banner
            status="warning"
            title="Single-Resolver Trust Boundary"
            description="Every Rail has a single designated Resolver and no on-chain slashing or dispute arbitration for dishonest settlement. Only stake on Community Rails when you personally know and trust the Resolver; otherwise stick to Verified Rails."
          />

          <VStack gap={2}>
            <Heading level={3}>Refunds &amp; Void &amp; Refund Protection</Heading>
            <VStack gap={1.5}>
              <Text>
                • Failed Launch Refund — If the Opening Stakes window closes below the minimum pot,
                with one-sided stakes, or without launching in time, everyone can withdraw 100% of
                their Opening Stake.
              </Text>
              <Text>
                • Void Grace Window — After the live window ends, the Resolver has a preset grace
                period to declare the winner.
              </Text>
              <Text>
                • Permissionless Void &amp; Refund — If the Resolver disappears and the Void Grace
                Window expires without a winner declared, any wallet can trigger Void &amp; Refund,
                unlocking pro-rata refunds of Opening Stakes directly from escrow.
              </Text>
            </VStack>
          </VStack>

          <VStack gap={2}>
            <Heading level={3}>Solana-Only Fallback Guarantee</Heading>
            <Text color="secondary">
              Solana is the sole source of truth for all balances, odds, stakes, and payouts. Even
              if RailBird&apos;s off-chain enrichment service (which stores Verified Resolver
              badges, stream links, live frame scores, and historical odds charts) is temporarily
              unavailable, the Main Board, Rail terminal, Broadcast Overlay, and Analytics views
              degrade gracefully to live on-chain Solana state so you can still trade, settle, and
              claim.
            </Text>
          </VStack>

          <Card padding={3}>
            <Collapsible
              defaultIsOpen={false}
              trigger={
                <Text weight="semibold">
                  Under the Hood: Bet Vault v2, pm-AMM &amp; Server-Verified Enrichment
                </Text>
              }
            >
              <VStack gap={2} paddingBlockStart={2}>
                <Text type="supporting" color="secondary">
                  Rails run on Predict&apos;s deployed Bet Vault v2 + pm-AMM Solana program (
                  {PROGRAM_ID_STR}) without custom settlement or slashing contracts (ADR-0001).
                </Text>
                <Text type="supporting" color="secondary">
                  Off-chain metadata (live scores, stream URLs, venues) requires an Ed25519
                  signature verified server-side against the on-chain Resolver pubkey, and odds
                  history snapshots are computed server-side from confirmed Solana state (ADR-0002).
                </Text>
              </VStack>
            </Collapsible>
          </Card>
        </VStack>
      </Section>

      {/* Section 6: For Hosts, Organizers & Streamers */}
      <Section padding={5}>
        <VStack gap={4}>
          <Heading level={2} id={DOCS_ANCHOR_ID.hostsAndStreamers} className="scroll-mt-20">
            6. For Hosts, Organizers &amp; Streamers
          </Heading>
          <Text>
            Anyone can spin up a cue-sports Rail from the Create Rail page in seconds. Pick one of
            three presets, enter both player names (encoded on-chain in the 64-byte format
            RB|Discipline|Race|Player A vs Player B, such as RB|9-Ball|R7|Filler vs Gorst), and
            optionally add a title, venue, and YouTube or Twitch stream URL.
          </Text>

          <Table
            data={PRESET_ROWS}
            columns={PRESET_COLUMNS}
            idKey="id"
            density="compact"
          />

          <VStack gap={2}>
            <Heading level={3}>Creating a Rail &amp; Advanced Overrides</Heading>
            <VStack gap={1.5}>
              <Text>
                • Automatic Practice Mode Top-Up — In Practice Mode, RailBird automatically tops up
                your burner wallet to {PRACTICE_TOPUP_TARGET_SOL} SOL when needed so you have enough
                SOL for Rail creation rent.
              </Text>
              <Text>
                • Advanced Overrides — Expand Advanced Settings on the Create Rail form to customize
                the minimum pot, LP liquidity percentage, Opening Stakes duration, live Match
                window, Void Grace Window, or assign a different Solana address as the Resolver.
              </Text>
            </VStack>
          </VStack>

          <Divider />

          <VStack gap={2}>
            <Heading level={3}>Acting as a Resolver</Heading>
            <Text color="secondary">
              When your connected wallet matches a Rail&apos;s on-chain Resolver address, the
              Resolver Control Panel appears on the Rail terminal. Use the +1 / -1 buttons to update
              live frame scores (which automatically refreshes Score-Implied Fair Odds for
              spectators), launch Live Trading once Opening Stakes close, and declare the winning
              player as soon as the Match concludes. Posting live scores or metadata requires a
              wallet that supports message signing (labeled Resolver Scoring Ready in the Wallet
              Picker).
            </Text>
          </VStack>

          <Divider />

          <VStack gap={2}>
            <Heading level={3}>OBS Broadcast Overlay Setup</Heading>
            <Text color="secondary">
              Every Rail includes a chromeless Broadcast Overlay at /overlay/[pda] (copy the ready
              link from the Share &amp; QR popover on any Rail page). Add it as a Browser Source in
              OBS Studio to show live frame scores, shifting odds, escrowed pot size, and a
              scannable QR code on stream.
            </Text>
            <VStack gap={1.5}>
              <Text>
                • network — Set network=mainnet for Live Mode Rails (defaults to Practice Mode when
                omitted).
              </Text>
              <Text>
                • pollMs — Optional refresh interval in milliseconds (defaults to{" "}
                {OVERLAY_POLL_INTERVAL_MS.toLocaleString("en-US")} ms, clamped between{" "}
                {MIN_OVERLAY_POLL_INTERVAL_MS.toLocaleString("en-US")} ms and{" "}
                {MAX_OVERLAY_POLL_INTERVAL_MS.toLocaleString("en-US")} ms).
              </Text>
            </VStack>
          </VStack>
        </VStack>
      </Section>

      {/* Section 7: Protocol Analytics */}
      <Section padding={5}>
        <VStack gap={4}>
          <Heading level={2} id={DOCS_ANCHOR_ID.analytics} className="scroll-mt-20">
            7. Protocol Analytics
          </Heading>
          <Text>
            The Analytics page aggregates live on-chain Solana Rail state alongside server-verified
            enrichment history so spectators and hosts can gauge activity across cue-sports
            disciplines.
          </Text>
          <VStack gap={1.5}>
            <Text>
              • Top-Line KPIs — Total Rails, Active Rails, Total Escrowed Collateral, and Total
              Recorded Live Trades for the selected mode.
            </Text>
            <Text>
              • Discipline Breakdown — Compares Rail count and escrowed volume across 9-Ball,
              8-Ball, 10-Ball, Snooker, One Pocket, and Straight Pool.
            </Text>
            <Text>
              • Most Active Rails — Highlights the highest-pot and most heavily traded Matches.
            </Text>
            <Text>
              • Recent Recorded Live Trades — Shows the latest server-verified odds snapshots and
              trade flow.
            </Text>
            <Text>
              • Verified Resolver Track Record — Summarizes settlement counts and escrowed volume
              managed by each curated Verified Resolver.
            </Text>
          </VStack>
        </VStack>
      </Section>

      {/* Section 8: Glossary & FAQ */}
      <Section padding={5}>
        <VStack gap={4}>
          <Heading level={2} id={DOCS_ANCHOR_ID.glossaryAndFaq} className="scroll-mt-20">
            8. Glossary &amp; FAQ
          </Heading>
          <Text>
            Quick-reference definitions for every term used across RailBird, followed by answers to
            the most common questions.
          </Text>

          <Table
            data={GLOSSARY_ROWS}
            columns={GLOSSARY_COLUMNS}
            idKey="id"
            density="compact"
          />

          <Divider />

          <VStack gap={3}>
            <Heading level={3}>Frequently Asked Questions</Heading>

            <Card padding={4}>
              <VStack gap={1.5}>
                <Text weight="semibold">
                  Why is there no account login, profile, or global portfolio page?
                </Text>
                <Text color="secondary">
                  RailBird is intentionally accountless so any spectator can try Practice Mode in
                  one click and interact directly with Solana escrow without email sign-ups or
                  custodial balances. Your active positions appear directly on each Rail page when
                  your wallet is connected.
                </Text>
              </VStack>
            </Card>

            <Card padding={4}>
              <VStack gap={1.5}>
                <Text weight="semibold">Why do I need SOL in Live Mode if I stake in USDC?</Text>
                <Text color="secondary">
                  Solana transactions require tiny network fees paid in SOL, plus refundable account
                  rent when opening a new position account. Closing a settled or losing position
                  returns that rent to your wallet.
                </Text>
              </VStack>
            </Card>

            <Card padding={4}>
              <VStack gap={1.5}>
                <Text weight="semibold">Why can&apos;t I cash out an Opening Stake mid-match?</Text>
                <Text color="secondary">
                  Opening Stakes seed the Rail&apos;s starting odds and live trading liquidity, so
                  they remain locked in escrow until the Match settles (in return, winning Opening
                  Stakes earn a pro-rata share of Live Trade fees). If you want the flexibility to
                  exit or Flip mid-match, wait for Phase 3 and buy Outcome Shares instead.
                </Text>
              </VStack>
            </Card>

            <Card padding={4}>
              <VStack gap={1.5}>
                <Text weight="semibold">How do Verified Resolvers get badged?</Text>
                <Text color="secondary">
                  Verified Resolvers are curated and badged by the RailBird team to highlight
                  recognized watch-party desks, broadcasters, and hall referees. Anyone can still
                  launch a Community Rail permissionlessly without verification.
                </Text>
              </VStack>
            </Card>
          </VStack>
        </VStack>
      </Section>
    </VStack>
  );
}
