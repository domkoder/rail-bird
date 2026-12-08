export const DOCS_SECTIONS = [
  {
    id: "quick-start",
    number: 1,
    title: "Quick Start",
    shortLabel: "Quick Start",
  },
  {
    id: "modes-and-wallets",
    number: 2,
    title: "Practice Mode vs. Live Mode & Wallets",
    shortLabel: "Modes & Wallets",
  },
  {
    id: "board-and-watch-parties",
    number: 3,
    title: "Browsing the Board & Watch Parties",
    shortLabel: "Board & Watch Parties",
  },
  {
    id: "rail-lifecycle",
    number: 4,
    title: "How a Rail Works: Lifecycle, Opening Stakes & Live Trades",
    shortLabel: "Rail Lifecycle & Trading",
  },
  {
    id: "trust-and-edge-cases",
    number: 5,
    title: "Trust Model, Refunds & Edge Cases",
    shortLabel: "Trust & Edge Cases",
  },
  {
    id: "hosts-and-streamers",
    number: 6,
    title: "For Hosts, Organizers & Streamers",
    shortLabel: "Hosts & Streamers",
  },
  {
    id: "analytics",
    number: 7,
    title: "Protocol Analytics",
    shortLabel: "Analytics",
  },
  {
    id: "glossary-and-faq",
    number: 8,
    title: "Glossary & FAQ",
    shortLabel: "Glossary & FAQ",
  },
] as const;

export type DocsSectionId = (typeof DOCS_SECTIONS)[number]["id"];

export const DOCS_SUB_ANCHORS = [
  {
    id: "fair-odds",
    parentSectionId: "board-and-watch-parties",
    title: "Score-Implied Fair Odds & Fair Edge",
  },
  {
    id: "live-trading",
    parentSectionId: "rail-lifecycle",
    title: "Live Trades: Buy, Cash Out, Flip & Redeem Pair",
  },
] as const;

export type DocsSubAnchorId = (typeof DOCS_SUB_ANCHORS)[number]["id"];
export type DocsAnchorId = DocsSectionId | DocsSubAnchorId;

export const DOCS_ALL_ANCHORS: readonly DocsAnchorId[] = [
  ...DOCS_SECTIONS.map((section) => section.id),
  ...DOCS_SUB_ANCHORS.map((sub) => sub.id),
];

export const DOCS_ANCHOR_ID = {
  quickStart: "quick-start",
  modesAndWallets: "modes-and-wallets",
  boardAndWatchParties: "board-and-watch-parties",
  fairOdds: "fair-odds",
  railLifecycle: "rail-lifecycle",
  liveTrading: "live-trading",
  trustAndEdgeCases: "trust-and-edge-cases",
  hostsAndStreamers: "hosts-and-streamers",
  analytics: "analytics",
  glossaryAndFaq: "glossary-and-faq",
} as const satisfies Record<string, DocsAnchorId>;

const DOCS_ANCHOR_SET = new Set<string>(DOCS_ALL_ANCHORS);

export function isDocsAnchorId(value: string): value is DocsAnchorId {
  return DOCS_ANCHOR_SET.has(value);
}

export function buildDocsHref(anchor: DocsAnchorId): string {
  return `/docs#${anchor}`;
}

export interface DocsContextualLink {
  anchor: DocsAnchorId;
  href: string;
  label: string;
}

function makeContextualLink(anchor: DocsAnchorId, label: string): DocsContextualLink {
  return {
    anchor,
    href: buildDocsHref(anchor),
    label,
  };
}

export const DOCS_CONTEXTUAL_LINKS = {
  liveModeBanner: makeContextualLink("modes-and-wallets", "Learn more about Live Mode & limits"),
  communityRailWarning: makeContextualLink(
    "trust-and-edge-cases",
    "Learn about Community Rail risks",
  ),
  openingStakeLockup: makeContextualLink("rail-lifecycle", "How Opening Stakes work"),
  liveTradePanel: makeContextualLink("live-trading", "Learn about Live Trades & fees"),
  fairOddsCard: makeContextualLink("fair-odds", "How Score-Implied Fair Odds work"),
  createRailForm: makeContextualLink("hosts-and-streamers", "Host & Resolver guide"),
} as const satisfies Record<string, DocsContextualLink>;
