import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import { injectedWallet, metaMaskWallet, walletConnectWallet } from "@rainbow-me/rainbowkit/wallets";
import { rainbowkitBurnerWallet } from "burner-connector";
import * as chains from "viem/chains";
import { injected } from "wagmi/connectors";
import scaffoldConfig from "~~/scaffold.config";

const wallets = [walletConnectWallet, injectedWallet, metaMaskWallet];

const DEV_CHAIN_IDS = new Set<number>([chains.hardhat.id, chains.foundry.id, chains.hederaTestnet.id]);

const hasDevNetwork = scaffoldConfig.targetNetworks.some(n => DEV_CHAIN_IDS.has(n.id));

export const wagmiConnectors = () => {
  if (typeof window === "undefined") {
    return [];
  }

  if (!scaffoldConfig.walletConnectProjectId) {
    return [injected({ target: "metaMask" }), injected({ target: "coinbaseWallet" })];
  }

  const walletGroups = [
    {
      groupName: "Supported Wallets",
      wallets,
    },
  ];

  if (scaffoldConfig.enableBurnerWallet && hasDevNetwork) {
    walletGroups.push({
      groupName: "Development",
      wallets: [rainbowkitBurnerWallet],
    });
  }

  return connectorsForWallets(walletGroups, {
    appName: "Trashure",
    appDescription: "Trashure marketplace",
    appUrl: window.location.origin,
    appIcon: new URL("/favicon.png", window.location.origin).href,
    projectId: scaffoldConfig.walletConnectProjectId,
  });
};
