import { ListingForm } from "./listing-form";
import { MarketplaceShell } from "./marketplace-shell";
import styles from "./marketplace.module.css";
import { NegotiationActivity } from "./negotiation-activity";

export default function Home() {
  return (
    <MarketplaceShell active="sell">
      <div className={styles.intro}>
        <h1>What do you want to sell?</h1>
        <p>One person&apos;s trash is another&apos;s treasure.</p>
      </div>
      <ListingForm />
      <NegotiationActivity />
    </MarketplaceShell>
  );
}
