"use client";

import { useEffect, useState } from "react";
import styles from "./marketplace.module.css";
import { PickupInbox } from "./pickup-inbox";
import { existingMarketplaceSession, marketplaceBrowserClient, marketplaceSession } from "~~/lib/marketplace-session";

type Pickup = { id: string; title: string; expiresAt: string };

function deadline(expiresAt: string) {
  return new Date(expiresAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function FreePickup({ listingId }: { listingId: string }) {
  const [hold, setHold] = useState<Pickup>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!(await existingMarketplaceSession())) return;
      const { data } = await marketplaceBrowserClient().rpc("free_pickups", { p_listing: listingId });
      if (active) setHold(data?.[0]);
    }
    void load().catch(() => undefined);
    const timer = setInterval(() => {
      if (!document.hidden) void load().catch(() => undefined);
    }, 9000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [listingId]);

  useEffect(() => {
    if (!hold) return;
    const timeout = setTimeout(() => setHold(undefined), Math.max(0, new Date(hold.expiresAt).getTime() - Date.now()));
    return () => clearTimeout(timeout);
  }, [hold]);

  async function reserve() {
    setLoading(true);
    setError("");
    try {
      await marketplaceSession();
      const result = await marketplaceBrowserClient().rpc("free_pickups", { p_listing: listingId, p_hold: true });
      if (result.error || !result.data?.[0])
        throw new Error(result.error?.code?.startsWith("PT") ? result.error.message : "Could not reserve this item.");
      setHold(result.data[0]);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not reserve this item.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className={styles.negotiations} aria-label="Free pickup">
      {hold ? (
        <>
          <p role="status">
            Reserved for you. Hold ends {new Date(hold.expiresAt).toLocaleDateString()} at {deadline(hold.expiresAt)}.
          </p>
          <PickupInbox side="buy" listingId={listingId} />
        </>
      ) : (
        <div>
          <button className={styles.primary} type="button" disabled={loading} onClick={() => void reserve()}>
            {loading ? "Reserving…" : "Reserve for free pickup"}
          </button>
        </div>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
