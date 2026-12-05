import { listUsScores } from "@/lib/us";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(listUsScores());
}
