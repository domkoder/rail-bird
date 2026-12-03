import { handleRailMetadataUpdate } from "@/lib/rail-metadata-write";

export async function POST(
  request: Request,
  context: { params: Promise<{ pda: string }> },
): Promise<Response> {
  const { pda } = await context.params;
  return handleRailMetadataUpdate(request, pda);
}
