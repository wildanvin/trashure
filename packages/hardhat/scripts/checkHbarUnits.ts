import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import password from "@inquirer/password";
import type { ContractTransactionResponse, Interface } from "ethers";
import { ethers, network } from "hardhat";

const principalTinybar = 1_234_567n;
const principalRpc = principalTinybar * 10n ** 10n;
const testnet = network.name === "hederaTestnet";
const mirrorUrl = "https://testnet.mirrornode.hedera.com/api/v1/accounts/";

async function checkBalance(address: string, rpcExpected: bigint, nativeExpected: bigint) {
  const deadline = Date.now() + 60_000;
  do {
    const rpcBalance = BigInt(await ethers.provider.send("eth_getBalance", [address, "latest"]));
    if (testnet) {
      const response = await fetch(`${mirrorUrl}${address}`, { signal: AbortSignal.timeout(8_000) });
      if (response.ok) {
        const { balance } = (await response.json()) as { balance: { balance: number } };
        assert(Number.isSafeInteger(balance.balance), "Mirror balance cannot be read as a safe integer");
        if (rpcBalance === rpcExpected && BigInt(balance.balance) === nativeExpected) {
          console.log(`Contract balance: RPC ${rpcBalance}, mirror ${balance.balance} tinybar`);
          return;
        }
      } else if (![404, 429, 503].includes(response.status)) {
        throw new Error(`Mirror balance lookup returned HTTP ${response.status}`);
      }
    } else {
      assert.equal(rpcBalance, rpcExpected, "Local RPC contract balance");
      console.log(`Contract balance: RPC ${rpcBalance}`);
      return;
    }
    await delay(2_000);
  } while (Date.now() < deadline);

  throw new Error(`Balance did not converge for ${address} (expected RPC ${rpcExpected}, mirror ${nativeExpected})`);
}

async function confirm(tx: ContractTransactionResponse, label: string) {
  console.log(`${label} transaction: ${testnet ? "https://hashscan.io/testnet/transaction/" : ""}${tx.hash}`);
  const receipt = await tx.wait(1, 60_000);
  assert(receipt?.status === 1, `${label} did not confirm`);
  return receipt;
}

function checkEvent(abi: Interface, receipt: Awaited<ReturnType<typeof confirm>>, name: string, values: bigint[]) {
  const logs = receipt.logs.filter(log => log.address.toLowerCase() === receipt.to?.toLowerCase());
  const event = logs.map(log => abi.parseLog(log)).find(log => log?.name === name);
  assert(event, `${name} event missing`);
  console.log(`${name}: value ${event.args[0]}, balance ${event.args[1]}`);
  assert.deepEqual(Array.from(event.args), values, `${name} values`);
}

async function main() {
  assert(testnet || network.name === "hardhat", "Use hederaTestnet or hardhat");
  const chainId = BigInt(await ethers.provider.send("eth_chainId", []));
  assert.equal(chainId, testnet ? 296n : 31337n, "Unexpected chain ID");

  const keystore = process.env.DEPLOYER_PRIVATE_KEY_ENCRYPTED;
  const wallet = testnet && keystore ? await decryptSigner(keystore) : (await ethers.getSigners())[0];
  assert(wallet, "No funded Trashure Testnet deployer. Import or generate a dedicated scaffold account first.");

  const nativePrincipal = testnet ? principalTinybar : principalRpc;
  console.log(`Probing 0.01234567 HBAR on chain ${chainId}`);
  assert(
    (await ethers.provider.getBalance(wallet.address)) > principalRpc,
    "Deployer needs test HBAR for principal and fees",
  );

  const probe = await ethers.deployContract("HbarUnitsProbe", [], wallet);
  const address = await probe.getAddress();
  console.log(`Probe contract: ${address}`);
  const deployment = probe.deploymentTransaction();
  assert(deployment, "Deployment transaction missing");
  await confirm(deployment, "Deploy");
  await checkBalance(address, 0n, 0n);

  const deposit = await probe.deposit({ value: principalRpc });
  const depositReceipt = await confirm(deposit, "Deposit");
  try {
    const recorded = await ethers.provider.getTransaction(deposit.hash);
    assert(recorded, "Deposit is missing from the RPC transaction history");
    console.log(`Deposit RPC transaction value: ${recorded.value}`);
    assert.equal(recorded.value, principalRpc, "RPC transaction value");
    checkEvent(probe.interface, depositReceipt, "DepositObserved", [nativePrincipal, nativePrincipal]);
    await checkBalance(address, principalRpc, nativePrincipal);
  } finally {
    const withdrawal = await confirm(await probe.withdraw(), "Withdraw");
    checkEvent(probe.interface, withdrawal, "WithdrawalObserved", [nativePrincipal, 0n]);
    await checkBalance(address, 0n, 0n);
  }
}

async function decryptSigner(keystore: string) {
  const passphrase = await password({ message: "Enter the Trashure deployer password" });
  try {
    const wallet = await ethers.Wallet.fromEncryptedJson(keystore, passphrase);
    return wallet.connect(ethers.provider);
  } catch {
    throw new Error("Could not decrypt the Trashure deployer keystore");
  }
}

main().catch((error: Error) => {
  console.error("HBAR probe failed", "shortMessage" in error ? error.shortMessage : error.message);
  process.exitCode = 1;
});
