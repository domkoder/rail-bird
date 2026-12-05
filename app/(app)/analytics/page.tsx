import type { Metadata } from "next";
import { AnalyticsDashboard } from "@/components/AnalyticsDashboard";

export const metadata: Metadata = {
  title: "Analytics — RailBird",
  description:
    "Live on-chain RailBird analytics across Practice Mode and Live Mode: active Rails, escrowed collateral, discipline breakdown, recorded Live Trades, and Verified Resolver settlement track record.",
};

export default function AnalyticsPage() {
  return <AnalyticsDashboard />;
}
