import { type FundingJob, executeFunding, fundingSecret } from "~~/lib/funding/server";
import { marketplaceClient } from "~~/lib/marketplace";

export const runtime = "nodejs";
export const maxDuration = 50;

export async function POST(request: Request) {
  const wake = request.headers.get("authorization")?.match(/^Bearer ([a-f0-9-]{72})$/)?.[1];
  if (!wake) return new Response(null, { status: 401 });
  const secret = fundingSecret();
  if (!secret) return new Response(null, { status: 503 });

  try {
    const client = marketplaceClient();
    const credentials = { p_wake: wake, p_secret: secret };
    const claim = await client.rpc("funding_work", { ...credentials, p_action: "claim" });
    if (claim.error) return new Response(null, { status: claim.error.code === "PT401" ? 401 : 503 });
    const job: FundingJob | null = claim.data;
    if (!job) return new Response(null, { status: 204 });
    const lease = { ...credentials, p_job: job.job, p_lease: job.lease };
    let outcome: { outcome: string; hash?: string };
    try {
      outcome = await executeFunding(job, async wire => {
        const { error } = await client.rpc("funding_work", { ...lease, p_action: "stage", p_meta: { wire } });
        if (error) throw new Error("Could not stage the transaction");
      });
    } catch {
      outcome = { outcome: "retry" };
    }
    const result = await client.rpc("funding_work", { ...lease, p_action: "result", p_meta: outcome });
    return new Response(null, { status: result.error ? 503 : 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
