"use client";

import { useState } from "react";
import styles from "./marketplace.module.css";
import { ChevronDownIcon } from "@heroicons/react/24/outline";

export type ActivityStatus = { label: string; tone?: "success" | "active" | "neutral" };

export function ActivityCard({
  title,
  status,
  amount,
  time,
  initiallyOpen = false,
  children,
}: {
  title: string;
  status: ActivityStatus;
  amount?: string;
  time?: string;
  initiallyOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <details className={styles.activityCard} open={open} onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>
        <span className={styles.activityName}>{title}</span>
        <ChevronDownIcon aria-hidden="true" />
        <span className={styles.activityMeta}>
          <span className={styles.activityStatus} data-tone={status.tone ?? "neutral"}>
            {status.label}
          </span>
          {amount && <strong>{amount}</strong>}
          {time && <span className={styles.activityTime}>{time}</span>}
        </span>
      </summary>
      <div className={styles.activityBody}>{children}</div>
    </details>
  );
}
