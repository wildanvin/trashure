"use client";

import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import type { ActivityStatus } from "./activity-card";
import styles from "./marketplace.module.css";
import {
  existingMarketplaceSession,
  marketplaceBrowserClient,
  watchMarketplaceSession,
} from "~~/lib/marketplace-session";

const statuses = {
  awaiting_seller: { label: "Waiting for seller", tone: "active" },
  proposed: { label: "Time proposed", tone: "active" },
  scheduled: { label: "Pickup scheduled", tone: "success" },
  change_requested: { label: "New time requested", tone: "active" },
  completed: { label: "Collected", tone: "success" },
  cancelled: { label: "Hold released" },
  closed: { label: "Closed" },
  expired: { label: "Expired" },
} satisfies Record<string, ActivityStatus>;

type PickupSummary = {
  id: string;
  listingId: string;
  requestId: string | null;
  title: string;
  area: string;
  role: "buyer" | "seller";
  status: keyof typeof statuses;
  deadline: string | null;
  proposedAt: string | null;
  version: number;
  unread: boolean;
};
type PickupThread = PickupSummary & {
  meetingPlace: string | null;
  messages: { id: string; mine: boolean; text: string; sentAt: string }[];
};
type PickupInboxData = { threads: PickupSummary[]; packTotal: number | null };
type PickupAction = "read" | "message" | "propose" | "accept" | "change" | "collected" | "cancel";

const closed = new Set(["completed", "cancelled", "closed", "expired"]);
const actionNeeded = (thread: PickupSummary) =>
  thread.role === "buyer"
    ? thread.status === "proposed"
    : ["awaiting_seller", "change_requested"].includes(thread.status);
const when = (date: string) =>
  new Date(date).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function PickupConversation({ summary, onUpdate }: { summary: PickupSummary; onUpdate: () => Promise<void> }) {
  const [thread, setThread] = useState<PickupThread>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [reschedule, setReschedule] = useState(false);
  const [place, setPlace] = useState("");
  const [time, setTime] = useState("");
  const running = useRef(false);
  const request = useRef({ sequence: 0 });
  const messageId = useRef<string | null>(null);

  const act = useCallback(
    async (action: PickupAction, fields: object = {}) => {
      const current = request.current;
      const sequence = ++current.sequence;
      const result = await marketplaceBrowserClient().rpc("pickup_thread_action", {
        p_id: summary.id,
        p_action: action,
        ...fields,
      });
      if (result.error)
        throw new Error(
          result.error.code?.startsWith("PT") ? result.error.message : "Could not open the pickup thread.",
        );
      if (sequence === current.sequence) setThread(result.data);
    },
    [summary.id],
  );

  useEffect(() => {
    const current = request.current;
    let active = true;
    let first = true;
    const read = async () => {
      if (!active || running.current || document.hidden) return;
      try {
        await act("read");
        if (first && active) {
          first = false;
          setError("");
          void onUpdate();
        }
      } catch {
        if (first && active) setError("Pickup messages are temporarily unavailable.");
      }
    };
    void read();
    const timer = setInterval(() => void read(), 5000);
    return () => {
      active = false;
      current.sequence++;
      clearInterval(timer);
    };
  }, [act, onUpdate]);

  async function change(action: PickupAction, fields: object = {}) {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setError("");
    try {
      await act(action, fields);
      if (action === "message") {
        setMessage("");
        messageId.current = null;
      } else if (action === "propose") {
        setReschedule(false);
        setPlace("");
        setTime("");
      }
      void onUpdate();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not update this pickup.");
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!message.trim()) return;
    messageId.current ??= crypto.randomUUID();
    void change("message", { p_text: message, p_message: messageId.current });
  }

  function propose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const date = new Date(time);
    if (!Number.isFinite(date.getTime())) {
      setError("Choose a pickup date and time.");
      return;
    }
    void change("propose", { p_text: place, p_when: date.toISOString() });
  }

  const current = thread ?? summary;
  const active = !closed.has(current.status);
  const seller = current.role === "seller";
  const hasOffer = current.proposedAt && current.status !== "awaiting_seller";

  return (
    <div className={styles.pickupThread}>
      {active && current.deadline && (
        <p className={styles.pickupHint}>
          {current.requestId ? "Paid collection deadline" : "Reservation held until"} {when(current.deadline)}.
        </p>
      )}
      {hasOffer && (
        <div className={styles.pickupProposal}>
          <strong>
            {current.status === "scheduled"
              ? "Agreed pickup"
              : current.status === "change_requested"
                ? "Previous proposal"
                : "Seller’s proposal"}
          </strong>
          <span>{when(current.proposedAt!)}</span>
          {thread?.meetingPlace && <span>{thread.meetingPlace}</span>}
          {active && thread && !seller && current.status === "proposed" && (
            <div className={styles.actions}>
              <button
                className={styles.primary}
                type="button"
                disabled={pending}
                onClick={() => void change("accept", { p_version: current.version })}
              >
                Accept time
              </button>
              <button
                className={styles.secondary}
                type="button"
                disabled={pending}
                onClick={() => void change("change", { p_version: current.version })}
              >
                Ask for a new time
              </button>
            </div>
          )}
        </div>
      )}
      {active && seller && thread && (
        <>
          {current.status === "awaiting_seller" || current.status === "change_requested" || reschedule ? (
            <form className={styles.formFields} onSubmit={propose}>
              <p className={styles.pickupHint}>You set the meeting point. Share it here with the buyer.</p>
              <label className={styles.field}>
                Pickup time
                <input type="datetime-local" required value={time} onChange={event => setTime(event.target.value)} />
              </label>
              <label className={styles.field}>
                Meeting point
                <input
                  required
                  maxLength={240}
                  value={place}
                  onChange={event => setPlace(event.target.value)}
                  placeholder="Where the buyer should meet you"
                />
              </label>
              <button className={styles.primary} type="submit" disabled={pending}>
                Propose pickup
              </button>
            </form>
          ) : (
            <button className={styles.textButton} type="button" disabled={pending} onClick={() => setReschedule(true)}>
              Propose another time
            </button>
          )}
        </>
      )}
      {!thread && !error && <p role="status">Opening private pickup messages…</p>}
      {!!thread?.messages.length && (
        <ol className={styles.pickupMessages} aria-label="Pickup messages" aria-live="polite">
          {thread.messages.map(entry => (
            <li key={entry.id} data-mine={entry.mine}>
              <strong>{entry.mine ? "You" : seller ? "Buyer" : "Seller"}</strong>
              <span>{entry.text}</span>
              <small>{when(entry.sentAt)}</small>
            </li>
          ))}
        </ol>
      )}
      {active && thread && (
        <form className={styles.formFields} onSubmit={send}>
          <label className={styles.field}>
            Private message
            <textarea
              rows={2}
              maxLength={500}
              value={message}
              onChange={event => {
                messageId.current = null;
                setMessage(event.target.value);
              }}
              placeholder={seller ? "Share pickup instructions" : "Ask the seller about pickup"}
            />
          </label>
          <button className={styles.secondary} type="submit" disabled={pending || !message.trim()}>
            Send message
          </button>
        </form>
      )}
      {active && thread && !current.requestId && (
        <div className={styles.actions}>
          {!seller && current.status === "scheduled" && (
            <button
              type="button"
              className={styles.primary}
              disabled={pending}
              onClick={() => void change("collected")}
            >
              I picked it up
            </button>
          )}
          <button type="button" className={styles.textButton} disabled={pending} onClick={() => void change("cancel")}>
            Release hold
          </button>
        </div>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function threadAnchor(thread: PickupSummary) {
  return `pickup-${thread.requestId ?? thread.id}`;
}

function PickupRow({
  thread,
  selected,
  onUpdate,
}: {
  thread: PickupSummary;
  selected: boolean;
  onUpdate: () => Promise<void>;
}) {
  const [opened, setOpened] = useState(selected);
  const status: ActivityStatus = statuses[thread.status];
  const target = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selected) {
      setOpened(true);
      target.current?.scrollIntoView({ block: "start" });
    }
  }, [selected]);
  return (
    <div id={threadAnchor(thread)} ref={target} className={styles.pickupRow}>
      <details open={opened} onToggle={event => setOpened(event.currentTarget.open)} className={styles.details}>
        <summary>
          <strong>{thread.title}</strong>
          <span className={styles.activityStatus} data-tone={status.tone ?? "neutral"}>
            {status.label}
          </span>
          {thread.unread && <span className={styles.pickupNew}>New</span>}
        </summary>
        {opened && <PickupConversation summary={thread} onUpdate={onUpdate} />}
      </details>
    </div>
  );
}

export function PickupInbox({ side, pack, listingId }: { side: "buy" | "sell"; pack?: string; listingId?: string }) {
  const [data, setData] = useState<PickupInboxData>();
  const [open, setOpen] = useState(Boolean(pack));
  const [anchor, setAnchor] = useState("");
  const [readError, setReadError] = useState(false);

  const load = useCallback(async () => {
    try {
      if (!(await existingMarketplaceSession())) {
        setData(undefined);
        return;
      }
      const result = await marketplaceBrowserClient().rpc("pickup_inbox", { p_side: side, p_pack: pack ?? null });
      if (result.error) throw result.error;
      setData(result.data);
      setReadError(false);
    } catch {
      setReadError(true);
    }
  }, [pack, side]);

  useEffect(() => {
    const update = () => {
      const hash = window.location.hash.slice(1);
      setAnchor(hash);
      if (hash.startsWith("pickup-")) setOpen(true);
    };
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);

  useEffect(() => {
    const subscription = watchMarketplaceSession(() => setTimeout(() => void load(), 0));
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 9000);
    return () => {
      subscription();
      clearInterval(timer);
    };
  }, [load]);

  const threads = (data?.threads ?? []).filter(thread => !listingId || thread.listingId === listingId);
  if (!threads.length && !pack && !readError) return null;
  const unread = threads.filter(thread => thread.unread).length;
  const needed = threads.filter(actionNeeded);
  const scheduled = threads
    .filter(thread => thread.status === "scheduled" && thread.proposedAt)
    .sort((a, b) => a.proposedAt!.localeCompare(b.proposedAt!));
  const ready = new Set(
    threads.filter(thread => !closed.has(thread.status)).map(thread => thread.requestId ?? thread.listingId),
  ).size;
  const mayOverlap = scheduled.some(
    (thread, index) =>
      index > 0 &&
      thread.area.toLowerCase() !== scheduled[index - 1].area.toLowerCase() &&
      Date.parse(thread.proposedAt!) - Date.parse(scheduled[index - 1].proposedAt!) < 30 * 60_000,
  );
  return (
    <details
      open={open}
      onToggle={event => setOpen(event.currentTarget.open)}
      className={styles.pickupInbox}
      id={listingId ? undefined : "pickup-coordination"}
    >
      <summary>
        {listingId ? "Arrange pickup" : side === "sell" ? "Pickup messages" : "Getty’s pickups"}
        {unread > 0 && (
          <span className={styles.pickupNew} aria-live="polite">
            {unread} new
          </span>
        )}
      </summary>
      {open && (
        <div className={styles.pickupInboxBody}>
          {side === "buy" && !listingId && (
            <div className={styles.pickupGuide}>
              {pack && data?.packTotal != null && (
                <p>
                  <strong>
                    {ready} of {data.packTotal} parts available to coordinate
                  </strong>
                </p>
              )}
              {needed.length > 0 && (
                <p>
                  Getty found{" "}
                  {needed.length === 1
                    ? `a pickup proposal for ${needed[0].title}`
                    : `${needed.length} pickup proposals`}
                  . Open the thread to accept or ask for a new time.
                </p>
              )}
              {pack && !threads.length && (
                <p>Getty will add each pickup here when its reservation or escrow is ready.</p>
              )}
              {pack && scheduled.length > 0 && (
                <ol aria-label="Agreed pickup order">
                  {scheduled.map(thread => (
                    <li key={thread.id}>
                      {when(thread.proposedAt!)} · {thread.title} · {thread.area}
                    </li>
                  ))}
                </ol>
              )}
              {pack && mayOverlap && (
                <p>
                  Two pickups in different areas are less than 30 minutes apart. Ask one seller for another time if you
                  need to.
                </p>
              )}
            </div>
          )}
          {readError && <p role="status">Pickup updates are temporarily unavailable. Retrying…</p>}
          {threads.map(thread => (
            <PickupRow key={thread.id} thread={thread} selected={anchor === threadAnchor(thread)} onUpdate={load} />
          ))}
        </div>
      )}
    </details>
  );
}
