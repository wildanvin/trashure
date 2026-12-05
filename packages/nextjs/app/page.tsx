import { FundingSurface, fundingUiConfig } from "./funding-surface";
import { ListingForm } from "./listing-form";
import { MarketplaceShell } from "./marketplace-shell";
import styles from "./marketplace.module.css";
import { NegotiationActivity } from "./negotiation-activity";

export default function Home() {
  return (
    <MarketplaceShell active="sell">
      <div className={styles.sellHeading}>
        <div className={styles.intro}>
          <h1>List an item.</h1>
          <p>Add a photo, set a price, and let your Seller Agent handle offers.</p>
        </div>
        <a href="#funded-requests" className={styles.secondary}>
          Orders &amp; payouts
        </a>
      </div>
      <ListingForm walletEnabled={fundingUiConfig()?.walletEnabled ?? false} />
      <FundingSurface side="sell" />
      <NegotiationActivity />
    </MarketplaceShell>
  );
}
