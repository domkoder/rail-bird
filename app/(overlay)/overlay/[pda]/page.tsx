import { Suspense } from "react";
import { ObsOverlay } from "@/components/ObsOverlay";
import {
  resolveOverlayNetwork,
  resolveOverlayPollIntervalMs,
} from "@/lib/obs-overlay";

async function OverlayPageContent({
  params,
  searchParams,
}: {
  params: Promise<{ pda: string }>;
  searchParams: Promise<{ network?: string; pollMs?: string }>;
}) {
  const [{ pda }, query] = await Promise.all([params, searchParams]);
  const network = resolveOverlayNetwork(query.network);
  const pollIntervalMs = resolveOverlayPollIntervalMs(query.pollMs);
  return <ObsOverlay pda={pda} network={network} pollIntervalMs={pollIntervalMs} />;
}

export default function OverlayPage({
  params,
  searchParams,
}: {
  params: Promise<{ pda: string }>;
  searchParams: Promise<{ network?: string; pollMs?: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <OverlayPageContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
