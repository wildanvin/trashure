"use client";

import { type FormEvent, useRef, useState } from "react";
import Link from "next/link";
import styles from "../marketplace.module.css";
import { BuildIllustration } from "./build-illustration";
import { BuildPackCheckout } from "./build-pack-checkout";
import { BuildSketchFigure } from "./build-sketch";
import { ArrowUpRightIcon } from "@heroicons/react/24/outline";
import { type DiscoveryPlan, gettyExampleBudget } from "~~/lib/discovery";
import { formatHbar, parseHbar } from "~~/lib/marketplace";
import { marketplaceSession } from "~~/lib/marketplace-session";

export function GoalDiscovery({ canFund }: { canFund: boolean }) {
  const busy = useRef(false);
  const recentExamples = useRef<string[]>([]);
  const goalInput = useRef<HTMLTextAreaElement>(null);
  const budgetInput = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [exampleLoading, setExampleLoading] = useState(false);
  const [error, setError] = useState("");
  const [plans, setPlans] = useState<DiscoveryPlan[]>();

  async function tryExample() {
    const goal = goalInput.current;
    const budget = budgetInput.current;
    if (busy.current || !goal || !budget) return;
    const originalGoal = goal.value;
    const originalBudget = budget.value;
    busy.current = true;
    setExampleLoading(true);
    setError("");
    try {
      const session = await marketplaceSession();
      const response = await fetch("/api/marketplace/discovery/example", {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ recent: recentExamples.current }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || typeof result?.goal !== "string")
        throw new Error(result?.error ?? "Getty couldn’t write an example. Try again.");
      if (goal.value !== originalGoal || budget.value !== originalBudget) return;
      recentExamples.current = [result.goal, ...recentExamples.current].slice(0, 6);
      goal.value = result.goal;
      budget.value = gettyExampleBudget;
      setPlans(undefined);
      goal.focus();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Getty couldn’t write an example. Try again.");
    } finally {
      busy.current = false;
      setExampleLoading(false);
    }
  }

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
            Tell Getty your goal
            <textarea
              name="goal"
              ref={goalInput}
              placeholder="A seed-starting station for my windowsill…"
              rows={2}
              maxLength={500}
              required
            />
          </label>
          <div className={styles.discoveryControls}>
            <label className={styles.field}>
              Budget in HBAR
              <input
                name="budget"
                ref={budgetInput}
                inputMode="decimal"
                placeholder={gettyExampleBudget}
                maxLength={25}
                required
              />
            </label>
            <label className={styles.assembly}>
              <input name="assembly" type="checkbox" defaultChecked /> Include DIY builds
            </label>
          </div>
          <div className={styles.gettyActions}>
            <button className={styles.primary} type="submit" disabled={exampleLoading}>
              {loading ? "Getty is planning…" : "Ask Getty"}
            </button>
            <button className={styles.textButton} type="button" onClick={tryExample} disabled={exampleLoading}>
              Try an example
            </button>
          </div>
        </fieldset>
      </form>
      <a href="#local-finds" className={styles.browseLink}>
        Browse local finds
      </a>
      {loading && (
        <p className={styles.discoveryMessage} role="status">
          Looking for parts that can work together within your budget.
        </p>
      )}
      {exampleLoading && (
        <p className={styles.discoveryMessage} role="status">
          Getty is writing an example…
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
          <h2>Getty’s plans</h2>
          {plans.map(plan => (
            <article
              className={styles.option}
              key={`${plan.kind}:${plan.idea ?? ""}:${plan.items.map(item => item.id).join(",")}`}
            >
              <div className={styles.optionHeading}>
                <h3>{plan.idea || (plan.kind === "complete" ? "Ready-made" : "Build from parts")}</h3>
                <span>
                  <small>Listed total</small>
                  {formatHbar(plan.total)}
                </span>
              </div>
              <ul>
                {plan.items.map((item, index) => (
                  <li key={item.id}>
                    <Link href={`/get?listing=${item.id}`}>
                      {plan.kind === "assembly" && <span className={styles.partKey}>{index + 1}</span>}
                      <span>{item.title}</span>
                      <ArrowUpRightIcon aria-hidden="true" />
                    </Link>
                    <span>{formatHbar(item.price)}</span>
                    {plan.kind === "assembly" && <small>{item.role}</small>}
                  </li>
                ))}
              </ul>
              {canFund && plan.kind === "assembly" && (
                <div className={styles.packAction}>
                  <BuildPackCheckout plan={plan} />
                </div>
              )}
              {plan.steps?.length > 0 && (
                <div className={styles.buildNotes}>
                  <h4>Build it step by step</h4>
                  <BuildIllustration plan={plan} />
                  <ol className={styles.buildSteps}>
                    {plan.steps.map((step, index) => (
                      <li key={`${index}:${step}`}>
                        <p>{step}</p>
                      </li>
                    ))}
                  </ol>
                  {plan.sketches?.some(Boolean) && (
                    <details className={styles.sketchDetails}>
                      <summary>Numbered diagrams</summary>
                      <ol className={styles.buildSteps}>
                        {plan.sketches.map(
                          (sketch, index) =>
                            sketch && (
                              <li key={index} value={index + 1}>
                                <BuildSketchFigure sketch={sketch} items={plan.items} />
                              </li>
                            ),
                        )}
                      </ol>
                    </details>
                  )}
                </div>
              )}
              {plan.tools?.length > 0 && (
                <p>
                  <strong>Tools</strong> {plan.tools.join(", ")}
                </p>
              )}
              {plan.missing.length > 0 && (
                <div className={styles.buildNotes}>
                  <h4>Still needed</h4>
                  {canFund ? (
                    plan.missing.map(item => (
                      <Link
                        key={item}
                        className={styles.listingLink}
                        href={`/get?${new URLSearchParams({ need: item })}#funded-requests`}
                      >
                        Fund a request for {item}
                      </Link>
                    ))
                  ) : (
                    <p>{plan.missing.join(", ")}</p>
                  )}
                </div>
              )}
              {plan.kind === "assembly" && (
                <p>
                  <strong>Check before building</strong>{" "}
                  {plan.checks?.length ? plan.checks.join(" ") : "Check dimensions and stability before assembling."}
                </p>
              )}
            </article>
          ))}
        </section>
      )}
    </section>
  );
}
