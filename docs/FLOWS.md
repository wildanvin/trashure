# How Trashure works

Trashure has two screens, **Sell** and **Get**. An anonymous browser session owns its listings, Buyer Agent, and Seller Agent. Use separate browser profiles and separate Hedera Testnet wallets to rehearse both sides of a sale.

## Three ways to get an item

```mermaid
flowchart TD
    Sell[Sell: publish a listing] --> Browse[Get: browse or search]
    Sell --> Find[Get: ask the Buyer Agent]
    Find --> Browse
    Find --> Missing[Missing item suggested by the agent]
    Browse --> Choose[Open a listing]
    Choose --> Free[Free item: reserve for pickup]
    Choose --> Checkout[Paid item: buy at the posted price]
    Missing --> Request[Buyer opens Fund a missing item]
    Checkout --> Reserve[One wallet transaction funds the vault and authorizes a cap]
    Request --> Reserve
    Reserve --> Path{How did this start?}
    Path -->|Direct purchase| Escrow[Worker moves the purchase price into escrow]
    Path -->|Missing item| Match[Seller finds the funded request on Sell and matches a paid listing]
    Match --> Negotiate[Agents negotiate within the funded budget]
    Negotiate -->|Agreement| Escrow
    Negotiate -->|No agreement| Match
    Escrow --> Pickup{Did the buyer confirm pickup in time?}
    Pickup -->|Yes| Claim[Seller claims the HBAR in Sell]
    Pickup -->|Deadline passed| Refund[Buyer refunds escrow to the vault]
    Refund --> Withdraw[Buyer can withdraw available HBAR]
```

- **Buy an existing listing.** The seller verifies a payout wallet before publishing a paid item. The buyer opens the listing, chooses **Buy**, and approves the posted price. Trashure holds the item while the buyer sets up escrow. The seller can see the order in **Sell → Orders & payouts**.
- **Request a missing item.** From the Buyer Agent’s plan, open a suggested funded request or enter the item under **Get → Orders & funded requests**. **Fund and publish request** opens one Testnet transaction after wallet verification. When the worker confirms the reserve, the request appears under **Sell → Funded buyer requests**. The seller selects a paid listing and chooses **Have Selly negotiate**. Any difference between the reserved budget and the agreed price returns to the buyer’s available vault balance.
- **Get a free item.** Choose **Reserve for free pickup** to create a 30-minute hold and a private thread. The seller proposes the meeting time and place in **Pickup messages**. The buyer accepts or asks for another time, then travels to the seller’s pickup point and marks the item collected. A seller proposal gives the buyer at least two hours to respond. Accepting holds the item through two hours after the agreed time. Before collection either person can release the hold. Free pickup uses neither a wallet nor escrow.
- **Get a Getty build.** Choose **Get this build** on an assembly plan. Review all listed parts and enter a limit for each missing item you want to request. Trashure checks current prices and holds the paid listings while you set up one vault. Approving the pack queues each purchase at its posted price and publishes the missing-item requests you funded. Free parts get a pickup hold. Each paid order has its own status, pickup confirmation and refund. A missing item still needs a seller match before it becomes an order.

**Arrange pickup** opens the private conversation for a paid order once
escrow confirms. The seller can propose a time before the existing Hedera
deadline. Accepting a time is an off-chain scheduling action, and the
buyer still confirms physical collection on Hedera. Getty’s pickups shows
new proposals, ready parts and agreed times inside the app. Open a pack
to see its own pickup checklist and any closely spaced pickups in
different areas.

The pickup deadline is the time by which the buyer must confirm collection on Hedera. Once the buyer confirms, the seller can claim the payment with the verified payout wallet. That wallet pays its own Testnet transaction fee. If the deadline passes first, the buyer can refund the escrow to the vault.

## Who does what

```mermaid
sequenceDiagram
    actor Buyer
    participant App as Trashure on Vercel
    participant DB as Supabase
    participant Worker as Vercel workers
    participant Nous as Nous Research
    participant H as Hedera Testnet
    actor Seller
    Seller->>App: Publish item and verify payout wallet
    App->>DB: Store listing and verified wallet
    Buyer->>App: Start a direct purchase or ask the Buyer Agent for a project
    opt Buyer Agent project
      App->>Nous: Ask for builds from actual marketplace listings
      App->>Buyer: Show parts, use, assembly steps and missing materials
    end
    App->>DB: Record the action and queue work
    DB->>Worker: Wake the appropriate worker
    Buyer->>H: Sign one transaction for vault creation, deposit and spending cap
    H-->>App: Confirm the vault setup receipt
    App->>DB: Queue the reserve
    DB->>Worker: Wake the funding worker
    Worker->>H: Reserve HBAR within the approved cap
    opt Funded request for a missing item
      Seller->>App: Match an available paid listing
      Worker->>Nous: Get bounded agent proposals for negotiation
      Worker->>DB: Validate the agreement and save the transcript
    end
    Worker->>H: Convert the reserve to escrow
    Worker->>DB: Record verified receipt and order state
    Buyer->>H: Confirm physical collection
    Seller->>H: Claim payment
```

Supabase holds marketplace records and durable jobs. The Vercel workers validate the agents’ proposals and attach verified transaction receipts. Hedera is the source of truth for vault balances, reserves, escrow, refunds, and payouts. The Buyer and Seller Agents only propose structured actions. The contract enforces the buyer’s spending limit, and the buyer’s wallet confirms pickup.

## Test from the deployed app

| What to test | Where to start | What success looks like |
| --- | --- | --- |
| Publish with a photo | Sell | The listing opens from Get and shows the photo |
| Browse and plan | Get search or Plan a project with your Buyer Agent | Builds list actual parts, suggested assembly, and missing materials |
| Direct purchase | Open a paid listing and choose Buy | The posted price goes into escrow and the receipt appears |
| Fund a missing item | Get → Orders & funded requests | The request is visible under Sell → Funded buyer requests after the reserve confirms |
| Settle a purchase | Get → Orders & funded requests, then Sell → Orders & payouts | Collection confirms, then the seller sees and claims the payout |
| Cancel an open funded request | Open its Testnet vault and choose Manage vault | The reserve returns to the buyer’s available HBAR |
| Release funds after expiry | Get → Orders & funded requests | Refund expired escrow or release the expired reserve, then withdraw available HBAR |
| Revoke authorization | Open the order’s vault and choose Manage vault | The executor loses authority to create new commitments in that vault |

For the demo, keep the buyer and seller tabs open and capture each successful HashScan receipt. On Testnet, both wallets also need HBAR for transaction fees.
