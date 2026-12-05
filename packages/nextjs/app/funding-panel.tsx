"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { OrderSettlement, SellerClaims } from "./funding-settlement";
import styles from "./marketplace.module.css";
import { WalletConnection } from "./wallet-connection";
import { type Address, type Hex, encodeFunctionData, isAddressEqual, zeroAddress } from "viem";
import { useAccount, usePublicClient, useSendTransaction } from "wagmi";
import { reconcileWalletOutcome } from "~~/lib/funding/client";
import {
  fundedRequestIds,
  fundingChain,
  hashscanTransaction,
  tinybarToRpc,
  vaultAbi,
  vaultAddress,
} from "~~/lib/funding/protocol";
import { useWalletLink } from "~~/lib/funding/use-wallet-link";
import { formatHbar, parseHbar } from "~~/lib/marketplace";
import { marketplaceBrowserClient, marketplaceSession } from "~~/lib/marketplace-session";

type FundingRequest = {
  id: string;
  goal: string;
  budget: string;
  expires: number;
  state:
    | "draft"
    | "funding"
    | "funded"
    | "negotiating"
    | "escrow_pending"
    | "escrowed"
    | "expired"
    | "cancelled"
    | "failed"
    | "review";
  mine: boolean;
  matching: boolean;
  listing: string | null;
  negotiation: string | null;
  buyerWallet: Address | null;
  amount: string | null;
  reserveHash: string | null;
  escrowHash: string | null;
};
export type ListingPurchase = { listingId: string; negotiationId: string; price: number; canStart: boolean };
type FundingContext = {
  wallet: Address | null;
  listings: { id: string; title: string }[];
  requests: FundingRequest[];
};

const stateLabel = {
  draft: "Set up the testnet vault",
  funding: "Funding in progress",
  funded: "Funded request open",
  negotiating: "Agents are negotiating",
  escrow_pending: "Confirming escrow",
  escrowed: "In escrow",
  expired: "Request expired",
  cancelled: "Request cancelled",
  failed: "Commitment failed",
  review: "Awaiting transaction reconciliation",
};
const contract = { address: vaultAddress, abi: vaultAbi } as const;

function VaultSetup({
  request,
  executor,
  publish,
  purchase,
  onRefresh,
}: {
  request: FundingRequest & { buyerWallet: Address };
  executor: Address;
  publish: () => Promise<unknown>;
  purchase: boolean;
  onRefresh: () => Promise<void>;
}) {
  const { address, chainId } = useAccount();
  const ledger = usePublicClient({ chainId: fundingChain.id });
  const { sendTransactionAsync } = useSendTransaction();
  const [step, setStep] = useState<"create" | "deposit" | "approve" | "publish">();
  const [available, setAvailable] = useState(0n);
  const [reserveState, setReserveState] = useState<number>();
  const [authorized, setAuthorized] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const budget = BigInt(request.budget);
  const approvalExpiry = BigInt(request.expires + 900);
  const ids = fundedRequestIds(request.id, request.buyerWallet);
  const storageKey = `trashure:vault-transaction:${request.id}`;
  const connected = address && isAddressEqual(address, request.buyerWallet) && chainId === fundingChain.id;
  const setupExpired = request.expires <= Date.now() / 1000 + 120;

  async function refresh() {
    if (!ledger) return;
    setMessage("");
    try {
      const hash = localStorage.getItem(storageKey) as Hex | null;
      if (hash) {
        const receipt = await ledger.getTransactionReceipt({ hash });
        localStorage.removeItem(storageKey);
        if (receipt.status === "reverted") setMessage("The last vault transaction reverted.");
      }
      const [project, authorization, reserve] = await Promise.all([
        ledger.readContract({ ...contract, functionName: "projects", args: [ids.projectId] }),
        ledger.readContract({ ...contract, functionName: "authorizations", args: [ids.projectId] }),
        request.reserveHash && !request.escrowHash
          ? ledger.readContract({ ...contract, functionName: "fundedRequests", args: [ids.requestId] })
          : undefined,
      ]);
      setReserveState(reserve?.[4]);
      const agentAuthorized =
        isAddressEqual(authorization[0], executor) &&
        authorization[1] >= budget &&
        authorization[2] >= budget &&
        authorization[3] >= approvalExpiry;
      setAvailable(project[1]);
      setAuthorized(authorization[0] !== zeroAddress);
      if (isAddressEqual(project[0], zeroAddress)) setStep("create");
      else if (!isAddressEqual(project[0], request.buyerWallet)) throw new Error("Vault belongs to another wallet");
      else if (project[1] < budget) setStep("deposit");
      else if (!agentAuthorized) setStep("approve");
      else setStep("publish");
      if (reserve?.[4] === 2 && request.state !== "cancelled") {
        if (await reconcileWalletOutcome(request.id, "cancelled")) await onRefresh();
        else setMessage("Hedera confirmed cancellation. Check the vault again to update the request.");
      }
    } catch {
      setStep(undefined);
      setMessage(
        localStorage.getItem(storageKey)
          ? "Waiting for the last transaction to appear on Hedera."
          : "The vault could not be read. Check again.",
      );
    }
  }

  useEffect(() => {
    void refresh();
    // The stable request ID and ledger determine the vault reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request.id, request.state, ledger]);

  async function sign(data: Hex, value?: bigint) {
    if (!ledger || !connected || localStorage.getItem(storageKey))
      throw new Error("Wallet or vault transaction unavailable");
    if ((await ledger.getChainId()) !== fundingChain.id) throw new Error("Switch to Hedera Testnet");
    const hash = await sendTransactionAsync({ to: vaultAddress, data, value, chainId: fundingChain.id });
    localStorage.setItem(storageKey, hash);
    await ledger.waitForTransactionReceipt({ hash, timeout: 20_000 });
  }

  async function run(action: "setup" | "revoke" | "withdraw" | "release" | "cancel") {
    if (pending || !connected) return;
    setPending(true);
    setMessage("");
    try {
      if (action === "revoke") {
        await sign(encodeFunctionData({ abi: vaultAbi, functionName: "revokeAgent", args: [ids.projectId] }));
      } else if (action === "withdraw") {
        await sign(
          encodeFunctionData({ abi: vaultAbi, functionName: "withdrawAvailable", args: [ids.projectId, available] }),
        );
      } else if (action === "release") {
        await sign(encodeFunctionData({ abi: vaultAbi, functionName: "expireRequest", args: [ids.requestId] }));
      } else if (action === "cancel") {
        await sign(encodeFunctionData({ abi: vaultAbi, functionName: "cancelRequest", args: [ids.requestId] }));
      } else if (!setupExpired && step === "create") {
        await sign(encodeFunctionData({ abi: vaultAbi, functionName: "createProject", args: [ids.projectSalt] }));
      } else if (!setupExpired && step === "deposit") {
        await sign(
          encodeFunctionData({ abi: vaultAbi, functionName: "deposit", args: [ids.projectId] }),
          (budget - available) * tinybarToRpc,
        );
      } else if (!setupExpired && step === "approve") {
        await sign(
          encodeFunctionData({
            abi: vaultAbi,
            functionName: "authorizeAgent",
            args: [ids.projectId, executor, budget, budget, approvalExpiry],
          }),
        );
      } else if (!setupExpired && step === "publish") {
        await publish();
      }
      await refresh();
    } catch {
      setMessage(
        localStorage.getItem(storageKey)
          ? "Transaction submitted. Check the vault again before signing another."
          : "The action did not complete. Check the vault and try again.",
      );
    } finally {
      setPending(false);
    }
  }

  const labels = {
    create: "Create testnet vault",
    deposit: available < budget ? `Deposit ${formatHbar(Number(budget - available))}` : "Deposit HBAR",
    approve: `Authorize up to ${formatHbar(Number(budget))}`,
    publish: purchase ? `Fund purchase for ${formatHbar(budget)}` : "Publish funded request",
  };
  const explanations = {
    create: "Set up a vault for this order.",
    deposit: "Move the purchase budget into your vault.",
    approve: "Let the worker spend up to this amount on this request.",
    publish: purchase
      ? "Move the agreed amount into escrow for pickup."
      : "Reserve the budget and show this request to sellers.",
  };
  if (!connected) return <p>Connect the request’s wallet on Hedera Testnet.</p>;
  return (
    <div className={styles.negotiationForm}>
      {request.state === "draft" &&
        (setupExpired ? (
          <p>Setup expired.</p>
        ) : (
          step && (
            <div className={styles.checkoutStep}>
              <p>{explanations[step]}</p>
              <button className={styles.primary} disabled={pending} type="button" onClick={() => void run("setup")}>
                {pending ? "Waiting…" : labels[step]}
              </button>
            </div>
          )
        ))}
      <details className={styles.vaultTools}>
        <summary>Manage vault</summary>
        <p>{formatHbar(available)} available</p>
        <div className={styles.actions}>
          <button className={styles.secondary} disabled={pending} type="button" onClick={() => void refresh()}>
            Check vault
          </button>
          {authorized && (
            <button className={styles.secondary} disabled={pending} type="button" onClick={() => void run("revoke")}>
              Revoke agent
            </button>
          )}
          {available > 0n && (
            <button className={styles.secondary} disabled={pending} type="button" onClick={() => void run("withdraw")}>
              Withdraw available HBAR
            </button>
          )}
          {reserveState === 1 && request.state === "funded" && request.expires > Date.now() / 1000 && (
            <button className={styles.secondary} disabled={pending} type="button" onClick={() => void run("cancel")}>
              Cancel funded request
            </button>
          )}
          {reserveState === 1 && request.expires <= Date.now() / 1000 && (
            <button className={styles.secondary} disabled={pending} type="button" onClick={() => void run("release")}>
              Release expired reserve
            </button>
          )}
        </div>
      </details>
      {message && <p role="status">{message}</p>}
    </div>
  );
}

export function FundingPanel({
  side,
  executor,
  missing,
  purchase,
  walletEnabled,
}: {
  side: "buy" | "sell";
  executor: Address;
  missing?: string;
  purchase?: ListingPurchase;
  walletEnabled: boolean;
}) {
  const { address, connected: testnetWallet, linkWallet } = useWalletLink(walletEnabled);
  const [open, setOpen] = useState(Boolean(missing));
  const [context, setContext] = useState<FundingContext>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [vaultDetails, setVaultDetails] = useState<string>();
  const running = useRef(false);

  useEffect(() => {
    function openRequestedPanel() {
      if (missing || window.location.hash === "#funded-requests") setOpen(true);
    }
    openRequestedPanel();
    window.addEventListener("hashchange", openRequestedPanel);
    return () => window.removeEventListener("hashchange", openRequestedPanel);
  }, [missing]);

  async function load() {
    const result = await marketplaceBrowserClient().rpc("funding_context");
    if (result.error) throw new Error("Funded requests are unavailable.");
    setContext(result.data);
  }

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        await load();
      } catch {
        if (!cancelled) setError("Funded requests are unavailable.");
      }
      if (!cancelled) timer = setTimeout(poll, 6000);
    }
    void poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open]);

  async function run(action: () => Promise<unknown>) {
    if (running.current) return;
    running.current = true;
    setError("");
    setBusy(true);
    try {
      await action();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete the action.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function change(
    action: string,
    id: string,
    fields: { p_goal?: string; p_budget?: number; p_listing?: string } = {},
  ) {
    await marketplaceSession();
    const result = await marketplaceBrowserClient().rpc("change_funded_request", {
      p_action: action,
      p_id: id,
      ...fields,
    });
    if (result.error)
      throw new Error(result.error.code.startsWith("PT") ? result.error.message : "Could not update the request.");
  }

  async function setupPurchase() {
    if (!purchase?.canStart || !testnetWallet || !address) return;
    if (!context?.wallet || !isAddressEqual(context.wallet, address)) await linkWallet();
    const result = await marketplaceBrowserClient().rpc("prepare_listing_purchase", {
      p_id: crypto.randomUUID(),
      p_negotiation: purchase.negotiationId,
    });
    if (result.error || !result.data) {
      throw new Error(result.error?.code?.startsWith("PT") ? result.error.message : "Could not start checkout.");
    }
    setVaultDetails(result.data);
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!walletEnabled) return;
    const form = new FormData(event.currentTarget);
    const goal = String(form.get("goal") ?? "").trim();
    const budget = parseHbar(String(form.get("budget") ?? "").trim());
    if (goal.length < 2 || !budget) {
      setError("Enter what you need and a positive budget in HBAR.");
      return;
    }
    void run(async () => {
      if (!address || !testnetWallet) throw new Error("Connect a Hedera Testnet wallet.");
      if (!context?.wallet || !isAddressEqual(context.wallet, address)) await linkWallet();
      const id = crypto.randomUUID();
      await change("draft", id, { p_goal: goal, p_budget: budget });
      setVaultDetails(id);
    });
  }

  const buyerRequests = context?.requests.filter(r => r.mine) ?? [];
  const requests = purchase
    ? buyerRequests.filter(r => r.listing === purchase.listingId)
    : side === "buy"
      ? buyerRequests
      : (context?.requests.filter(r => !r.mine) ?? []);
  const active = buyerRequests.find(r =>
    ["draft", "funding", "funded", "negotiating", "escrow_pending", "review"].includes(r.state),
  );
  return (
    <details
      className={styles.fundingSection}
      open={open}
      onToggle={event => {
        const expanded = event.currentTarget.open;
        setOpen(expanded);
        const url = new URL(window.location.href);
        const hash = expanded ? "#funded-requests" : "";
        if (url.hash === hash || (!expanded && url.hash !== "#funded-requests")) return;
        url.hash = hash;
        window.history.replaceState(window.history.state, "", url);
      }}
      id="funded-requests"
    >
      <summary>
        {purchase
          ? `Checkout · ${formatHbar(purchase.price)}`
          : side === "buy"
            ? "Orders & funded requests"
            : "Orders & payouts"}
      </summary>
      {open && (
        <div className={styles.negotiationForm}>
          {walletEnabled ? (
            <WalletConnection buttonClassName={styles.secondary} />
          ) : (
            <p>Wallet transactions are paused on this deployment.</p>
          )}
          {walletEnabled &&
            side === "sell" &&
            address &&
            (!context?.wallet || !isAddressEqual(context.wallet, address)) && (
              <button type="button" className={styles.secondary} disabled={busy} onClick={() => void run(linkWallet)}>
                Verify payout wallet
              </button>
            )}
          {side === "sell" && context?.wallet && <SellerClaims wallet={context.wallet} enabled={walletEnabled} />}
          {purchase && active && !requests.includes(active) && (
            <Link href="/get#funded-requests" className={styles.listingLink}>
              Manage your active order in Get
            </Link>
          )}
          {purchase?.canStart && !active && !requests.some(r => r.negotiation === purchase.negotiationId) && (
            <button
              className={styles.primary}
              type="button"
              disabled={!testnetWallet || busy}
              onClick={() => void run(setupPurchase)}
            >
              Start checkout
            </button>
          )}
          {side === "buy" && !purchase && !active && (
            <form className={styles.negotiationForm} onSubmit={create}>
              <h3>Fund a missing item</h3>
              <label className={styles.field}>
                What’s missing?
                <input
                  key={missing}
                  name="goal"
                  defaultValue={missing}
                  maxLength={240}
                  required
                  disabled={!walletEnabled}
                />
              </label>
              <label className={styles.field}>
                Maximum price in HBAR
                <input name="budget" maxLength={25} inputMode="decimal" required disabled={!walletEnabled} />
              </label>
              <button className={styles.primary} disabled={!testnetWallet || busy} type="submit">
                Set up funded request
              </button>
            </form>
          )}
          {side === "sell" && context && requests.length === 0 && <p>No funded requests are open.</p>}
          {requests.map(request => (
            <article className={styles.negotiations} key={request.id}>
              <h3>{request.goal}</h3>
              <p>
                {!request.escrowHash && `${stateLabel[request.state]} · `}
                {formatHbar(Number(request.amount ?? request.budget))}
              </p>
              {request.reserveHash && (
                <a className={styles.listingLink} href={hashscanTransaction(request.reserveHash)}>
                  Funding receipt on HashScan
                </a>
              )}
              {request.escrowHash && (
                <>
                  <OrderSettlement
                    requestId={request.id}
                    buyerWallet={request.buyerWallet}
                    escrowHash={request.escrowHash}
                    expectedAmount={request.amount}
                    walletEnabled={walletEnabled}
                  />
                  <a className={styles.listingLink} href={hashscanTransaction(request.escrowHash)}>
                    Escrow receipt on HashScan
                  </a>
                </>
              )}
              {walletEnabled &&
                side === "buy" &&
                request.buyerWallet &&
                (vaultDetails === request.id || request.state === "draft" ? (
                  <VaultSetup
                    request={{ ...request, buyerWallet: request.buyerWallet }}
                    executor={executor}
                    publish={() => run(() => change("publish", request.id))}
                    purchase={Boolean(purchase)}
                    onRefresh={load}
                  />
                ) : (
                  <button className={styles.secondary} type="button" onClick={() => setVaultDetails(request.id)}>
                    Open testnet vault
                  </button>
                ))}
              {walletEnabled &&
                side === "sell" &&
                request.state === "funded" &&
                context?.wallet &&
                Boolean(context.listings.length) && (
                  <form
                    className={styles.negotiationForm}
                    onSubmit={event => {
                      event.preventDefault();
                      const listing = String(new FormData(event.currentTarget).get("listing") ?? "");
                      void run(() => change("match", request.id, { p_listing: listing }));
                    }}
                  >
                    <label className={styles.field}>
                      Your listing
                      <select name="listing" required defaultValue="">
                        <option value="" disabled>
                          Choose an item
                        </option>
                        {context.listings.map(l => (
                          <option key={l.id} value={l.id}>
                            {l.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button className={styles.primary} type="submit" disabled={busy}>
                      Have my agent negotiate
                    </button>
                  </form>
                )}
            </article>
          ))}
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
        </div>
      )}
    </details>
  );
}
