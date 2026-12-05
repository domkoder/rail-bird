import { Suspense } from "react";
import { RailTerminal } from "@/components/RailTerminal";

async function RailPageContent({
  params,
}: {
  params: Promise<{ pda: string }>;
}) {
  const { pda } = await params;
  return <RailTerminal pda={pda} />;
}

export default function RailPage({
  params,
}: {
  params: Promise<{ pda: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <RailPageContent params={params} />
    </Suspense>
  );
}
