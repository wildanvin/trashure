"use client";

import { useEffect, useState } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { type Connector, useAccount, useConnect, useConnectors } from "wagmi";
import scaffoldConfig from "~~/scaffold.config";

export function WalletConnection({
  buttonClassName,
  walletBrowserLinks = false,
}: {
  buttonClassName: string;
  walletBrowserLinks?: boolean;
}) {
  const { address } = useAccount();
  const connectors = useConnectors();
  const { connect, isPending, isError } = useConnect();
  const [options, setOptions] = useState<{ installed: Connector[]; browserUrl?: URL }>();
  const hasWalletConnect = Boolean(scaffoldConfig.walletConnectProjectId);

  useEffect(() => {
    if (hasWalletConnect) return;

    let active = true;
    const injected = connectors.filter(connector => connector.type === "injected");
    void Promise.allSettled(injected.map(connector => connector.getProvider())).then(providers => {
      if (!active) return;
      const installed = new Map<string, Connector>();
      injected.forEach((connector, index) => {
        const provider = providers[index];
        if (provider.status === "fulfilled" && provider.value) installed.set(connector.name, connector);
      });
      setOptions({
        installed: [...installed.values()],
        browserUrl:
          walletBrowserLinks && window.location.protocol === "https:"
            ? new URL("/", window.location.origin)
            : undefined,
      });
    });
    return () => {
      active = false;
    };
  }, [connectors, hasWalletConnect, walletBrowserLinks]);

  if (address || hasWalletConnect)
    return (
      <>
        <ConnectButton label="Connect wallet" showBalance={false} chainStatus="name" />
        {!address && hasWalletConnect && <p>Choose WalletConnect to pair with a QR code.</p>}
      </>
    );
  if (!options) return <p role="status">Checking installed wallets…</p>;
  if (!options.installed.length) {
    const url = options.browserUrl;
    return url ? (
      <div className="space-y-3">
        <p>Open Trashure in your wallet’s browser to connect.</p>
        <div className="flex flex-wrap gap-2">
          <a className={buttonClassName} href={`https://link.metamask.io/dapp/${url.host}`}>
            Open in MetaMask
          </a>
          <a className={buttonClassName} href={`https://go.cb-w.com/dapp?${new URLSearchParams({ cb_url: url.href })}`}>
            Open in Coinbase Wallet
          </a>
        </div>
      </div>
    ) : (
      <p>Open Trashure in a browser with a Hedera Testnet wallet.</p>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      {options.installed.map(connector => (
        <button
          key={connector.uid}
          type="button"
          className={buttonClassName}
          disabled={isPending}
          onClick={() => connect({ connector })}
        >
          Connect {connector.name}
        </button>
      ))}
      {isError && <p role="status">Wallet connection did not complete. You can try again.</p>}
    </div>
  );
}
