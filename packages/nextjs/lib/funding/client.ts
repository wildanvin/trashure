import { existingMarketplaceSession } from "~~/lib/marketplace-session";

export async function reconcileWalletOutcome(id: string, outcome: "cancelled" | "settled") {
  const session = await existingMarketplaceSession();
  if (!session) return false;
  const result = await fetch("/api/marketplace/wallet", {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ action: "reconcile", id, outcome }),
  });
  return result.ok;
}
