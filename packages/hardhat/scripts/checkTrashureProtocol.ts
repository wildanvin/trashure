import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import type { Interface, TransactionRequest, TransactionReceipt, Wallet } from "ethers";
import { ethers, network } from "hardhat";

const rpcUnitsPerTinybar = 10n ** 10n;
const deposit = 3_000_000n;
const sellerPayment = 750_000n;
const refundedEscrow = 500_000n;
const hashscan = "https://hashscan.io/testnet/transaction/";
const mirror = "https://testnet.mirrornode.hedera.com/api/v1/";

function roleWallet(variable: string) {
  const privateKey = process.env[variable];
  assert(privateKey && /^0x[\da-f]{64}$/i.test(privateKey), `Set ${variable} to a dedicated Testnet key`);
  return new ethers.Wallet(privateKey, ethers.provider);
}

async function rpcBalance(address: string) {
  return BigInt(await ethers.provider.send("eth_getBalance", [address, "latest"]));
}

async function blockTime() {
  const latest = await ethers.provider.getBlock("latest");
  assert(latest, "No latest block from Testnet");
  return latest.timestamp;
}

async function waitFor<T>(label: string, read: () => Promise<T | undefined | null | false>, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  do {
    const value = await read();
    if (value !== undefined && value !== null && value !== false) return value;
    await delay(3_000);
  } while (Date.now() < deadline);
  throw new Error(`Timed out waiting for ${label}. Inspect the logged hashes before retrying.`);
}

async function submit(
  signer: Wallet,
  label: string,
  request: TransactionRequest,
  gasPrice: bigint,
  gasLimit?: bigint,
  expectedStatus = 1,
) {
  if (gasLimit === undefined) {
    const estimate = await ethers.provider.estimateGas({ ...request, from: signer.address, gasPrice });
    gasLimit = (estimate * 120n + 99n) / 100n;
  }
  const nonce = await ethers.provider.getTransactionCount(signer.address, "pending");
  const signed = await signer.signTransaction({ ...request, nonce, gasPrice, gasLimit, type: 0, chainId: 296 });
  const hash = ethers.keccak256(signed);
  console.log(`${label}: ${hashscan}${hash}`);
  try {
    const submitted = await ethers.provider.send("eth_sendRawTransaction", [signed]);
    assert.equal(submitted.toLowerCase(), hash, `${label} RPC hash`);
  } catch (error) {
    if (expectedStatus !== 0) throw error;
    // A relay may report a reverted broadcast as an RPC error. Only a mined receipt proves the outcome.
  }
  const receipt = await waitFor(label, () => ethers.provider.getTransactionReceipt(hash));
  assert.equal(receipt.status, expectedStatus, `${label} receipt status`);
  return receipt;
}

function event(abi: Interface, receipt: TransactionReceipt, name: string, values: (string | bigint)[]) {
  const matching = receipt.logs.filter(log => log.address.toLowerCase() === receipt.to?.toLowerCase());
  const parsed = matching.map(log => abi.parseLog(log)).filter(log => log?.name === name);
  assert.equal(parsed.length, 1, `${name} receipt event count`);
  assert.deepEqual(Array.from(parsed[0]!.args), values, `${name} receipt event fields`);
}

function scopedId(scope: string, salt: string, scopeType = "bytes32") {
  return ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode([scopeType, "bytes32"], [scope, salt]));
}

async function mirrorRead<T>(path: string) {
  const response = await fetch(`${mirror}${path}`, { signal: AbortSignal.timeout(8_000) });
  if ([404, 429, 503].includes(response.status)) return undefined;
  assert(response.ok, `Mirror lookup returned HTTP ${response.status} for ${path}`);
  return (await response.json()) as T;
}

type MirrorAccount = { account: string; balance: { balance: number } };
type MirrorTransaction = {
  result: string;
  charged_tx_fee: number;
  transfers: { account: string; amount: number }[];
};

async function checkMirrorAccount(actual: string, expected: string, label: string) {
  if (actual.toLowerCase() === expected.toLowerCase()) return;
  const [actualAccount, expectedAccount] = await Promise.all(
    [actual, expected].map(address => waitFor(label, () => mirrorRead<MirrorAccount>(`accounts/${address}`))),
  );
  assert.equal(actualAccount.account, expectedAccount.account, label);
}

async function verifyClaimTransfer(claimHash: string, vaultId: string, seller: string) {
  const sellerAccount = await waitFor("seller mirror account", () => mirrorRead<MirrorAccount>(`accounts/${seller}`));
  const result = await waitFor("claim mirror record", () =>
    mirrorRead<{ timestamp: string }>(`contracts/results/${claimHash}`),
  );
  const claim = await waitFor("claim HBAR transfers", async () => {
    const records = await mirrorRead<{ transactions: MirrorTransaction[] }>(
      `transactions?timestamp=${result.timestamp}`,
    );
    return records?.transactions.find(transaction =>
      transaction.transfers.some(
        transfer => transfer.account === vaultId && BigInt(transfer.amount) === -sellerPayment,
      ),
    );
  });
  assert.equal(claim.result, "SUCCESS");
  const sellerNet = claim.transfers.find(transfer => transfer.account === sellerAccount.account)?.amount ?? 0;
  assert.equal(BigInt(sellerNet) + BigInt(claim.charged_tx_fee), sellerPayment, "Seller claim principal after fees");
  console.log(
    `Mirror confirmed ${sellerPayment} tinybar paid to ${sellerAccount.account}; fee ${claim.charged_tx_fee} tinybar`,
  );
}

async function main() {
  assert.equal(network.name, "hederaTestnet", "Use --network hederaTestnet");
  assert.equal(BigInt(await ethers.provider.send("eth_chainId", [])), 296n, "Unexpected RPC chain ID");

  const buyer = roleWallet("__RUNTIME_DEPLOYER_PRIVATE_KEY");
  const executor = roleWallet("TRASHURE_SMOKE_EXECUTOR_KEY");
  const seller = roleWallet("TRASHURE_SMOKE_SELLER_KEY");
  assert.equal(new Set([buyer.address, executor.address, seller.address]).size, 3, "Use three different accounts");
  const gasPrice = BigInt(await ethers.provider.send("eth_gasPrice", []));
  assert(gasPrice > 0n, "Testnet RPC returned no gas price");
  const factory = await ethers.getContractFactory("TrashureProtocol");
  const deployRequest = await factory.getDeployTransaction();
  const resumeHash = process.env.TRASHURE_SMOKE_DEPLOY_HASH;
  const [buyerBalance, executorBalance, sellerBalance] = await Promise.all(
    [buyer, executor, seller].map(wallet => rpcBalance(wallet.address)),
  );
  assert(executorBalance >= gasPrice * 250_000n, "Fund the executor with Testnet HBAR for transaction fees");
  assert(sellerBalance >= gasPrice * 250_000n, "Fund the seller with Testnet HBAR for transaction fees");

  let deployment: TransactionReceipt | null;
  if (resumeHash) {
    const original = await ethers.provider.getTransaction(resumeHash);
    assert.equal(original?.from, buyer.address, "Resume deployment sender");
    assert.equal(original?.to, null, "Resume transaction must be a deployment");
    assert.equal(original?.data, deployRequest.data, "Resume deployment bytecode");
    deployment = await ethers.provider.getTransactionReceipt(resumeHash);
    assert.equal(deployment?.status, 1, "Resume deployment must be confirmed");
  } else {
    const estimate = await ethers.provider.estimateGas({ ...deployRequest, from: buyer.address, gasPrice });
    const deployGas = (estimate * 110n + 99n) / 100n;
    assert(
      buyerBalance > deposit * rpcUnitsPerTinybar + gasPrice * deployGas,
      "Fund the buyer with Testnet HBAR for principal and deployment fees",
    );
    deployment = await submit(buyer, "Deploy TrashureProtocol", deployRequest, gasPrice, deployGas);
  }
  assert(deployment?.contractAddress, "Deployment address missing");
  const vaultAddress = deployment.contractAddress;
  const vault = await ethers.getContractAt("TrashureProtocol", vaultAddress, buyer);
  const agent = vault.connect(executor);
  const payout = vault.connect(seller);
  console.log(`Vault ${vaultAddress}; buyer ${buyer.address}; executor ${executor.address}; seller ${seller.address}`);

  const projectSalt = ethers.id("testnet protocol smoke project");
  const projectId = scopedId(buyer.address, projectSalt, "address");
  const totalCap = 1_500_000n;
  const perCommitCap = 1_000_000n;
  console.log(`Project ${projectId}`);
  let authorizationExpiry: bigint;
  let rejectionHash: string | undefined;
  if (resumeHash) {
    const project = await vault.projects(projectId);
    const policy = await vault.authorizations(projectId);
    assert(
      project.owner === buyer.address &&
        project.reserved === perCommitCap &&
        project.available === deposit - perCommitCap,
    );
    assert(project.escrowed === 0n && project.settled === 0n, "Resume is only supported before the first conversion");
    assert(
      policy.executor === executor.address && policy.totalCap === totalCap && policy.perCommitCap === perCommitCap,
    );
    assert(policy.expiry > (await blockTime()), "Resume authorization has expired");
    authorizationExpiry = policy.expiry;
    rejectionHash = process.env.TRASHURE_SMOKE_REJECTION_HASH;
    assert(rejectionHash, "Set TRASHURE_SMOKE_REJECTION_HASH when resuming a funded request");
    console.log(`Resuming from the confirmed reserve and cap rejection: ${hashscan}${rejectionHash}`);
  } else {
    authorizationExpiry = BigInt((await blockTime()) + 1_800);
    const created = await submit(
      buyer,
      "Create project",
      await vault.createProject.populateTransaction(projectSalt),
      gasPrice,
    );
    event(vault.interface, created, "ProjectCreated", [projectId, buyer.address]);
    const deposited = await submit(
      buyer,
      "Deposit",
      await vault.deposit.populateTransaction(projectId, {
        value: deposit * rpcUnitsPerTinybar,
      }),
      gasPrice,
    );
    event(vault.interface, deposited, "Deposited", [projectId, deposit]);
    const authorized = await submit(
      buyer,
      "Authorize executor",
      await vault.authorizeAgent.populateTransaction(
        projectId,
        executor.address,
        totalCap,
        perCommitCap,
        authorizationExpiry,
      ),
      gasPrice,
    );
    event(vault.interface, authorized, "AgentAuthorized", [
      projectId,
      executor.address,
      totalCap,
      perCommitCap,
      authorizationExpiry,
    ]);

    const overLimit = await agent.createRequest.populateTransaction(
      projectId,
      ethers.id("over-limit request"),
      perCommitCap + 1n,
      authorizationExpiry,
      ethers.id("smoke terms"),
    );
    const rejected = await submit(
      executor,
      "Reject spend above the per-commitment cap",
      overLimit,
      gasPrice,
      250_000n,
      0,
    );
    rejectionHash = rejected.hash;
    assert.equal(
      (await vault.projects(projectId)).available,
      deposit,
      "Rejected request must preserve the buyer balance",
    );
  }

  const [rejection, rejectedTransaction] = await Promise.all([
    waitFor("cap rejection mirror record", () =>
      mirrorRead<{ error_message: string }>(`contracts/results/${rejectionHash}`),
    ),
    waitFor("rejected RPC transaction", () => ethers.provider.getTransaction(rejectionHash)),
  ]);
  assert(rejectedTransaction.to, "Rejected request receiver missing");
  await Promise.all([
    checkMirrorAccount(rejectedTransaction.from, executor.address, "Rejected request sender"),
    checkMirrorAccount(rejectedTransaction.to, vaultAddress, "Rejected request vault"),
  ]);
  assert.equal(vault.interface.parseError(rejection.error_message)?.name, "PerCommitCapExceeded");

  async function makeOrder(label: string, maxAmount: bigint, price: bigint, duration: number) {
    const requestSalt = ethers.id(`${label} request`);
    const requestId = scopedId(projectId, requestSalt);
    const termsHash = ethers.id(`${label} request terms`);
    if (resumeHash && label === "collected") {
      const request = await vault.fundedRequests(requestId);
      assert.deepEqual(
        Array.from(request),
        [projectId, maxAmount, authorizationExpiry, termsHash, 1n, ethers.ZeroHash],
        "Resume funded request",
      );
    } else {
      const created = await submit(
        executor,
        `Create ${label} funded request`,
        await agent.createRequest.populateTransaction(
          projectId,
          requestSalt,
          maxAmount,
          authorizationExpiry,
          termsHash,
        ),
        gasPrice,
      );
      event(vault.interface, created, "RequestCreated", [
        projectId,
        requestId,
        maxAmount,
        authorizationExpiry,
        termsHash,
      ]);
    }

    const orderSalt = ethers.id(`${label} order`);
    const orderId = scopedId(projectId, orderSalt);
    const deadline = (await blockTime()) + duration;
    console.log(`${label} order ${orderId}; deadline ${new Date(deadline * 1_000).toISOString()}`);
    const converted = await submit(
      executor,
      `Convert ${label} order`,
      await agent.convertRequestToOrder.populateTransaction(
        requestId,
        orderSalt,
        seller.address,
        price,
        deadline,
        ethers.id(`${label} accepted offer`),
      ),
      gasPrice,
    );
    event(vault.interface, converted, "RequestConverted", [projectId, requestId, orderId, price, maxAmount - price]);
    assert.equal((await vault.escrowOrders(orderId)).status, 1n, "Converted order must be escrowed");
    return { orderId, deadline };
  }

  const collected = await makeOrder("collected", 1_000_000n, sellerPayment, 900);
  const confirmed = await submit(
    buyer,
    "Buyer confirms collection",
    await vault.confirmCollection.populateTransaction(collected.orderId),
    gasPrice,
  );
  event(vault.interface, confirmed, "CollectionConfirmed", [
    projectId,
    collected.orderId,
    seller.address,
    sellerPayment,
  ]);
  assert.equal(await vault.claimablePayments(seller.address), sellerPayment, "Seller credit");
  const claim = await submit(seller, "Seller claims payout", await payout.claimPayment.populateTransaction(), gasPrice);
  event(vault.interface, claim, "PaymentClaimed", [seller.address, sellerPayment]);
  assert.equal(await vault.claimablePayments(seller.address), 0n, "Claim must clear the credit");
  assert.equal((await vault.escrowOrders(collected.orderId)).status, 2n, "Collected order must be settled");

  const expired = await makeOrder("expired", 750_000n, refundedEscrow, 75);
  const revoked = await submit(
    buyer,
    "Revoke executor",
    await vault.revokeAgent.populateTransaction(projectId),
    gasPrice,
  );
  event(vault.interface, revoked, "AgentRevoked", [projectId]);
  console.log(
    `Waiting for the Testnet clock to reach the order deadline ${new Date(expired.deadline * 1_000).toISOString()}`,
  );
  await waitFor("order deadline", async () => (await blockTime()) >= expired.deadline, 150_000);

  const refund = await submit(
    executor,
    "Refund expired order after revocation",
    await agent.refundExpiredOrder.populateTransaction(expired.orderId),
    gasPrice,
  );
  event(vault.interface, refund, "OrderRefunded", [projectId, expired.orderId, refundedEscrow]);
  const refundBlock = await ethers.provider.getBlock(refund.blockNumber);
  assert(refundBlock && refundBlock.timestamp >= expired.deadline, "Refund must be at or after the order deadline");
  assert.equal((await vault.escrowOrders(expired.orderId)).status, 3n, "Expired order must be refunded");
  const project = await vault.projects(projectId);
  assert.equal(project.available, deposit - sellerPayment);
  assert.equal(project.escrowed, 0n);
  assert.equal(project.reserved, 0n);
  assert.equal(project.settled, sellerPayment);

  const withdrawal = await submit(
    buyer,
    "Buyer withdraws remaining principal",
    await vault.withdrawAvailable.populateTransaction(projectId, project.available),
    gasPrice,
  );
  event(vault.interface, withdrawal, "Withdrawn", [projectId, deposit - sellerPayment]);
  assert.equal((await vault.projects(projectId)).available, 0n);
  await waitFor("zero vault balance on RPC and mirror", async () => {
    const account = await mirrorRead<MirrorAccount>(`accounts/${vaultAddress}`);
    return account?.balance.balance === 0 && (await rpcBalance(vaultAddress)) === 0n;
  });
  const vaultAccount = await waitFor("vault mirror account", () =>
    mirrorRead<MirrorAccount>(`accounts/${vaultAddress}`),
  );
  await verifyClaimTransfer(claim.hash, vaultAccount.account, seller.address);
  console.log(
    `Verified ${vaultAccount.account}: ${sellerPayment} tinybar paid, ${refundedEscrow} refunded, and escrow balance 0`,
  );
}

main().catch((error: Error) => {
  console.error("Trashure Testnet smoke failed", "shortMessage" in error ? error.shortMessage : error.message);
  process.exitCode = 1;
});
