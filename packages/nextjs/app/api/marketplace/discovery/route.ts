import { buyerInventory, discoverListings } from "~~/lib/agents/buyer-discovery";
import { nousConfigured } from "~~/lib/agents/nous";
import { type PublicListing, listingIdPattern, marketplaceClient, parseHbar } from "~~/lib/marketplace";

export const runtime = "nodejs";
export const maxDuration = 60;

function failure(error: string, status: number) {
  return Response.json({ error }, { status });
}

export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer ([\w.-]+)$/)?.[1];
  if (!token) return failure("Start a buyer session and try again.", 401);
  if (Number(request.headers.get("content-length")) > 4096) return failure("Keep your goal under 500 characters.", 413);

  const body = await request.json().catch(() => null);
  const goal = typeof body?.goal === "string" ? body.goal.trim() : "";
  const budget = typeof body?.budget === "string" ? parseHbar(body.budget.trim()) : null;
  if (goal.length < 2 || goal.length > 500 || budget === null || typeof body?.assembly !== "boolean") {
    return failure("Enter what you need and a valid maximum budget in HBAR.", 400);
  }

  try {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(52_000)]);
    const { data, error } = await buyerInventory(budget, signal).limit(24);
    if (error) throw new Error("Inventory check failed");
    if (!data?.length) return Response.json({ plans: [] });
    if (!nousConfigured()) return failure("Buyer discovery is unavailable. You can still search the listings.", 503);

    // PostgREST verifies the bearer token and the quota function derives ownership from auth.uid().
    const quota = await marketplaceClient(token).rpc("take_discovery_slot").abortSignal(signal);
    if (quota.status === 429)
      return failure("You’ve reached the discovery limit for now. You can still search listings.", 429);
    if (quota.status === 401 || quota.status === 403) return failure("Your buyer session expired. Try again.", 401);
    if (quota.error) throw new Error("Could not reserve a discovery slot");

    const plans = await discoverListings(
      goal,
      budget,
      body.assembly,
      data as PublicListing[],
      signal,
      typeof body.exampleListing === "string" && listingIdPattern.test(body.exampleListing)
        ? body.exampleListing
        : undefined,
    );
    return Response.json({ plans });
  } catch (error) {
    if (error instanceof Error && /^[\w ().-]{1,80}$/.test(error.message))
      console.warn("Buyer discovery", error.message);
    return failure("Buyer discovery could not finish. Try again or search the listings.", 503);
  }
}
