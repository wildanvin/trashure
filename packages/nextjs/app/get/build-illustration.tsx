"use client";

import { useEffect, useRef, useState } from "react";
import styles from "../marketplace.module.css";
import type { DiscoveryPlan } from "~~/lib/discovery";
import { marketplaceSession } from "~~/lib/marketplace-session";

const views = {
  finished: { label: "Finished build", alt: "AI photo preview of the fully assembled build" },
  sequence: { label: "Assembly photos", alt: "AI photo sequence for the written assembly steps" },
} as const;
type View = keyof typeof views;

export function BuildIllustration({ plan }: { plan: DiscoveryPlan }) {
  const [previews, setPreviews] = useState<Partial<Record<View, string>>>({});
  const [view, setView] = useState<View>("finished");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);

  useEffect(() => () => active.current?.abort(), []);

  async function illustrate() {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setError("");
    setPending(true);
    try {
      const session = await marketplaceSession();
      const response = await fetch("/api/marketplace/build-illustration", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ids: plan.items.map(item => item.id), steps: plan.steps }),
        signal: controller.signal,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error ?? "Getty couldn’t generate a photo preview.");
      const images: Partial<Record<View, string>> = {};
      for (const key of ["finished", "sequence"] as const) {
        if (typeof data?.[key] === "string" && data[key].startsWith("data:image/webp;base64,")) images[key] = data[key];
      }
      if (!images.finished && !images.sequence) throw new Error("Getty couldn’t generate a photo preview.");
      if (controller.signal.aborted) return;
      setPreviews(images);
      setView(images.finished ? "finished" : "sequence");
    } catch (error) {
      if (!controller.signal.aborted)
        setError(error instanceof Error ? error.message : "Could not preview this build.");
    } finally {
      if (active.current === controller) {
        active.current = null;
        if (!controller.signal.aborted) setPending(false);
      }
    }
  }

  const url = previews[view];
  return (
    <div className={styles.illustration}>
      {url ? (
        <>
          {previews.finished && previews.sequence && (
            <div className={styles.previewTabs} role="group" aria-label="Build preview">
              {(["finished", "sequence"] as const).map(option => (
                <button key={option} type="button" aria-pressed={option === view} onClick={() => setView(option)}>
                  {views[option].label}
                </button>
              ))}
            </div>
          )}
          <figure>
            {/* eslint-disable-next-line @next/next/no-img-element -- This is a generated WebP preview. */}
            <img src={url} alt={views[view].alt} />
            <figcaption>
              AI preview based on listing photos. Use the written steps and check fit before building.
            </figcaption>
          </figure>
          {(!previews.finished || !previews.sequence) && (
            <p role="status">Only one preview came through. The written steps are below.</p>
          )}
        </>
      ) : (
        <button className={styles.secondary} disabled={pending} type="button" onClick={() => void illustrate()}>
          {pending ? "Getty is generating photos…" : "Generate photo previews"}
        </button>
      )}
      {pending && <p role="status">Creating the finished view and assembly photos from the listings.</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
