import { fundedRequestIds, fundingChain, fundingTerms, knownVault, projectVault, vaultAbi } from "./protocol";
import "server-only";
import {
  type Address,
  BaseError,
  ContractFunctionRevertedError,
  type Hex,
  TransactionReceiptNotFoundError,
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  http,
  isAddressEqual,
  keccak256,
  parseEventLogs,
  parseTransaction,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

export type FundingJob = {
  job: string;
  lease: string;
  step: "reserve" | "escrow";
  wire: Hex | null;
  id: string;
  packId?: string;
  buyer: Address;
  goal: string;
  budget: string;
  expires: number;
  seller: Address | null;
  amount: string | null;
  listing: string | null;
  negotiation: string | null;
  collectBy: number | null;
};

const transport = http(process.env.TRASHURE_FUNDING_RPC_URL || "https://testnet.hashio.io/api", {
  timeout: 7000,
  retryCount: 0,
});
const ledger = createPublicClient({ chain: fundingChain, transport });

export function fundingExecutor() {
  const key = process.env.TRASHURE_TESTNET_EXECUTOR_KEY;
  if (!key || !/^0x[a-fA-F0-9]{64}$/.test(key)) return undefined;
  return privateKeyToAccount(key as Hex);
}

export function fundingSecret() {
  const secret = process.env.TRASHURE_FUNDING_SECRET;
  return secret && /^[a-f0-9]{64}$/.test(secret) ? secret : undefined;
}

export async function walletOutcome(id: string, buyer: Address, outcome: "cancelled" | "settled", packId?: string) {
  if ((await ledger.getChainId()) !== fundingChain.id) return false;
  const ids = fundedRequestIds(id, buyer, packId);
  const contract = { abi: vaultAbi, address: await projectVault(ledger, ids.projectId) } as const;
  if (outcome === "cancelled") {
    const [project, , , , state] = await ledger.readContract({
      ...contract,
      functionName: "fundedRequests",
      args: [ids.requestId],
    });
    return project === ids.projectId && state === 2;
  }
  const [project, request, , , , , state] = await ledger.readContract({
    ...contract,
    functionName: "escrowOrders",
    args: [ids.orderId],
  });
  return project === ids.projectId && request === ids.requestId && state === 2;
}

function assertPresent<T>(value: T | null, field: string): T {
  if (value === null) throw new Error(`Missing ${field} for escrow`);
  return value;
}

class RejectedCommitment extends Error {}

function commitment(job: FundingJob, vault: Address) {
  const ids = fundedRequestIds(job.id, job.buyer, job.packId);
  const contract = { abi: vaultAbi, address: vault } as const;
  const budget = BigInt(job.budget);
  if (job.step === "reserve") {
    const terms = fundingTerms(vault, ["request", job.id, job.goal, job.budget, String(job.expires)]);
    return {
      ids,
      amount: budget,
      terms,
      expiry: BigInt(job.expires),
      call: {
        ...contract,
        functionName: "createRequest",
        args: [ids.projectId, ids.requestSalt, budget, BigInt(job.expires), terms],
      } as const,
    };
  }

  const seller = assertPresent(job.seller, "seller");
  const amount = BigInt(assertPresent(job.amount, "agreed price"));
  const expiry = BigInt(assertPresent(job.collectBy, "collection deadline"));
  const terms = fundingTerms(vault, [
    "escrow",
    job.id,
    job.negotiation ?? job.id,
    assertPresent(job.listing, "listing"),
    seller,
    String(amount),
    String(expiry),
  ]);
  if (amount <= 0n || amount > budget) throw new RejectedCommitment("Price is outside the funded reserve");
  return {
    ids,
    amount,
    terms,
    expiry,
    call: {
      ...contract,
      functionName: "convertRequestToOrder",
      args: [ids.requestId, ids.orderSalt, seller, amount, expiry, terms],
    } as const,
  };
}

async function receiptFor(hash: Hex) {
  try {
    return await ledger.getTransactionReceipt({ hash });
  } catch (error) {
    if (error instanceof TransactionReceiptNotFoundError) return null;
    throw error;
  }
}

export async function executeFunding(job: FundingJob, stage: (wire: Hex) => Promise<void>) {
  const account = fundingExecutor();
  if (!account) throw new Error("Testnet executor is unavailable");
  if ((await ledger.getChainId()) !== fundingChain.id) throw new Error("Wrong chain");
  try {
    let wire = job.wire;
    const ids = fundedRequestIds(job.id, job.buyer, job.packId);
    const vault = wire ? parseTransaction(wire).to : await projectVault(ledger, ids.projectId);
    if (!vault || !knownVault(vault)) throw new Error("Unknown funding vault");
    const contract = { abi: vaultAbi, address: vault } as const;
    const action = commitment(job, vault);
    if (!wire) {
      if (job.expires <= Math.floor(Date.now() / 1000)) throw new RejectedCommitment("Request deadline passed");
      const data = encodeFunctionData(action.call);
      try {
        if (action.call.functionName === "createRequest") {
          await ledger.simulateContract({ ...action.call, account: account.address });
        } else {
          await ledger.simulateContract({ ...action.call, account: account.address });
        }
      } catch (error) {
        if (
          error instanceof BaseError &&
          error.walk(cause => cause instanceof ContractFunctionRevertedError) instanceof ContractFunctionRevertedError
        ) {
          throw new RejectedCommitment("Contract rejected the commitment");
        }
        throw error;
      }
      const [gasEstimate, gasPrice, nonce, balance] = await Promise.all([
        ledger.estimateGas({ to: vault, data, account: account.address }),
        ledger.getGasPrice(),
        ledger.getTransactionCount({ address: account.address, blockTag: "pending" }),
        ledger.getBalance({ address: account.address }),
      ]);
      const gas = (gasEstimate * 13n) / 10n;
      if (gas > 450_000n) throw new RejectedCommitment("Unexpected transaction gas");
      // Requote on the next attempt while there is no signed transaction to reconcile.
      if (balance < gas * gasPrice) return { outcome: "retry" } as const;
      wire = await account.signTransaction({
        chainId: fundingChain.id,
        type: "legacy",
        to: vault,
        data,
        gas,
        gasPrice,
        nonce,
        value: 0n,
      });
      await stage(wire);
    }

    const hash = keccak256(wire);
    let receipt = await receiptFor(hash);
    if (!receipt) {
      const signer = createWalletClient({ chain: fundingChain, transport });
      try {
        const relayHash = await signer.sendRawTransaction({ serializedTransaction: wire });
        if (relayHash.toLowerCase() !== hash) throw new Error("Unexpected relay transaction ID");
      } catch {
        // Recheck the same transaction after a timeout or duplicate submission.
      }
      receipt = await receiptFor(hash);
      if (!receipt) return { outcome: "retry" } as const;
    }
    if (receipt.status === "reverted") return { outcome: "rejected" } as const;
    if (!receipt.to || !isAddressEqual(receipt.to, vault) || !isAddressEqual(receipt.from, account.address)) {
      throw new Error("Receipt account mismatch");
    }
    const logs = receipt.logs.filter(log => isAddressEqual(log.address, vault));

    if (job.step === "reserve") {
      const created = parseEventLogs({ abi: vaultAbi, eventName: "RequestCreated", logs });
      if (
        !created.some(
          ({ args }) =>
            args.projectId === action.ids.projectId &&
            args.requestId === action.ids.requestId &&
            args.maxAmount === action.amount &&
            args.expiry === action.expiry &&
            args.termsHash === action.terms,
        )
      )
        throw new Error("Reserve receipt did not match the request");

      const [project, budget, expiry, terms, status] = await ledger.readContract({
        ...contract,
        functionName: "fundedRequests",
        args: [action.ids.requestId],
      });
      if (
        project !== action.ids.projectId ||
        budget !== action.amount ||
        expiry !== action.expiry ||
        terms !== action.terms ||
        status !== 1
      )
        throw new Error("Reserve state did not match the receipt");
    } else {
      const converted = parseEventLogs({ abi: vaultAbi, eventName: "RequestConverted", logs });
      if (
        !converted.some(
          ({ args }) =>
            args.projectId === action.ids.projectId &&
            args.requestId === action.ids.requestId &&
            args.orderId === action.ids.orderId &&
            args.amount === action.amount &&
            args.releasedAmount === BigInt(job.budget) - action.amount,
        )
      )
        throw new Error("Escrow receipt did not match the agreement");

      const [project, request, seller, amount, expiry, terms, status] = await ledger.readContract({
        ...contract,
        functionName: "escrowOrders",
        args: [action.ids.orderId],
      });
      if (
        project !== action.ids.projectId ||
        request !== action.ids.requestId ||
        !job.seller ||
        !isAddressEqual(seller, job.seller) ||
        amount !== action.amount ||
        expiry !== action.expiry ||
        terms !== action.terms ||
        status !== 1
      ) {
        throw new Error("Escrow state did not match the receipt");
      }
    }
    return { outcome: "confirmed", hash } as const;
  } catch (error) {
    if (error instanceof RejectedCommitment) return { outcome: "rejected" } as const;
    throw error;
  }
}
