import type { Metadata } from "next";
import { DocsGuide } from "@/components/DocsGuide";

export const metadata: Metadata = {
  title: "User Guide & Docs — RailBird",
  description:
    "Plain-English guide to RailBird cue-sports prediction markets: Practice Mode vs. Live Mode, Verified vs. Community Rails, Opening Stakes, Live Trades, Score-Implied Fair Odds, Resolver duties, and OBS Broadcast Overlays.",
};

export default function DocsPage() {
  return <DocsGuide />;
}
