"use client";

import { type FormEvent, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../marketplace.module.css";
import { WalletConnection } from "../wallet-connection";
import { isAddressEqual } from "viem";
import type { DiscoveryPlan } from "~~/lib/discovery";
import { useWalletLink } from "~~/lib/funding/use-wallet-link";
import { formatHbar, parseHbar } from "~~/lib/marketplace";
import { marketplaceBrowserClient, marketplaceSession } from "~~/lib/marketplace-session";

export function BuildPackCheckout({ plan }: { plan: DiscoveryPlan }) {
  const router = useRouter();
  const { address, connected, linkWallet } = useWalletLink(true);
  const [open, setOpen] = useState(false);
  const [budgets, setBudgets] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef<string | null>(null);
  const running = useRef(false);
  const missing = plan.missing.flatMap(goal => {
    const budget = parseHbar((budgets[goal] ?? "").trim());
    return budget ? [{ goal, budget }] : [];
  });
  const combined = plan.total + missing.reduce((sum, entry) => sum + entry.budget, 0);
  const hasInvalidBudget = Object.values(budgets).some(value => value.trim() && !parseHbar(value.trim()));
  const supported = Number.isSafeInteger(combined) && !hasInvalidBudget;
  const paid = plan.total > 0 || missing.length > 0;

  async function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current || !supported || (paid && (!connected || !address))) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await marketplaceSession();
      const client = marketplaceBrowserClient();
      if (paid && address) {
        const { data, error } = await client.rpc("funding_context");
        if (error) throw new Error("Could not check wallet verification.");
        if (!data?.wallet || !isAddressEqual(data.wallet, address)) await linkWallet();
      }
      attempt.current ??= crypto.randomUUID();
      const result = await client.rpc("prepare_build_pack", {
        p_id: attempt.current,
        p_title: (plan.idea ?? "Getty’s build").slice(0, 100),
        p_items: plan.items.map(item => ({ id: item.id, price: item.price })),
        p_missing: missing,
      });
      if (result.error || !result.data)
        throw new Error(result.error?.code?.startsWith("PT") ? result.error.message : "Could not prepare this build.");
      router.push(`/get?pack=${result.data}#funded-requests`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not prepare this build.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  if (!open)
    return (
      <button className={styles.primary} type="button" onClick={() => setOpen(true)}>
        Get this build
      </button>
    );

  return (
    <form onSubmit={prepare} className={styles.packReview}>
      <h4>Get this build</h4>
      <p>
        All {plan.items.length} listed parts · {formatHbar(plan.total)}. Confirm each paid pickup before its seller is
        paid.
      </p>
      {plan.missing.length > 0 && (
        <div className={styles.formFields}>
          <p>Set a maximum only for missing items you want Getty to request from sellers.</p>
          {plan.missing.map(goal => (
            <label className={styles.field} key={goal}>
              {goal}
              <input
                inputMode="decimal"
                maxLength={25}
                placeholder="Optional maximum in HBAR"
                disabled={busy}
                value={budgets[goal] ?? ""}
                onChange={event => {
                  attempt.current = null;
                  setBudgets(previous => ({ ...previous, [goal]: event.target.value }));
                }}
              />
            </label>
          ))}
        </div>
      )}
      {paid && (
        <>
          <p>
            <strong>Maximum {supported ? formatHbar(combined) : "—"}</strong> · Testnet fees are separate.
          </p>
          {!connected && <WalletConnection buttonClassName={styles.secondary} />}
        </>
      )}
      <div className={styles.actions}>
        <button className={styles.primary} disabled={!supported || busy || (paid && !connected)} type="submit">
          {busy ? "Preparing…" : paid ? "Review and fund pack" : "Review free pickups"}
        </button>
        <button className={styles.textButton} disabled={busy} type="button" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
      {hasInvalidBudget && <p role="alert">Enter a positive HBAR amount or leave the request blank.</p>}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </form>
  );
}
