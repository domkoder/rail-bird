"use client";

import { Layout, LayoutContent, LayoutHeader } from "@astryxdesign/core/Layout";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Grid } from "@astryxdesign/core/Grid";
import { Section } from "@astryxdesign/core/Section";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Link } from "@astryxdesign/core/Link";
import { Token } from "@astryxdesign/core/Token";
import { Banner } from "@astryxdesign/core/Banner";
import { Divider } from "@astryxdesign/core/Divider";
import { Table, type TableColumn } from "@astryxdesign/core/Table";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { AppShellNav } from "./AppShellNav";
import { LiveModeDisclosureBanner } from "./LiveModeDisclosureBanner";
import { DOCS_SECTIONS, buildDocsHref } from "@/lib/docs-anchors";
import { LIVE_MODE_MAX_STAKE_USDC } from "@/lib/rail-lifecycle";

type ComparisonRow = {
  id: string;
  aspect: string;
  left: string;
  right: string;
};

const MODE_COMPARISON_ROWS: ComparisonRow[] = [
  {
    id: "collateral",
    aspect: "Collateral",
    left: "Play-money mUSDC (zero real-money value)",
    right: "Real USDC on Solana",
  },
  {
    id: "wallet",
    aspect: "Wallet Setup",
    left: "Zero setup — auto-created browser burner wallet funded automatically",
    right: "Connect any Solana Wallet Standard browser wallet (e.g., Phantom, Solflare)",
  },
  {
    id: "cap",
    aspect: "Per-Action Stake Cap",
    left: "No cap — practice freely with play money",
    right: `$${LIVE_MODE_MAX_STAKE_USDC} USDC per Opening Stake or Live Trade buy`,
  },
  {
    id: "fees",
    aspect: "Network Fees & Rent",
    left: "Auto-topped up up to 0.08 SOL when creating a Rail",
    right: "You hold a small amount of SOL in your wallet for Solana transaction fees and rent",
  },
  {
    id: "risk",
    aspect: "Software Risk",
    left: "Zero real-money risk — ideal for learning and testing",
    right: "Experimental, unaudited software — only risk funds you can afford to lose",
  },
];

const MODE_COMPARISON_COLUMNS: TableColumn<ComparisonRow>[] = [
  { key: "aspect", header: "Feature" },
  { key: "left", header: "Practice Mode (Default)" },
  { key: "right", header: "Live Mode (Opt-In)" },
];

const TIER_COMPARISON_ROWS: ComparisonRow[] = [
  {
    id: "resolver",
    aspect: "Who Resolves the Match",
    left: "A curated, named Verified Resolver badged by RailBird (hall referee, broadcaster, or official watch-party desk)",
    right: "Any permissionless creator or wallet address assigned as the Rail's Resolver",
  },
  {
    id: "visibility",
    aspect: "Board Placement",
    left: "Featured by default on the Main Board",
    right: "Shown in a separate Community Rails section with an explicit trust warning",
  },
  {
    id: "protection",
    aspect: "Timeout Protection",
    left: "Permissionless Void & Refund if the Resolver disappears past the grace window",
    right: "Permissionless Void & Refund if the Resolver disappears past the grace window",
  },
  {
    id: "trust",
    aspect: "When to Use",
    left: "Public watch parties and spectators who want a vetted official desk",
    right: "Friends, local halls, or private money matches where you personally know and trust the Resolver",
  },
];

const TIER_COMPARISON_COLUMNS: TableColumn<ComparisonRow>[] = [
  { key: "aspect", header: "Dimension" },
  { key: "left", header: "Verified Rail" },
  { key: "right", header: "Community Rail" },
];

export function DocsGuide() {
  return (
    <Layout
      contentWidth={1200}
      header={
        <LayoutHeader>
          <AppShellNav />
        </LayoutHeader>
      }
      content={
        <LayoutContent role="main" padding={4}>
          <VStack gap={6}>
            <LiveModeDisclosureBanner />

            <VStack gap={2}>
              <HStack gap={2} align="center" wrap="wrap">
                <Heading level={1}>RailBird User Guide</Heading>
                <Token label="Single-Page Reference" size="sm" color="blue" />
              </HStack>
              <Text color="secondary">
                Everything you need to know about backing players before break-off, trading live
                cue-sports odds as frames unfold, hosting watch parties, and staying safe in Live
                Mode. Use your browser search (Cmd+F / Ctrl+F) to jump to any term instantly.
              </Text>
            </VStack>

            {/* Mobile compact jump-to-section index */}
            <VStack className="lg:hidden" data-testid="docs-mobile-jump-index">
              <Card padding={4}>
                <VStack gap={2}>
                  <Text weight="semibold">Jump to a section</Text>
                  <HStack gap={2} wrap="wrap">
                    {DOCS_SECTIONS.map((section) => (
                      <Link
                        key={section.id}
                        href={buildDocsHref(section.id)}
                        type="supporting"
                        weight="medium"
                      >
                        {section.number}. {section.shortLabel}
                      </Link>
                    ))}
                  </HStack>
                </VStack>
              </Card>
            </VStack>

            <HStack gap={6} align="start">
              {/* Desktop sticky Table of Contents */}
              <VStack
                as="nav"
                aria-label="Documentation sections"
                width={240}
                className="hidden lg:flex sticky top-6 shrink-0"
                data-testid="docs-desktop-toc"
              >
                <Card padding={4}>
                  <VStack gap={3}>
                    <Text weight="semibold">On This Page</Text>
                    <VStack gap={2}>
                      {DOCS_SECTIONS.map((section) => (
                        <Link
                          key={section.id}
                          href={buildDocsHref(section.id)}
                          type="supporting"
                          color="secondary"
                        >
                          {section.number}. {section.shortLabel}
                        </Link>
                      ))}
                    </VStack>
                  </VStack>
                </Card>
              </VStack>

              {/* Main documentation body */}
              <VStack gap={6} className="min-w-0 flex-1">
                {/* Section 1: Quick Start */}
                <Section padding={5}>
                  <VStack gap={4}>
                    <Heading level={2} id="quick-start" className="scroll-mt-20">
                      1. Quick Start
                    </Heading>
                    <Text>
                      RailBird is a live, escrowed prediction market built for head-to-head cue
                      sports — 9-Ball, 8-Ball, 10-Ball, Snooker, One Pocket, and Straight Pool.
                      Every Match has one or more Rails where spectators back a player before
                      break-off and trade shifting odds live as frames unfold.
                    </Text>
                    <Text color="secondary">
                      There are no user accounts, no email sign-ups, and no deposits required to try
                      it. The moment you open RailBird, you start in Practice Mode with an
                      auto-funded play-money burner wallet so you can place Opening Stakes, make
                      Live Trades, or even create a Rail in under 60 seconds.
                    </Text>

                    <Grid columns={{ minWidth: 200, max: 3 }} gap={3}>
                      <Card padding={4}>
                        <VStack gap={2}>
                          <Token label="Step 1" size="sm" color="blue" />
                          <Text weight="semibold">Pick a Match</Text>
                          <Text type="supporting" color="secondary">
                            Browse the Main Board for Verified Rails (official watch-party desks) or
                            Community Rails, then open a Rail to watch the stream and live frame
                            score.
                          </Text>
                        </VStack>
                      </Card>
                      <Card padding={4}>
                        <VStack gap={2}>
                          <Token label="Step 2" size="sm" color="green" />
                          <Text weight="semibold">Stake or Trade</Text>
                          <Text type="supporting" color="secondary">
                            Lock an Opening Stake before break-off to seed initial odds, or buy,
                            cash out, and Flip Outcome Shares during Live Trading as momentum
                            shifts.
                          </Text>
                        </VStack>
                      </Card>
                      <Card padding={4}>
                        <VStack gap={2}>
                          <Token label="Step 3" size="sm" color="purple" />
                          <Text weight="semibold">Claim Winnings</Text>
                          <Text type="supporting" color="secondary">
                            Once the Match finishes, the Resolver declares the winner. Anyone can
                            finalize settlement, and winning backers claim their payout straight
                            from on-chain escrow.
                          </Text>
                        </VStack>
                      </Card>
                    </Grid>
                  </VStack>
                </Section>

                {/* Section 2: Practice Mode vs. Live Mode & Wallets */}
                <Section padding={5}>
                  <VStack gap={4}>
                    <Heading level={2} id="modes-and-wallets" className="scroll-mt-20">
                      2. Practice Mode vs. Live Mode &amp; Wallets
                    </Heading>
                    <Text>
                      Switch between Practice Mode and Live Mode anytime using the mode toggle in
                      the top navigation bar. Your active mode is always shown alongside your
                      collateral balance so you never confuse play money with real funds.
                    </Text>

                    <Table
                      data={MODE_COMPARISON_ROWS}
                      columns={MODE_COMPARISON_COLUMNS}
                      idKey="id"
                      density="compact"
                    />

                    <VStack gap={2}>
                      <Heading level={3}>Practice Mode Burner Wallet Controls</Heading>
                      <Text color="secondary">
                        Click your play-money balance or short address in the top bar to open the
                        Practice Mode Burner Wallet dialog:
                      </Text>
                      <VStack gap={1.5}>
                        <Text>
                          • Top Up Play Money — Requests fresh play-money mUSDC whenever your
                          balance runs low.
                        </Text>
                        <Text>
                          • Reset Burner — Generates and funds a brand-new burner wallet. Back up
                          your secret key first if you are the Resolver on any open Rail.
                        </Text>
                        <Text>
                          • Export &amp; Import Secret Key — Copy your base58 secret key to move the
                          same Practice Mode identity (and Resolver authority) to another browser or
                          device.
                        </Text>
                      </VStack>
                    </VStack>

                    <Divider />

                    <VStack gap={2}>
                      <Heading level={3}>Live Mode Wallets, Caps &amp; Safety</Heading>
                      <Text color="secondary">
                        In Live Mode, click Connect Wallet to choose any Solana Wallet Standard
                        browser extension. Opening Stakes and Live Trade buys are capped at $
                        {LIVE_MODE_MAX_STAKE_USDC} USDC per action before any wallet signature
                        prompt appears. Keep a small amount of SOL in your wallet to cover Solana
                        network fees and temporary account rent.
                      </Text>
                      <Text color="secondary">
                        Not every browser wallet supports arbitrary off-chain message signing. The
                        Wallet Picker labels wallets as Resolver Scoring Ready when message signing
                        is available (needed to post live frame scores and stream metadata as a
                        Resolver), or Trading Only (No Message Signing) when you can still stake,
                        trade, and claim normally.
                      </Text>
                      <Banner
                        status="warning"
                        title="Unaudited Software Disclosure"
                        description="Live Mode interacts with experimental, unaudited software using real USDC. Only stake or trade amounts you are comfortable losing, and always test unfamiliar flows in Practice Mode first."
                      />
                    </VStack>

                    <Card padding={3}>
                      <Collapsible
                        defaultIsOpen={false}
                        trigger={
                          <Text weight="semibold">
                            Under the Hood: Solana Clusters &amp; Browser Burner Storage
                          </Text>
                        }
                      >
                        <VStack gap={2} paddingBlockStart={2}>
                          <Text type="supporting" color="secondary">
                            Practice Mode runs on Solana Devnet with play-money mUSDC and stores an
                            Ed25519 keypair in your browser&apos;s localStorage. Live Mode runs on
                            Solana Mainnet using native USDC and delegates all transaction signing
                            to your connected Solana Wallet Standard extension.
                          </Text>
                          <Text type="supporting" color="secondary">
                            All RPC traffic is routed through RailBird&apos;s server-side proxy so
                            balances, positions, and confirmations stay reliable without exposing
                            private RPC keys in the browser.
                          </Text>
                        </VStack>
                      </Collapsible>
                    </Card>
                  </VStack>
                </Section>

                {/* Section 3: Browsing the Board & Watch Parties */}
                <Section padding={5}>
                  <VStack gap={4}>
                    <Heading level={2} id="board-and-watch-parties" className="scroll-mt-20">
                      3. Browsing the Board &amp; Watch Parties
                    </Heading>
                    <Text>
                      The Main Board lists active and recent cue-sports Rails. Use the discipline
                      filter (9-Ball, 8-Ball, 10-Ball, Snooker, One Pocket, Straight Pool) and
                      lifecycle status filter (Opening Stakes, Live Trading, Completed) to narrow
                      the board to the Matches you care about.
                    </Text>

                    <Table
                      data={TIER_COMPARISON_ROWS}
                      columns={TIER_COMPARISON_COLUMNS}
                      idKey="id"
                      density="compact"
                    />

                    <VStack gap={2}>
                      <Heading level={3}>Reading a Rail Card &amp; Watch-Party Terminal</Heading>
                      <VStack gap={1.5}>
                        <Text>
                          • Odds Bar &amp; Escrowed Pot — Shows the current implied win probability
                          for Player A vs. Player B alongside total collateral locked in escrow and
                          backer count.
                        </Text>
                        <Text>
                          • Live Frame Score &amp; Countdown — Displays the latest frame score
                          posted by the Resolver and the time remaining in the current phase.
                        </Text>
                        <Text>
                          • Embedded Stream Player — Watch supported YouTube or Twitch live streams
                          directly inside the Rail terminal while you track odds and place trades.
                        </Text>
                        <Text>
                          • Odds History Chart — Tracks how implied odds moved across recorded Live
                          Trades over the course of the Match.
                        </Text>
                        <Text>
                          • Share &amp; QR Popover — Copy a direct Rail link or show a scannable QR
                          code so friends at the pool hall or on stream can open the exact same Rail
                          instantly.
                        </Text>
                      </VStack>
                    </VStack>

                    <Divider />

                    <VStack gap={2}>
                      <Heading level={3} id="fair-odds" className="scroll-mt-20">
                        Score-Implied Fair Odds &amp; Fair Edge
                      </Heading>
                      <Text>
                        For race-format Matches (such as Race to 7 or Race to 10) with a live frame
                        score, RailBird computes Score-Implied Fair Odds — the theoretical win
                        probability implied purely by how many frames each player still needs to
                        reach the race target, assuming an even 50/50 coin flip per remaining frame.
                      </Text>
                      <Text color="secondary">
                        The Fair Edge indicator compares live Rail odds against this score-implied
                        benchmark. A positive edge highlights where the live market price differs
                        from the pure score math — for example, when spectators believe a stronger
                        player will come back from behind. Score-Implied Fair Odds is a mathematical
                        reference point, not financial advice or a player-skill rating.
                      </Text>
                    </VStack>
                  </VStack>
                </Section>

                {/* Sections 4-8 anchor shells (populated in full by ticket #17) */}
                <Section padding={5}>
                  <VStack gap={3}>
                    <Heading level={2} id="rail-lifecycle" className="scroll-mt-20">
                      4. How a Rail Works: Lifecycle, Opening Stakes &amp; Live Trades
                    </Heading>
                    <Heading level={3} id="live-trading" className="scroll-mt-20">
                      Live Trades: Buy, Cash Out, Flip &amp; Redeem Pair
                    </Heading>
                    <Text color="secondary">
                      Full lifecycle diagram, Opening Stake vs. Live Trade comparison, and worked
                      payout example.
                    </Text>
                  </VStack>
                </Section>

                <Section padding={5}>
                  <VStack gap={3}>
                    <Heading level={2} id="trust-and-edge-cases" className="scroll-mt-20">
                      5. Trust Model, Fees &amp; Edge Cases
                    </Heading>
                    <Text color="secondary">
                      Resolver trust boundaries, Void &amp; Refund protection, and Solana-only
                      fallback guarantees.
                    </Text>
                  </VStack>
                </Section>

                <Section padding={5}>
                  <VStack gap={3}>
                    <Heading level={2} id="hosts-and-streamers" className="scroll-mt-20">
                      6. For Hosts, Organizers &amp; Streamers
                    </Heading>
                    <Text color="secondary">
                      Creating a Rail, acting as a Resolver, and configuring the OBS Broadcast
                      Overlay.
                    </Text>
                  </VStack>
                </Section>

                <Section padding={5}>
                  <VStack gap={3}>
                    <Heading level={2} id="analytics" className="scroll-mt-20">
                      7. Protocol Analytics
                    </Heading>
                    <Text color="secondary">
                      KPIs, Discipline Breakdown, Most Active Rails, Recent Recorded Live Trades,
                      and Verified Resolver Track Record.
                    </Text>
                  </VStack>
                </Section>

                <Section padding={5}>
                  <VStack gap={3}>
                    <Heading level={2} id="glossary-and-faq" className="scroll-mt-20">
                      8. Glossary &amp; FAQ
                    </Heading>
                    <Text color="secondary">
                      Canonical RailBird terms and frequently asked questions.
                    </Text>
                  </VStack>
                </Section>
              </VStack>
            </HStack>
          </VStack>
        </LayoutContent>
      }
    />
  );
}
