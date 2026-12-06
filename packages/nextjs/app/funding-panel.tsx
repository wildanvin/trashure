"use client";

import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ActivityCard, type ActivityStatus } from "./activity-card";
import { OrderSettlement, SellerClaims } from "./funding-settlement";
import styles from "./marketplace.module.css";
import { NegotiationActivity } from "./negotiation-activity";
import { WalletConnection } from "./wallet-connection";
import { type Address, type Hex, encodeFunctionData, isAddressEqual, zeroAddress } from "viem";
import { useAccount, usePublicClient, useSendTransaction } from "wagmi";
import { reconcileWalletOutcome } from "~~/lib/funding/client";
import {
  atomicVaultAddress,
  fundedRequestIds,
  fundingChain,
  hashscanTransaction,
  projectVault,
  tinybarToRpc,
  vaultAbi,
} from "~~/lib/funding/protocol";
import { useWalletLink } from "~~/lib/funding/use-wallet-link";
import { formatHbar, parseHbar } from "~~/lib/marketplace";
import { existingMarketplaceSession, marketplaceBrowserClient, marketplaceSession } from "~~/lib/marketplace-session";

type FundingRequest = {
  id: string;
  packId?: string;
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
export type ListingPurchase = { listingId: string; price: number };
type FundingContext = {
  wallet: Address | null;
  listings: { id: string; title: string }[];
  requests: FundingRequest[];
};
type BuildPack = {
  id: string;
  title: string;
  budget: string;
  perOrderCap: string;
  buyerWallet: Address | null;
  expires: number;
  published: boolean;
  cancelled: boolean;
  freeCount: number;
  requests: Pick<FundingRequest, "id" | "state">[];
};

const stateLabel = {
  draft: "Setup needed",
  funding: "Confirming HBAR reserve",
  funded: "Waiting for a seller",
  negotiating: "Negotiating",
  escrow_pending: "Confirming escrow",
  escrowed: "In escrow",
  expired: "Expired",
  cancelled: "Cancelled",
  failed: "Funding failed",
  review: "Checking transaction",
};

const vaultTransactionKey = (id: string) => `trashure:vault-transaction:${id}`;
const formatVaultBalance = (amount: bigint) => (amount === 0n ? "0 HBAR" : formatHbar(amount));

function fundedProjectCall(salt: Hex, executor: Address, limit: bigint, expiry: number) {
  return encodeFunctionData({
    abi: vaultAbi,
    functionName: "openFundedProject",
    args: [salt, executor, limit, BigInt(expiry + 900)],
  });
}

function useVaultSigner() {
  const ledger = usePublicClient({ chainId: fundingChain.id });
  const { sendTransactionAsync } = useSendTransaction();

  async function sign(wallet: Address, vault: Address, storageKey: string, data: Hex, value?: bigint) {
    if (!ledger || localStorage.getItem(storageKey)) throw new Error("Wallet or vault transaction unavailable");
    if ((await ledger.getChainId()) !== fundingChain.id) throw new Error("Switch to Hedera Testnet");
    const hash = await sendTransactionAsync({ account: wallet, to: vault, data, value, chainId: fundingChain.id });
    localStorage.setItem(storageKey, hash);
    const receipt = await ledger.waitForTransactionReceipt({ hash, timeout: 20_000 });
    return receipt.status === "success";
  }

  return { ledger, sign };
}

function VaultSetup({
  request,
  executor,
  publish,
  purchase,
  packCap,
  busy,
  onRefresh,
}: {
  request: Pick<FundingRequest, "id" | "packId" | "budget" | "expires" | "state" | "reserveHash" | "escrowHash"> & {
    buyerWallet: Address;
  };
  executor: Address;
  publish: () => Promise<unknown>;
  purchase: boolean;
  packCap?: string;
  busy: boolean;
  onRefresh: () => Promise<unknown>;
}) {
  const { address, chainId } = useAccount();
  const { ledger, sign: submitVaultTransaction } = useVaultSigner();
  const [step, setStep] = useState<"open" | "create" | "deposit" | "approve" | "publish">();
  const [vault, setVault] = useState<Address>();
  const [available, setAvailable] = useState(0n);
  const [checking, setChecking] = useState(false);
  const [reserveState, setReserveState] = useState<number>();
  const [authorized, setAuthorized] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const budget = BigInt(request.budget);
  const limit = BigInt(packCap ?? request.budget);
  const approvalExpiry = BigInt(request.expires + 900);
  const ids = fundedRequestIds(request.id, request.buyerWallet, request.packId);
  const storageKey = vaultTransactionKey(request.packId ?? request.id);
  const connected = address && isAddressEqual(address, request.buyerWallet) && chainId === fundingChain.id;
  const setupExpired = request.expires <= Date.now() / 1000 + 120;

  async function refresh(showResult = false) {
    if (!ledger) return;
    setMessage("");
    try {
      let reverted = false;
      const hash = localStorage.getItem(storageKey) as Hex | null;
      if (hash) {
        const receipt = await ledger.getTransactionReceipt({ hash });
        localStorage.removeItem(storageKey);
        reverted = receipt.status === "reverted";
        if (reverted) setMessage("The last vault transaction reverted.");
      }
      const vault = await projectVault(ledger, ids.projectId);
      const contract = { address: vault, abi: vaultAbi } as const;
      const [project, authorization, reserve] = await Promise.all([
        ledger.readContract({ ...contract, functionName: "projects", args: [ids.projectId] }),
        ledger.readContract({ ...contract, functionName: "authorizations", args: [ids.projectId] }),
        request.reserveHash && !request.escrowHash
          ? ledger.readContract({ ...contract, functionName: "fundedRequests", args: [ids.requestId] })
          : undefined,
      ]);
      setVault(vault);
      setReserveState(reserve?.[4]);
      const agentAuthorized =
        isAddressEqual(authorization[0], executor) &&
        authorization[1] >= budget &&
        authorization[2] >= limit &&
        authorization[3] >= approvalExpiry;
      setAvailable(project[1]);
      setAuthorized(authorization[0] !== zeroAddress);
      if (isAddressEqual(project[0], zeroAddress)) setStep(vault === atomicVaultAddress ? "open" : "create");
      else if (!isAddressEqual(project[0], request.buyerWallet)) throw new Error("Vault belongs to another wallet");
      else if (project[1] < budget) setStep("deposit");
      else if (!agentAuthorized) setStep("approve");
      else setStep("publish");
      if (reserve?.[4] === 2 && request.state !== "cancelled") {
        if (await reconcileWalletOutcome(request.id, "cancelled")) {
          await onRefresh();
          if (showResult) setMessage("Hedera confirmed the reserve was cancelled.");
        } else setMessage("Hedera confirmed cancellation. Check the vault again to update the request.");
      } else if (showResult && !reverted) {
        setMessage(
          `Checked on Hedera. ${formatVaultBalance(project[1])} available, ${formatVaultBalance(project[2])} reserved, ${formatVaultBalance(project[3])} in escrow.`,
        );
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

  async function checkVault() {
    setChecking(true);
    try {
      await refresh(true);
    } finally {
      setChecking(false);
    }
  }

  useEffect(() => {
    void refresh();
    // The stable request ID and ledger determine the vault reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request.id, request.state, ledger]);

  async function sign(data: Hex, value?: bigint) {
    if (!vault || !connected) throw new Error("Wallet or vault transaction unavailable");
    return submitVaultTransaction(request.buyerWallet, vault, storageKey, data, value);
  }

  async function run(action: "setup" | "revoke" | "withdraw" | "release" | "cancel") {
    if (busy || pending || checking || !connected) return;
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
      } else if (!setupExpired && step === "open") {
        const funded = await sign(
          fundedProjectCall(ids.projectSalt, executor, limit, request.expires),
          budget * tinybarToRpc,
        );
        if (funded) await publish();
      } else if (!setupExpired && step === "create") {
        await sign(encodeFunctionData({ abi: vaultAbi, functionName: "createProject", args: [ids.projectSalt] }));
      } else if (!setupExpired && step === "deposit") {
        await sign(
          encodeFunctionData({ abi: vaultAbi, functionName: "deposit", args: [ids.projectId] }),
          (budget - available) * tinybarToRpc,
        );
      } else if (!setupExpired && step === "approve") {
        const approved = await sign(
          encodeFunctionData({
            abi: vaultAbi,
            functionName: "authorizeAgent",
            args: [ids.projectId, executor, budget, limit, approvalExpiry],
          }),
        );
        if (purchase && approved) await publish();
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
    open: packCap
      ? `Fund build pack · ${formatHbar(budget)}`
      : purchase
        ? `Fund purchase · ${formatHbar(budget)}`
        : `Fund and publish · ${formatHbar(budget)}`,
    create: "Create testnet vault",
    deposit: available < budget ? `Deposit ${formatHbar(Number(budget - available))}` : "Deposit HBAR",
    approve: packCap
      ? `Approve pack up to ${formatHbar(budget)}`
      : purchase
        ? `Approve & buy for ${formatHbar(budget)}`
        : `Authorize up to ${formatHbar(budget)}`,
    publish: packCap
      ? "Submit build pack"
      : purchase
        ? `Fund purchase for ${formatHbar(budget)}`
        : "Publish funded request",
  };
  const explanations = {
    open: "One Testnet approval deposits your budget and sets the maximum I can spend.",
    create: packCap ? "Create one vault for the entire build." : "Set up a vault for this order.",
    deposit: "Move the purchase budget into your vault.",
    approve: purchase
      ? packCap
        ? "Authorize me to submit the purchases and missing-item requests you selected."
        : "Approve the posted price so Trashure can put it into escrow."
      : "Let the worker spend up to this amount on this request.",
    publish: purchase
      ? packCap
        ? "Queue each part separately within the shared limit."
        : "Move the agreed amount into escrow for pickup."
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
              <button
                className={styles.primary}
                disabled={busy || pending || checking}
                type="button"
                onClick={() => void run("setup")}
              >
                {busy || pending ? "Waiting…" : labels[step]}
              </button>
            </div>
          )
        ))}
      <details className={styles.vaultTools}>
        <summary>Manage vault</summary>
        <p>{formatVaultBalance(available)} available</p>
        <div className={styles.actions}>
          <button
            className={styles.secondary}
            disabled={!ledger || pending || checking}
            type="button"
            onClick={() => void checkVault()}
          >
            {checking ? "Checking vault…" : "Check vault"}
          </button>
          {authorized && !request.packId && (
            <button
              className={styles.secondary}
              disabled={pending || checking}
              type="button"
              onClick={() => void run("revoke")}
            >
              Revoke agent
            </button>
          )}
          {available > 0n && !request.packId && (
            <button
              className={styles.secondary}
              disabled={pending || checking}
              type="button"
              onClick={() => void run("withdraw")}
            >
              Withdraw available HBAR
            </button>
          )}
          {reserveState === 1 && request.state === "funded" && request.expires > Date.now() / 1000 && (
            <button
              className={styles.secondary}
              disabled={pending || checking}
              type="button"
              onClick={() => void run("cancel")}
            >
              Cancel funded request
            </button>
          )}
          {reserveState === 1 && request.expires <= Date.now() / 1000 && (
            <button
              className={styles.secondary}
              disabled={pending || checking}
              type="button"
              onClick={() => void run("release")}
            >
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
  focusPack,
  walletEnabled,
}: {
  side: "buy" | "sell";
  executor: Address;
  missing?: string;
  purchase?: ListingPurchase;
  focusPack?: string;
  walletEnabled: boolean;
}) {
  const { address, connected: testnetWallet, linkWallet } = useWalletLink(walletEnabled);
  const { sign: submitVaultTransaction } = useVaultSigner();
  const [open, setOpen] = useState(Boolean(missing || focusPack));
  const [context, setContext] = useState<FundingContext>();
  const [settlementStatuses, setSettlementStatuses] = useState<Record<string, ActivityStatus>>({});
  const [packs, setPacks] = useState<BuildPack[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [vaultDetails, setVaultDetails] = useState<string>();
  const running = useRef(false);
  const updateSettlementStatus = useCallback((id: string, status: ActivityStatus) => {
    setSettlementStatuses(previous =>
      previous[id]?.label === status.label && previous[id]?.tone === status.tone
        ? previous
        : { ...previous, [id]: status },
    );
  }, []);

  useEffect(() => {
    function openRequestedPanel() {
      if (missing || focusPack || window.location.hash === "#funded-requests") setOpen(true);
    }
    openRequestedPanel();
    window.addEventListener("hashchange", openRequestedPanel);
    return () => window.removeEventListener("hashchange", openRequestedPanel);
  }, [missing, focusPack]);

  const load = useCallback(async () => {
    const result = await marketplaceBrowserClient().rpc("funding_context");
    if (result.error) throw new Error("Funded requests are unavailable.");
    const next: FundingContext = result.data;
    setContext(next);
    if (side === "buy" && !purchase) {
      if (await existingMarketplaceSession()) {
        const builds = await marketplaceBrowserClient().rpc("read_build_packs");
        if (!builds.error) setPacks(builds.data ?? []);
        else if (focusPack) throw new Error("The build checkout could not be loaded.");
      } else {
        setPacks([]);
      }
    }
    return next;
  }, [side, purchase, focusPack]);

  useEffect(() => {
    if (!open && side !== "sell") return;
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
  }, [open, side, load]);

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

  async function changePack(id: string, action: "publish" | "cancel") {
    const result = await marketplaceBrowserClient().rpc("change_build_pack", { p_id: id, p_action: action });
    if (result.error)
      throw new Error(result.error.code?.startsWith("PT") ? result.error.message : "Could not update the build pack.");
  }

  async function setupPurchase() {
    if (!purchase || !testnetWallet || !address) return;
    if (!context?.wallet || !isAddressEqual(context.wallet, address)) await linkWallet();
    const result = await marketplaceBrowserClient().rpc("prepare_listing_buy", {
      p_id: crypto.randomUUID(),
      p_listing: purchase.listingId,
      p_price: purchase.price,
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
      const request = (await load()).requests.find(row => row.id === id && row.mine);
      if (!request?.buyerWallet || !isAddressEqual(request.buyerWallet, address) || request.state !== "draft") {
        throw new Error("The request could not be prepared for this wallet.");
      }
      const { projectSalt } = fundedRequestIds(id, address);
      const storageKey = vaultTransactionKey(id);
      try {
        const funded = await submitVaultTransaction(
          address,
          atomicVaultAddress,
          storageKey,
          fundedProjectCall(projectSalt, executor, BigInt(budget), request.expires),
          BigInt(budget) * tinybarToRpc,
        );
        if (!funded) throw new Error("Funding reverted");
      } catch {
        throw new Error(
          localStorage.getItem(storageKey)
            ? "Check the vault for the transaction result before continuing."
            : "The request was saved. Open it below to retry funding.",
        );
      }
      await change("publish", id);
    });
  }

  const buyerRequests = context?.requests.filter(r => r.mine) ?? [];
  const requests = purchase
    ? buyerRequests.filter(r => r.listing === purchase.listingId)
    : side === "buy"
      ? buyerRequests.filter(r => !focusPack || r.packId === focusPack)
      : (context?.requests.filter(r => r.matching && !r.mine) ?? []);
  const buyerBoard =
    side === "sell" ? (context?.requests.filter(r => !r.mine && !r.matching && r.state === "funded") ?? []) : [];
  const active = buyerRequests.find(
    r => !r.packId && ["draft", "funding", "funded", "negotiating", "escrow_pending", "review"].includes(r.state),
  );
  const requestGroups = side === "sell" ? [{ title: "Your orders", rows: requests }] : [{ title: "", rows: requests }];
  return (
    <>
      {side === "sell" && (
        <section id="buyer-requests" className={styles.activityList} aria-labelledby="buyer-requests-heading">
          <div className={styles.sectionHeading}>
            <h2 id="buyer-requests-heading">Funded buyer requests</h2>
          </div>
          {context ? (
            buyerBoard.length ? (
              <>
                <p>Have one of these items? Match your listing and I’ll negotiate for you.</p>
                {buyerBoard.map(request => (
                  <ActivityCard
                    key={request.id}
                    title={request.goal}
                    amount={`Up to ${formatHbar(BigInt(request.budget))}`}
                    status={{ label: "Open to match", tone: "active" }}
                  >
                    <p>
                      Open until{" "}
                      {new Date(request.expires * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.
                    </p>
                    {walletEnabled && context.wallet && context.listings.length > 0 ? (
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
                              Choose a paid listing
                            </option>
                            {context.listings.map(listing => (
                              <option key={listing.id} value={listing.id}>
                                {listing.title}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button className={styles.primary} type="submit" disabled={busy}>
                          Ask me to negotiate
                        </button>
                      </form>
                    ) : (
                      walletEnabled && (
                        <p>Publish a paid listing with a verified payout wallet to match this request.</p>
                      )
                    )}
                  </ActivityCard>
                ))}
              </>
            ) : (
              <p>No funded requests are open right now.</p>
            )
          ) : (
            <p role="status">{error || "Checking for open requests…"}</p>
          )}
          {error && context && !open && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
        </section>
      )}
      {side === "sell" && (
        <div className={styles.sectionHeading}>
          <h2>Your selling activity</h2>
        </div>
      )}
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
            ? `Buy for ${formatHbar(purchase.price)}`
            : side === "buy"
              ? "Orders & funded requests"
              : "Orders & payouts"}
        </summary>
        {open && (
          <div className={styles.negotiationForm}>
            {walletEnabled && !testnetWallet && <WalletConnection buttonClassName={styles.secondary} />}
            {!walletEnabled && <p>Wallet transactions are paused on this deployment.</p>}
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
            {purchase && !active && !requests.some(r => !["expired", "cancelled", "failed"].includes(r.state)) && (
              <button
                className={styles.primary}
                type="button"
                disabled={!testnetWallet || busy || !context}
                onClick={() => void run(setupPurchase)}
              >
                Start purchase
              </button>
            )}
            {focusPack && packs && !packs.some(pack => pack.id === focusPack) && (
              <p role="status">This build checkout is unavailable in this browser session.</p>
            )}
            {side === "buy" &&
              !purchase &&
              (packs ?? [])
                .filter(pack => !focusPack || pack.id === focusPack)
                .map(pack => (
                  <article className={styles.negotiations} key={pack.id}>
                    <h3>{pack.title}</h3>
                    <p>
                      {pack.cancelled ? "Pack cancelled" : pack.published ? "Pack submitted" : "Build pack checkout"}
                      {` · ${formatHbar(Number(pack.budget))}`}
                    </p>
                    <p>
                      {pack.requests.length} paid purchases or funded requests
                      {pack.freeCount > 0 ? ` · ${pack.freeCount} free pickups` : ""}
                    </p>
                    {pack.published && pack.freeCount > 0 && (
                      <p>Free parts are held for pickup. Open each listing to view its hold.</p>
                    )}
                    {walletEnabled && pack.buyerWallet && Number(pack.budget) > 0 && (
                      <VaultSetup
                        request={{
                          ...pack,
                          buyerWallet: pack.buyerWallet,
                          state: pack.cancelled ? "cancelled" : pack.published ? "funded" : "draft",
                          reserveHash: null,
                          escrowHash: null,
                        }}
                        executor={executor}
                        publish={() => run(() => changePack(pack.id, "publish"))}
                        purchase
                        packCap={pack.perOrderCap}
                        busy={busy}
                        onRefresh={load}
                      />
                    )}
                    {walletEnabled && !pack.published && !pack.cancelled && (
                      <div className={styles.actions}>
                        {Number(pack.budget) === 0 && pack.expires > Date.now() / 1000 + 120 && (
                          <button
                            className={styles.primary}
                            type="button"
                            disabled={busy}
                            onClick={() => void run(() => changePack(pack.id, "publish"))}
                          >
                            Reserve all free parts
                          </button>
                        )}
                        <button
                          className={styles.textButton}
                          type="button"
                          disabled={busy}
                          onClick={() => void run(() => changePack(pack.id, "cancel"))}
                        >
                          Cancel pack setup
                        </button>
                      </div>
                    )}
                  </article>
                ))}
            {side === "buy" && !purchase && !active && !focusPack && (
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
                  {busy ? "Waiting for funding…" : "Fund and publish request"}
                </button>
              </form>
            )}
            {side === "sell" && context && requests.length === 0 && <p>No orders yet.</p>}
            {requestGroups
              .filter(group => group.rows.length > 0)
              .map(group => (
                <section className={styles.activityList} key={group.title} aria-label={group.title || "Order activity"}>
                  {group.title && <h3>{group.title}</h3>}
                  {group.rows.map(request => (
                    <ActivityCard
                      key={request.id}
                      title={request.goal}
                      amount={formatHbar(Number(request.amount ?? request.budget))}
                      status={
                        request.escrowHash && settlementStatuses[request.id]
                          ? settlementStatuses[request.id]
                          : {
                              label:
                                request.packId && request.state === "draft"
                                  ? "In build pack"
                                  : stateLabel[request.state],
                              tone: [
                                "draft",
                                "funding",
                                "funded",
                                "negotiating",
                                "escrow_pending",
                                "escrowed",
                              ].includes(request.state)
                                ? "active"
                                : "neutral",
                            }
                      }
                      initiallyOpen={request.state === "draft" && !request.packId}
                    >
                      {request.reserveHash && (
                        <a className={styles.listingLink} href={hashscanTransaction(request.reserveHash)}>
                          Funding receipt on HashScan
                        </a>
                      )}
                      {side === "buy" && !purchase && request.negotiation && !request.escrowHash && (
                        <NegotiationActivity negotiationId={request.negotiation} />
                      )}
                      {request.escrowHash && (
                        <>
                          <OrderSettlement
                            requestId={request.id}
                            packId={request.packId}
                            buyerWallet={request.buyerWallet}
                            escrowHash={request.escrowHash}
                            expectedAmount={request.amount}
                            walletEnabled={walletEnabled}
                            onStatusChange={updateSettlementStatus}
                          />
                          {settlementStatuses[request.id]?.label === "Awaiting pickup" && (
                            <a className={styles.secondary} href={`${purchase ? "/get" : ""}#pickup-${request.id}`}>
                              Arrange pickup
                            </a>
                          )}
                          <a className={styles.listingLink} href={hashscanTransaction(request.escrowHash)}>
                            Escrow receipt on HashScan
                          </a>
                        </>
                      )}
                      {walletEnabled &&
                        side === "buy" &&
                        request.listing &&
                        !request.packId &&
                        !request.negotiation &&
                        request.state === "draft" && (
                          <button
                            className={styles.textButton}
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void run(async () => {
                                const { error } = await marketplaceBrowserClient().rpc("abandon_listing_buy", {
                                  p_id: request.id,
                                });
                                if (error)
                                  throw new Error(
                                    error.code?.startsWith("PT") ? error.message : "Could not cancel this purchase.",
                                  );
                              })
                            }
                          >
                            Cancel purchase setup
                          </button>
                        )}
                      {walletEnabled &&
                        side === "buy" &&
                        request.buyerWallet &&
                        (!request.packId || request.state !== "draft") &&
                        (vaultDetails === request.id || request.state === "draft" ? (
                          <VaultSetup
                            request={{ ...request, buyerWallet: request.buyerWallet }}
                            executor={executor}
                            publish={() => run(() => change("publish", request.id))}
                            purchase={Boolean(request.listing && !request.negotiation)}
                            busy={busy}
                            onRefresh={load}
                          />
                        ) : (
                          <button
                            className={styles.secondary}
                            type="button"
                            onClick={() => setVaultDetails(request.id)}
                          >
                            Open testnet vault
                          </button>
                        ))}
                    </ActivityCard>
                  ))}
                </section>
              ))}
            {error && (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            )}
          </div>
        )}
      </details>
    </>
  );
}
