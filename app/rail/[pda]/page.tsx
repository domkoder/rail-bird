import { Suspense } from "react";
import { RailPageStub } from "@/components/RailPageStub";

async function RailPageContent({
  params,
}: {
  params: Promise<{ pda: string }>;
}) {
  const { pda } = await params;
  return <RailPageStub pda={pda} />;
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
