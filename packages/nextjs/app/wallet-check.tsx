"use client";

import { useEffect, useState } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { type Address, verifyMessage } from "viem";
import { type Connector, useAccount, useConnect, useConnectors, useSignMessage } from "wagmi";
import scaffoldConfig from "~~/scaffold.config";

export function WalletCheck() {
  const chain = scaffoldConfig.targetNetworks[0];
  const { address, chainId } = useAccount();
  const connectors = useConnectors();
  const { connect, isPending: isConnecting, isError: connectionFailed } = useConnect();
  const { signMessageAsync, isPending } = useSignMessage();
  const [result, setResult] = useState<{ address: Address; message: string }>();
  const [walletOptions, setWalletOptions] = useState<{ installed: Connector[]; browserUrl?: URL }>();

  useEffect(() => {
    if (scaffoldConfig.walletConnectProjectId) return;

    let active = true;
    const injectedConnectors = connectors.filter(connector => connector.type === "injected");

    void Promise.allSettled(injectedConnectors.map(connector => connector.getProvider())).then(providers => {
      if (!active) return;

      const installed = new Map<string, Connector>();
      injectedConnectors.forEach((connector, index) => {
        const provider = providers[index];
        if (provider.status === "fulfilled" && provider.value) installed.set(connector.name, connector);
      });

      setWalletOptions({
        installed: [...installed.values()],
        browserUrl: window.location.protocol === "https:" ? new URL("/", window.location.origin) : undefined,
      });
    });

    return () => {
      active = false;
    };
  }, [connectors]);

  const walletBrowserUrl = walletOptions?.installed.length === 0 ? walletOptions.browserUrl : undefined;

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
      {(address || scaffoldConfig.walletConnectProjectId) && <ConnectButton chainStatus="name" showBalance={false} />}
      {!address && walletOptions && walletOptions.installed.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {walletOptions.installed.map(connector => (
            <button
              key={connector.uid}
              type="button"
              className="btn btn-outline min-h-11"
              disabled={isConnecting}
              onClick={() => connect({ connector })}
            >
              Connect {connector.name}
            </button>
          ))}
        </div>
      )}
      {!address && walletBrowserUrl && (
        <div className="space-y-3">
          <p className="m-0 text-sm">Open Trashure in your wallet’s browser to connect.</p>
          <div className="flex flex-wrap gap-2">
            <a className="btn btn-outline min-h-11" href={`https://link.metamask.io/dapp/${walletBrowserUrl.host}`}>
              Open in MetaMask
            </a>
            <a
              className="btn btn-outline min-h-11"
              href={`https://go.cb-w.com/dapp?${new URLSearchParams({ cb_url: walletBrowserUrl.href })}`}
            >
              Open in Coinbase Wallet
            </a>
          </div>
        </div>
      )}
      {!address && walletOptions && walletOptions.installed.length === 0 && !walletBrowserUrl && (
        <p className="m-0 text-sm">Open Trashure in a browser with MetaMask or Coinbase Wallet.</p>
      )}
      {!address && connectionFailed && (
        <p className="m-0 text-sm" role="status">
          Wallet connection did not complete. You can try again.
        </p>
      )}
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
