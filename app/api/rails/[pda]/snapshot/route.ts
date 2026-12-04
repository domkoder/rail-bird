import { handleRailSnapshotWrite } from "@/lib/rail-snapshot-write";

export async function POST(
  request: Request,
  context: { params: Promise<{ pda: string }> },
): Promise<Response> {
  const { pda } = await context.params;
  return handleRailSnapshotWrite(request, pda);
}
