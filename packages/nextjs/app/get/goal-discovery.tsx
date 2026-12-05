"use client";

import { type FormEvent, useRef, useState } from "react";
import Link from "next/link";
import styles from "../marketplace.module.css";
import { ArrowUpRightIcon } from "@heroicons/react/24/outline";
import type { DiscoveryPlan } from "~~/lib/discovery";
import { formatHbar, parseHbar } from "~~/lib/marketplace";
import { marketplaceSession } from "~~/lib/marketplace-session";

export function GoalDiscovery({ canFund }: { canFund: boolean }) {
  const busy = useRef(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [plans, setPlans] = useState<DiscoveryPlan[]>();

  async function discover(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const form = new FormData(event.currentTarget);
    const goal = String(form.get("goal") ?? "").trim();
    const budget = String(form.get("budget") ?? "").trim();
    if (goal.length < 2 || parseHbar(budget) === null) {
      setError("Enter what you need and a valid maximum budget in HBAR.");
      return;
    }

    busy.current = true;
    setLoading(true);
    setError("");
    setPlans(undefined);
    try {
      const session = await marketplaceSession();
      const response = await fetch("/api/marketplace/discovery", {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ goal, budget, assembly: form.has("assembly") }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(result?.plans))
        throw new Error(result?.error ?? "Could not find options. Try again.");
      setPlans(result.plans);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not find options. Try again.");
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  return (
    <section className={styles.discovery} aria-label="Find items for a goal">
      <form onSubmit={discover} aria-busy={loading}>
        <fieldset disabled={loading} className={`${styles.discoveryFields} ${styles.formFields}`}>
          <label className={styles.field}>
            What do you need?
            <textarea name="goal" placeholder="I need a desk for a small room." rows={2} maxLength={500} required />
          </label>
          <div className={styles.discoveryControls}>
            <label className={styles.field}>
              Maximum budget in HBAR
              <input name="budget" inputMode="decimal" placeholder="300" maxLength={25} required />
            </label>
            <label className={styles.assembly}>
              <input name="assembly" type="checkbox" /> Include DIY options
            </label>
          </div>
          <button className={styles.primary} type="submit">
            {loading ? "Finding options…" : "Find options"}
          </button>
        </fieldset>
      </form>
      {loading && (
        <p className={styles.discoveryMessage} role="status">
          Checking published listings against your goal and budget.
        </p>
      )}
      {error && (
        <p className={`${styles.discoveryMessage} ${styles.error}`} role="alert">
          {error}
        </p>
      )}
      {plans?.length === 0 && (
        <p className={styles.discoveryMessage} role="status">
          No verified options fit this goal and budget. Try broadening your goal or searching listings below.
        </p>
      )}
      {plans && plans.length > 0 && (
        <section className={styles.options} aria-label="Buyer Agent options" aria-live="polite">
          <h2>Buyer Agent options</h2>
          {plans.map(plan => (
            <article className={styles.option} key={`${plan.kind}:${plan.items.map(item => item.id).join(",")}`}>
              <div className={styles.optionHeading}>
                <h3>{plan.kind === "complete" ? "Ready-made" : "Build from parts"}</h3>
                <span>
                  <small>Listed total</small>
                  {formatHbar(plan.total)}
                </span>
              </div>
              <ul>
                {plan.items.map(item => (
                  <li key={item.id}>
                    <Link href={`/get?listing=${item.id}`}>
                      <span>{item.title}</span>
                      <ArrowUpRightIcon aria-hidden="true" />
                    </Link>
                    <span>{formatHbar(item.price)}</span>
                    {plan.kind === "assembly" && <small>{item.role}</small>}
                  </li>
                ))}
              </ul>
              {plan.missing.length > 0 && (
                <p>
                  <strong>Still needed</strong> {plan.missing.join(", ")}.
                  {canFund && (
                    <Link
                      className={styles.listingLink}
                      href={`/get?${new URLSearchParams({ need: plan.missing[0] })}#funded-requests`}
                    >
                      Fund a request for {plan.missing[0]}
                    </Link>
                  )}
                </p>
              )}
              {plan.kind === "assembly" && <p>Check dimensions and stability before assembling.</p>}
            </article>
          ))}
        </section>
      )}
    </section>
  );
}
