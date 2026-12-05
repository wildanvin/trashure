"use client";

import { useEffect, useRef, useState } from "react";
import type { ActivityStatus } from "./activity-card";
import styles from "./marketplace.module.css";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type Address,
  BaseError,
  type Hex,
  InsufficientFundsError,
  type TransactionReceipt,
  UnauthorizedProviderError,
  UserRejectedRequestError,
  encodeFunctionData,
  isAddressEqual,
  parseEventLogs,
} from "viem";
import { useAccount, usePublicClient, useSendTransaction } from "wagmi";
import { reconcileWalletOutcome } from "~~/lib/funding/client";
import { fundedRequestIds, fundingChain, hashscanTransaction, vaultAbi, vaultAddress } from "~~/lib/funding/protocol";
import { formatHbar } from "~~/lib/marketplace";

const contract = { address: vaultAddress, abi: vaultAbi } as const;
const settlementKey = "trashure-testnet-settlement";
const validHash = (value: string): value is Hex => /^0x[0-9a-fA-F]{64}$/.test(value);
const vaultLogs = (receipt: TransactionReceipt) =>
  receipt.logs.filter(log => isAddressEqual(log.address, vaultAddress));
const gasMessage = "Add Hedera Testnet HBAR to this wallet for transaction fees, then try again.";

function ReceiptLink({ hash, children }: { hash: Hex; children: React.ReactNode }) {
  return (
    <a href={hashscanTransaction(hash)} className={styles.listingLink}>
      {children}
    </a>
  );
}

function useSettlementWrite(
  key: string,
  wallet: Address,
  enabled: boolean,
  matches: (receipt: TransactionReceipt) => boolean,
) {
  const ledger = usePublicClient({ chainId: fundingChain.id });
  const { sendTransactionAsync } = useSendTransaction();
  const queryClient = useQueryClient();
  const [submission, setSubmission] = useState<{ key: string; hash: Hex }>();
  const [readyKey, setReadyKey] = useState<string>();
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const storageKey = `${settlementKey}:${key}`;
  const hash = submission?.key === key ? submission.hash : undefined;

  useEffect(() => {
    const saved = localStorage.getItem(storageKey);
    setSubmission(saved && validHash(saved) ? { key, hash: saved } : undefined);
    setReadyKey(key);
  }, [key, storageKey]);

  const receipt = useQuery({
    queryKey: [settlementKey, "receipt", key, hash],
    enabled: Boolean(hash && ledger),
    queryFn: async () => {
      const result = await ledger!.getTransactionReceipt({ hash: hash! });
      if (result.status === "reverted") return "reverted";
      return result.to &&
        isAddressEqual(result.to, vaultAddress) &&
        isAddressEqual(result.from, wallet) &&
        matches(result)
        ? "confirmed"
        : "unverified";
    },
    retry: false,
    refetchInterval: query => (query.state.data ? false : 5000),
  });

  useEffect(() => {
    if (receipt.data === "confirmed") {
      void queryClient.invalidateQueries({ queryKey: [settlementKey, "balance"] });
      void queryClient.invalidateQueries({ queryKey: [settlementKey, "order"] });
    }
  }, [receipt.data, hash, queryClient]);

  const awaitingReceipt = Boolean(hash && !receipt.data);
  const blocked = lock.current || writing || awaitingReceipt || readyKey !== key || receipt.data === "unverified";

  async function send(data: Hex) {
    if (!enabled || !ledger || blocked || lock.current) return;
    const stored = localStorage.getItem(storageKey);
    if (stored && stored !== hash && validHash(stored)) {
      setSubmission({ key, hash: stored });
      return;
    }

    lock.current = true;
    setWriting(true);
    setError("");
    try {
      const [chainId, walletBalance] = await Promise.all([ledger.getChainId(), ledger.getBalance({ address: wallet })]);
      if (chainId !== fundingChain.id) {
        setError("Switch your wallet to Hedera Testnet and try again.");
        return;
      }
      if (walletBalance === 0n) {
        setError(gasMessage);
        return;
      }
      await ledger.call({ account: wallet, to: vaultAddress, data });
      const tx = await sendTransactionAsync({ account: wallet, to: vaultAddress, data, chainId: fundingChain.id });
      localStorage.setItem(storageKey, tx);
      setSubmission({ key, hash: tx });
    } catch (failure) {
      const cause =
        failure instanceof BaseError
          ? failure.walk(
              error =>
                error instanceof InsufficientFundsError ||
                error instanceof UserRejectedRequestError ||
                error instanceof UnauthorizedProviderError,
            )
          : failure;
      setError(
        cause instanceof InsufficientFundsError
          ? gasMessage
          : cause instanceof UserRejectedRequestError
            ? "You dismissed the wallet request. Try again when you’re ready."
            : cause instanceof UnauthorizedProviderError
              ? "Disconnect Trashure in your wallet, reconnect this account on Hedera Testnet, and try again."
              : "The wallet action did not complete. Check the current order or balance and try again.",
      );
      void queryClient.invalidateQueries({ queryKey: [settlementKey, "balance"] });
      void queryClient.invalidateQueries({ queryKey: [settlementKey, "order"] });
    } finally {
      setWriting(false);
      lock.current = false;
    }
  }

  const message = writing
    ? "Waiting for wallet…"
    : awaitingReceipt
      ? "Waiting for the Hedera receipt…"
      : receipt.data === "reverted"
        ? "The transaction reverted."
        : receipt.data === "unverified"
          ? "The receipt could not be verified."
          : error;

  return { send, blocked, message, hash, outcome: receipt.data };
}

export function OrderSettlement({
  requestId,
  packId,
  escrowHash,
  buyerWallet,
  expectedAmount,
  walletEnabled,
  onStatusChange,
}: {
  requestId: string;
  packId?: string;
  escrowHash: string;
  buyerWallet: Address | null;
  expectedAmount: string | null;
  walletEnabled: boolean;
  onStatusChange?: (id: string, status: ActivityStatus) => void;
}) {
  const ledger = usePublicClient({ chainId: fundingChain.id });
  const source = useQuery({
    queryKey: [settlementKey, "conversion", escrowHash, requestId, packId, buyerWallet, expectedAmount],
    enabled: Boolean(ledger && validHash(escrowHash)),
    queryFn: async () => {
      const receipt = await ledger!.getTransactionReceipt({ hash: escrowHash as Hex });
      const [converted, ...rest] = parseEventLogs({
        abi: vaultAbi,
        eventName: "RequestConverted",
        logs: vaultLogs(receipt),
      });
      if (
        receipt.status !== "success" ||
        !receipt.to ||
        !isAddressEqual(receipt.to, vaultAddress) ||
        !converted ||
        rest.length ||
        String(converted.args.amount) !== expectedAmount
      ) {
        throw new Error("Invalid escrow receipt");
      }
      if (buyerWallet) {
        const ids = fundedRequestIds(requestId, buyerWallet, packId);
        if (
          converted.args.orderId !== ids.orderId ||
          converted.args.projectId !== ids.projectId ||
          converted.args.requestId !== ids.requestId
        )
          throw new Error("Escrow receipt belongs to another order");
      }
      return converted.args;
    },
    staleTime: Infinity,
  });
  const conversion = source.data;
  const order = useQuery({
    queryKey: [settlementKey, "order", conversion?.orderId],
    enabled: Boolean(ledger && conversion),
    queryFn: async () => {
      const [result, block] = await Promise.all([
        ledger!.readContract({ ...contract, functionName: "escrowOrders", args: [conversion!.orderId] }),
        ledger!.getBlock({ blockTag: "latest" }),
      ]);
      const [project, request, seller, amount, expires, , status] = result;
      if (
        project !== conversion!.projectId ||
        request !== conversion!.requestId ||
        amount !== conversion!.amount ||
        status < 1 ||
        status > 3
      )
        throw new Error("Escrow state does not match the receipt");
      return { seller, expires, status, expired: block.timestamp >= expires };
    },
    refetchInterval: query => (query.state.data && query.state.data.status !== 1 ? false : 12_000),
  });

  useQuery({
    queryKey: [settlementKey, "record-collection", requestId],
    enabled: Boolean(walletEnabled && buyerWallet && order.data?.status === 2),
    queryFn: async () => {
      if (!(await reconcileWalletOutcome(requestId, "settled"))) throw new Error("Could not update the listing");
      return true;
    },
    staleTime: Infinity,
  });

  const orderState = order.data;
  const stateUnavailable = source.isError || order.isError;
  useEffect(() => {
    if (!onStatusChange) return;
    if (stateUnavailable) onStatusChange(requestId, { label: "Status unavailable" });
    else if (orderState?.status === 2) onStatusChange(requestId, { label: "Collected", tone: "success" });
    else if (orderState?.status === 3) onStatusChange(requestId, { label: "Refunded" });
    else if (orderState?.expired) onStatusChange(requestId, { label: "Pickup expired" });
    else if (orderState) onStatusChange(requestId, { label: "Awaiting pickup", tone: "active" });
  }, [onStatusChange, orderState, requestId, stateUnavailable]);

  if (source.isError || order.isError) return <p role="status">Hedera order status is temporarily unavailable.</p>;
  if (!order.data || !conversion) return <p role="status">Checking escrow on Hedera…</p>;
  const state = order.data;
  const status =
    state.status === 2
      ? "Collection confirmed"
      : state.status === 3
        ? "Escrow refunded"
        : state.expired
          ? "Pickup deadline passed. The buyer can refund the escrow."
          : buyerWallet
            ? "Awaiting your pickup confirmation"
            : "Waiting for the buyer to confirm pickup";

  return (
    <>
      <p role="status">{status}</p>
      {state.status === 1 && !state.expired && (
        <p>
          {buyerWallet ? "Confirm collection by" : "Buyer confirmation is due by"}{" "}
          {new Date(Number(state.expires) * 1000).toLocaleString()}.
          {!buyerWallet && " Payment becomes claimable after the buyer confirms."}
        </p>
      )}
      {buyerWallet && (
        <BuyerSettlement
          wallet={buyerWallet}
          enabled={walletEnabled}
          orderId={conversion.orderId}
          amount={conversion.amount}
          active={state.status === 1}
          expired={state.expired}
        />
      )}
    </>
  );
}

function BuyerSettlement({
  wallet,
  enabled,
  orderId,
  amount,
  active,
  expired,
}: {
  wallet: Address;
  enabled: boolean;
  orderId: Hex;
  amount: bigint;
  active: boolean;
  expired: boolean;
}) {
  const { address, chainId } = useAccount();
  const [received, setReceived] = useState(false);
  const connected = Boolean(enabled && address && isAddressEqual(address, wallet) && chainId === fundingChain.id);
  const tx = useSettlementWrite(orderId, wallet, connected, receipt =>
    parseEventLogs({
      abi: vaultAbi,
      eventName: ["CollectionConfirmed", "OrderRefunded"],
      logs: vaultLogs(receipt),
    }).some(event => event.args.orderId === orderId && event.args.amount === amount),
  );

  return (
    <>
      {active && enabled && !connected && <p>Connect the buyer’s wallet on Hedera Testnet to continue.</p>}
      {active && connected && !tx.blocked && tx.outcome !== "confirmed" && (
        <>
          {!expired && (
            <label className={styles.assembly}>
              <input type="checkbox" checked={received} onChange={event => setReceived(event.target.checked)} />
              I’ve received the item.
            </label>
          )}
          <button
            type="button"
            className={styles.primary}
            disabled={!expired && !received}
            onClick={() =>
              void tx.send(
                encodeFunctionData({
                  abi: vaultAbi,
                  functionName: expired ? "refundExpiredOrder" : "confirmCollection",
                  args: [orderId],
                }),
              )
            }
          >
            {expired ? "Refund expired escrow" : "Confirm collection"}
          </button>
        </>
      )}
      {tx.message && <p role="status">{tx.message}</p>}
      {tx.hash && tx.outcome === "confirmed" && (
        <ReceiptLink hash={tx.hash}>Settlement receipt on HashScan</ReceiptLink>
      )}
    </>
  );
}

export function SellerClaims({ wallet, enabled }: { wallet: Address; enabled: boolean }) {
  const { address, chainId } = useAccount();
  const ledger = usePublicClient({ chainId: fundingChain.id });
  const connected = Boolean(enabled && address && isAddressEqual(address, wallet) && chainId === fundingChain.id);
  const balance = useQuery({
    queryKey: [settlementKey, "balance", wallet],
    enabled: Boolean(ledger),
    queryFn: () => ledger!.readContract({ ...contract, functionName: "claimablePayments", args: [wallet] }),
    refetchInterval: 12_000,
  });
  const tx = useSettlementWrite(wallet.toLowerCase(), wallet, connected, receipt =>
    parseEventLogs({ abi: vaultAbi, eventName: "PaymentClaimed", logs: vaultLogs(receipt) }).some(
      event => isAddressEqual(event.args.seller, wallet) && event.args.amount > 0n,
    ),
  );
  const amount = balance.data ?? 0n;
  return (
    <section className={styles.payoutCard} aria-label="Seller payouts">
      <h3>Payout balance</h3>
      <p>
        {balance.isError ? (
          "The payout balance is temporarily unavailable."
        ) : balance.isPending ? (
          "Checking payouts on Hedera…"
        ) : amount === 0n ? (
          "No HBAR ready to claim."
        ) : (
          <>
            <strong>{formatHbar(amount)}</strong> ready to claim
          </>
        )}
      </p>
      {amount > 0n && enabled && !connected && <p>Connect the verified payout wallet on Hedera Testnet.</p>}
      {amount > 0n && connected && (
        <button
          type="button"
          className={styles.primary}
          disabled={tx.blocked || balance.isError || balance.isFetching}
          onClick={() => void tx.send(encodeFunctionData({ abi: vaultAbi, functionName: "claimPayment" }))}
        >
          Claim {formatHbar(amount)}
        </button>
      )}
      {tx.message && <p role="status">{tx.message}</p>}
      {tx.hash && tx.outcome === "confirmed" && <ReceiptLink hash={tx.hash}>Payout receipt on HashScan</ReceiptLink>}
    </section>
  );
}
