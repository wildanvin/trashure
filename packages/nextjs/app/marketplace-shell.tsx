import Link from "next/link";
import styles from "./marketplace.module.css";
import { ArrowDownTrayIcon, ArrowUpTrayIcon } from "@heroicons/react/24/outline";
import scaffoldConfig from "~~/scaffold.config";

export function MarketplaceShell({ active, children }: { active: "sell" | "get"; children: React.ReactNode }) {
  return (
    <div className={styles.marketplace}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link href="/" className={styles.brand}>
            Trashure<span>.</span>
          </Link>
          <nav aria-label="Marketplace" className={styles.nav}>
            <Link href="/" aria-current={active === "sell" ? "page" : undefined}>
              <ArrowUpTrayIcon /> Sell
            </Link>
            <Link href="/get" aria-current={active === "get" ? "page" : undefined}>
              <ArrowDownTrayIcon /> Get
            </Link>
          </nav>
          <span className={styles.network}>{scaffoldConfig.targetNetworks[0].name}</span>
        </div>
      </header>
      <div className={styles.content}>{children}</div>
    </div>
  );
}
