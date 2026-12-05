"use client";

import { BaseError, type Hex, UnauthorizedProviderError } from "viem";
import { ConnectorAccountNotFoundError, useAccount, useSignMessage } from "wagmi";
import { fundingChain } from "~~/lib/funding/protocol";
import { marketplaceSession } from "~~/lib/marketplace-session";

export function useWalletLink(enabled: boolean) {
  const { address, chainId, connector } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const connected = Boolean(enabled && address && chainId === fundingChain.id);

  async function linkWallet() {
    if (!connected || !address) throw new Error("Connect a Hedera Testnet wallet.");
    const session = await marketplaceSession();
    const headers = { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" };
    const issued = await fetch("/api/marketplace/wallet", {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "issue", address }),
    });
    if (!issued.ok) throw new Error("Could not start wallet verification.");
    const { message, nonce } = await issued.json();
    let signature: Hex;
    try {
      signature = await signMessageAsync({ message, account: address, connector });
    } catch (error) {
      const unauthorized =
        error instanceof BaseError &&
        error.walk(cause => cause instanceof UnauthorizedProviderError) instanceof UnauthorizedProviderError;
      if (unauthorized || error instanceof ConnectorAccountNotFoundError) {
        throw new Error("Disconnect Trashure in your wallet, reconnect this account on Hedera Testnet, and try again.");
      }
      throw error;
    }
    const confirmed = await fetch("/api/marketplace/wallet", {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "confirm", nonce, signature }),
    });
    if (!confirmed.ok) throw new Error("Could not verify the wallet signature.");
    return address;
  }

  return { address, connected, linkWallet };
}
