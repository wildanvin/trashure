import Link from "next/link";
import styles from "./marketplace.module.css";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { ArrowDownTrayIcon, ArrowUpTrayIcon } from "@heroicons/react/24/outline";

export function MarketplaceShell({ active, children }: { active: "sell" | "get"; children: React.ReactNode }) {
  return (
    <div className={styles.marketplace}>
      <a className={styles.skipLink} href="#marketplace-content">
        Skip to content
      </a>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link href="/" className={styles.brand} translate="no">
            Trashure<span>.</span>
          </Link>
          <div className={styles.headerWallet}>
            <ConnectButton label="Connect wallet" accountStatus="address" chainStatus="none" showBalance={false} />
          </div>
          <nav aria-label="Marketplace" className={styles.nav}>
            <Link href="/" aria-current={active === "sell" ? "page" : undefined}>
              <ArrowUpTrayIcon aria-hidden="true" /> Sell
            </Link>
            <Link href="/get" aria-current={active === "get" ? "page" : undefined}>
              <ArrowDownTrayIcon aria-hidden="true" /> Get
            </Link>
          </nav>
        </div>
      </header>
      <div id="marketplace-content" tabIndex={-1} className={styles.content}>
        {children}
      </div>
    </div>
  );
}
