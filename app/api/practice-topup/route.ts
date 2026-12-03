import { handlePracticeTopup } from "@/lib/practice-topup";

export async function POST(request: Request): Promise<Response> {
  return handlePracticeTopup(request);
}
