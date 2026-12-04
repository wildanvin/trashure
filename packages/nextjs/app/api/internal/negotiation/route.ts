import { NextResponse } from "next/server";
import { type NegotiationTurn, proposeNegotiationTurn } from "~~/lib/agents/negotiation";
import { nousConfigured } from "~~/lib/agents/nous";
import { marketplaceClient } from "~~/lib/marketplace";

export const runtime = "nodejs";
export const maxDuration = 40;

export async function POST(request: Request) {
  const key = request.headers.get("authorization")?.match(/^Bearer ([a-f0-9-]{72})$/)?.[1];
  if (!key) return new Response(null, { status: 401 });
  const workerSecret = process.env.TRASHURE_NEGOTIATION_WORKER_SECRET;
  if (!workerSecret) return new Response(null, { status: 503 });

  try {
    const client = marketplaceClient();
    const credentials = { p_key: key, p_worker: workerSecret };
    const { data, error } = await client.rpc("negotiation_work", credentials);
    if (error) return new Response(null, { status: error.code === "PT401" ? 401 : 503 });
    if (!data || data.skipped) return new Response(null, { status: 204 });

    const turn: NegotiationTurn = data;
    const lease = { ...credentials, p_job: turn.jobId, p_lease: turn.lease };
    try {
      if (!nousConfigured()) throw new Error("Nous is unavailable");
      const proposal = await proposeNegotiationTurn(turn);
      const result = await client.rpc("negotiation_work", {
        ...lease,
        p_action: proposal.action,
        p_amount: proposal.amount,
      });
      if (!result.error) return NextResponse.json({ processed: true });
      if (result.error.code === "PT409") return new Response(null, { status: 204 });
    } catch {
      // Leave transient inference failures to the durable retry policy.
    }

    const retry = await client.rpc("negotiation_work", lease);
    return new Response(null, { status: !retry.error || retry.error.code === "PT409" ? 204 : 503 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
