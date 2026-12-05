import { handleGetAnalytics } from "@/lib/analytics-server";

export async function GET(request: Request): Promise<Response> {
  return handleGetAnalytics(request);
}
