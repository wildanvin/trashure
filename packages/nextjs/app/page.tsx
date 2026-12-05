import { AgentIntro } from "./agent-intro";
import { FundingSurface, fundingUiConfig } from "./funding-surface";
import { ListingForm } from "./listing-form";
import { MarketplaceShell } from "./marketplace-shell";
import styles from "./marketplace.module.css";
import { NegotiationActivity } from "./negotiation-activity";
import { PickupInbox } from "./pickup-inbox";

export default function Home() {
  return (
    <MarketplaceShell active="sell">
      <section className={styles.studio} aria-label="Sell with Selly">
        <AgentIntro agent="selly" />
        <ListingForm walletEnabled={fundingUiConfig()?.walletEnabled ?? false} />
      </section>
      <div className={styles.sectionHeading}>
        <h2>Your selling activity</h2>
      </div>
      <FundingSurface side="sell" />
      <PickupInbox side="sell" />
      <NegotiationActivity />
    </MarketplaceShell>
  );
}
