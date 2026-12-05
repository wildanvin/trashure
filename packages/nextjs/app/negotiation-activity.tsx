"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { FundingPanelLoader } from "./funding-panel-loader";
import styles from "./marketplace.module.css";
import type { Address } from "viem";
import { formatHbar, parseHbar } from "~~/lib/marketplace";
import {
  existingMarketplaceSession,
  marketplaceBrowserClient,
  marketplaceSession,
  watchMarketplaceSession,
} from "~~/lib/marketplace-session";

const statusLabel = {
  active: "Agents are negotiating…",
  agreed: "Price agreed",
  no_deal: "No agreement",
  expired: "Negotiation expired",
  failed: "Agents couldn’t complete this negotiation",
} as const;

type Conversation = {
  id: string;
  listing_title: string;
  status: keyof typeof statusLabel;
  reserved_until: string | null;
  agent_messages: {
    turn: number;
    actor: "buyer" | "seller";
    action: "offer" | "accept" | "decline";
    amount_tinybar: number | null;
  }[];
};

function Transcript({ conversation }: { conversation: Conversation }) {
  const messages = [...conversation.agent_messages].sort((a, b) => a.turn - b.turn);
  const reservedUntil = conversation.reserved_until ? new Date(conversation.reserved_until) : null;
  const freeAgreement = conversation.status === "agreed" && messages.at(-1)?.amount_tinybar === 0;
  return (
    <div className={styles.conversation}>
      <p role="status">{freeAgreement ? "Free pickup agreed" : statusLabel[conversation.status]}</p>
      {messages.length > 0 && (
        <ol className={styles.turns}>
          {messages.map(message => (
            <li key={message.turn}>
              <strong>{message.actor === "buyer" ? "Buyer Agent" : "Seller Agent"}</strong>
              <span>
                {message.amount_tinybar === null
                  ? "Declined"
                  : `${message.action === "accept" ? "Accepted" : "Offered"} ${message.amount_tinybar === 0 ? "0 HBAR" : formatHbar(message.amount_tinybar)}`}
              </span>
            </li>
          ))}
        </ol>
      )}
      {reservedUntil && (
        <p>
          {reservedUntil.getTime() > Date.now()
            ? `Held until ${reservedUntil.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.${freeAgreement ? " No payment needed." : ""}`
            : "Item hold expired."}
        </p>
      )}
    </div>
  );
}

export function NegotiationActivity({
  listingId,
  asking,
  funding,
}: {
  listingId?: string;
  asking?: number;
  funding?: { executor: Address; walletEnabled: boolean };
}) {
  const free = asking === 0;
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [sessionExists, setSessionExists] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");
  const [readError, setReadError] = useState(false);
  const attempt = useRef<string | null>(null);

  useEffect(() => {
    if (!listingId) return watchMarketplaceSession(() => setRefresh(value => value + 1));
  }, [listingId]);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const session = await existingMarketplaceSession();
        if (stopped) return;
        setSessionExists(Boolean(session));
        if (!session) {
          setConversations([]);
          return;
        }
        let query = marketplaceBrowserClient()
          .from("negotiations")
          .select("id,listing_title,status,reserved_until,agent_messages(turn,actor,action,amount_tinybar)")
          .order("created_at", { ascending: false })
          .limit(listingId ? 1 : 8);
        if (listingId) query = query.eq("listing_id", listingId);

        const { data, error } = await query;
        if (stopped) return;
        if (error) throw error;
        const results: Conversation[] = data;
        setConversations(results);
        setReadError(false);
        // Sell may receive a new offer while it is open in another browser.
        const poll =
          !listingId ||
          results.some(
            result =>
              result.status === "active" || (result.reserved_until && Date.parse(result.reserved_until) > Date.now()),
          );
        if (poll) timer = setTimeout(read, listingId ? 3500 : 8000);
      } catch {
        if (stopped) return;
        setReadError(true);
        timer = setTimeout(read, 8000);
      }
    }
    void read();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [listingId, refresh]);

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!listingId || starting) return;
    const field = String(new FormData(event.currentTarget).get("limit") ?? "").trim();
    const limit = free ? 0 : parseHbar(field);
    if (limit === null || (limit === 0 && !free)) {
      setStartError("Enter a valid HBAR limit, with up to eight decimal places.");
      return;
    }

    setStarting(true);
    setStartError("");
    attempt.current ??= crypto.randomUUID();
    try {
      await marketplaceSession();
      const { data, error } = await marketplaceBrowserClient().rpc("start_negotiation", {
        p_id: attempt.current,
        p_listing: listingId,
        p_ceiling: limit,
      });
      if (error || !data) {
        const safeMessage = error?.code?.startsWith("PT")
          ? error.message
          : "Couldn’t start the negotiation. Try again.";
        throw new Error(safeMessage);
      }
      setConversations([{ id: data, listing_title: "", status: "active", reserved_until: null, agent_messages: [] }]);
      attempt.current = null;
      setRefresh(value => value + 1);
    } catch (error) {
      setStartError(error instanceof Error ? error.message : "Couldn’t start the negotiation. Try again.");
    } finally {
      setStarting(false);
    }
  }

  if (!listingId && !sessionExists) return null;
  const latest = conversations[0];
  const holdActive = latest?.reserved_until && new Date(latest.reserved_until).getTime() > Date.now();
  const accepted =
    latest?.status === "agreed" ? latest.agent_messages.find(message => message.action === "accept") : undefined;
  const heading = listingId ? (free ? "Free pickup" : "Negotiate price") : "Negotiation activity";
  return (
    <section className={styles.negotiations} aria-label={heading}>
      <h2>{heading}</h2>
      {conversations.map(conversation => (
        <div key={conversation.id}>
          {!listingId && <h3>{conversation.listing_title}</h3>}
          <Transcript conversation={conversation} />
        </div>
      ))}
      {listingId &&
        funding &&
        latest &&
        typeof accepted?.amount_tinybar === "number" &&
        accepted.amount_tinybar > 0 && (
          <FundingPanelLoader
            side="buy"
            {...funding}
            purchase={{
              listingId,
              negotiationId: latest.id,
              price: accepted.amount_tinybar,
              canStart: Boolean(holdActive),
            }}
          />
        )}
      {readError && <p role="status">Activity is temporarily unavailable. Retrying…</p>}
      {!listingId && !latest && !readError && <p>New offers will appear here.</p>}
      {listingId && latest?.status !== "active" && !holdActive && (
        <form onSubmit={start} className={styles.negotiationForm}>
          {!free && (
            <label className={styles.field}>
              <span>Private spending limit in HBAR</span>
              <input name="limit" inputMode="decimal" maxLength={25} required />
            </label>
          )}
          <button className={styles.primary} disabled={starting} type="submit">
            {starting ? "Starting…" : free ? "Request free item" : "Start negotiation"}
          </button>
        </form>
      )}
      {startError && <p role="alert">{startError}</p>}
    </section>
  );
}
