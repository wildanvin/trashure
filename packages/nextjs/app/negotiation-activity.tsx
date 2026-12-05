"use client";

import { useEffect, useState } from "react";
import { ActivityCard, type ActivityStatus } from "./activity-card";
import styles from "./marketplace.module.css";
import { formatHbar } from "~~/lib/marketplace";
import {
  existingMarketplaceSession,
  marketplaceBrowserClient,
  watchMarketplaceSession,
} from "~~/lib/marketplace-session";

const statuses = {
  active: { label: "Negotiating", tone: "active" },
  agreed: { label: "Price agreed", tone: "success" },
  no_deal: { label: "No agreement" },
  expired: { label: "Expired" },
  failed: { label: "Couldn’t finish" },
} satisfies Record<string, ActivityStatus>;

type Conversation = {
  id: string;
  listing_title: string;
  status: keyof typeof statuses;
  created_at: string;
  agent_messages: {
    turn: number;
    actor: "buyer" | "seller";
    action: "offer" | "accept" | "decline";
    amount_tinybar: number | null;
  }[];
};

export function NegotiationActivity({ negotiationId }: { negotiationId?: string }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [readError, setReadError] = useState(false);

  useEffect(() => {
    let active = true;
    async function read() {
      try {
        if (!(await existingMarketplaceSession())) {
          if (active) setConversations([]);
          return;
        }
        let query = marketplaceBrowserClient()
          .from("negotiations")
          .select("id,listing_title,status,created_at,agent_messages(turn,actor,action,amount_tinybar)")
          .order("created_at", { ascending: false })
          .limit(negotiationId ? 1 : 8);
        if (negotiationId) query = query.eq("id", negotiationId);
        const { data, error } = await query;
        if (error) throw error;
        if (active) {
          setConversations(data);
          setReadError(false);
        }
      } catch {
        if (active) setReadError(true);
      }
    }
    const load = () => void read();
    const subscription = watchMarketplaceSession(() => setTimeout(load, 0));
    load();
    const timer = setInterval(load, negotiationId ? 4000 : 8000);
    return () => {
      active = false;
      clearInterval(timer);
      subscription();
    };
  }, [negotiationId]);

  if (!conversations.length && !readError) return null;
  return (
    <details className={styles.details}>
      <summary>
        {negotiationId ? "Negotiation" : "Agent negotiations"} · {conversations.length}
      </summary>
      <div className={styles.activityList}>
        {conversations.map(conversation => {
          const turns = [...conversation.agent_messages].sort((a, b) => a.turn - b.turn);
          const agreed =
            conversation.status === "agreed" ? turns.find(message => message.action === "accept") : undefined;
          return (
            <ActivityCard
              key={conversation.id}
              title={conversation.listing_title}
              status={statuses[conversation.status]}
              amount={agreed?.amount_tinybar == null ? undefined : formatHbar(agreed.amount_tinybar)}
              time={new Date(conversation.created_at).toLocaleString(undefined, {
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
            >
              {turns.length === 0 && <p>Waiting for the first offer.</p>}
              <ol className={styles.turns}>
                {turns.map(message => (
                  <li key={message.turn}>
                    <strong>{message.actor === "buyer" ? "Buyer Agent" : "Seller Agent"}</strong>
                    <span>
                      {message.amount_tinybar === null
                        ? "Declined"
                        : `${message.action === "accept" ? "Accepted" : "Offered"} ${formatHbar(message.amount_tinybar)}`}
                    </span>
                  </li>
                ))}
              </ol>
            </ActivityCard>
          );
        })}
      </div>
      {readError && <p role="status">Activity is temporarily unavailable. Retrying…</p>}
    </details>
  );
}
