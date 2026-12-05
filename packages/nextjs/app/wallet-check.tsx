"use client";

import { useState } from "react";
import { WalletConnection } from "./wallet-connection";
import { type Address, verifyMessage } from "viem";
import { useAccount, useSignMessage } from "wagmi";
import scaffoldConfig from "~~/scaffold.config";

export function WalletCheck() {
  const chain = scaffoldConfig.targetNetworks[0];
  const { address, chainId } = useAccount();
  const { signMessageAsync, isPending } = useSignMessage();
  const [result, setResult] = useState<{ address: Address; message: string }>();

  async function signTestMessage() {
    if (!address || chainId !== chain.id) return;

    setResult(undefined);

    try {
      const message = [
        "Trashure wallet check",
        window.location.origin,
        `${chain.name} (${chain.id})`,
        `Nonce ${crypto.randomUUID()}`,
      ].join("\n");
      const signature = await signMessageAsync({ message });
      const verified = await verifyMessage({ address, message, signature });
      setResult({ address, message: verified ? "Signature verified." : "The signature did not match this wallet." });
    } catch {
      setResult({ address, message: "Signing did not complete. You can try again." });
    }
  }

  return (
    <div className="space-y-3 pb-3">
      <p className="m-0 text-sm">Connect an external wallet and sign a test message. The check costs no HBAR.</p>
      <WalletConnection buttonClassName="btn btn-outline min-h-11" walletBrowserLinks />
      {address && chainId === chain.id && (
        <button type="button" className="btn btn-outline min-h-11" disabled={isPending} onClick={signTestMessage}>
          {isPending ? "Waiting for wallet…" : "Sign test message"}
        </button>
      )}
      <p className="m-0 text-sm" role="status">
        {result?.address === address ? result?.message : null}
      </p>
    </div>
  );
}
