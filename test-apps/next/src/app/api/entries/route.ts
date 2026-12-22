import { cms } from "@/app/[locale]/e/entries";

export const dynamic = "force-dynamic";

/** What the e2e reads: the requests per slug. */
export function GET() {
  return Response.json(cms);
}
