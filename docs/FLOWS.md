# How Trashure works

Trashure has two screens, **Sell** and **Get**. An anonymous browser session owns its listings, Buyer Agent, and Seller Agent. Use separate browser profiles and separate Hedera Testnet wallets to rehearse both sides of a sale.

## Three ways to get an item

```mermaid
flowchart TD
    Sell[Sell: publish a listing] --> Browse[Get: browse or search]
    Sell --> Find[Get: ask the Buyer Agent]
    Find --> Browse
    Find --> Missing[Missing item suggested by the agent]
    Browse --> Choose[Open a listing and start negotiation]
    Choose --> Agents[Buyer and Seller Agents exchange offers]
    Agents --> Free[Free agreement: hold for pickup]
    Agents --> Paid[Paid agreement: hold at the agreed price]
    Agents --> Closed[No agreement: browse again]
    Paid --> Checkout[Buyer opens Checkout on the listing]
    Missing --> Request[Buyer opens Fund a missing item]
    Checkout --> Reserve[Buyer funds a vault and authorizes a cap]
    Request --> Reserve
    Reserve --> Path{How did this start?}
    Path -->|Listing checkout| Escrow[Worker moves the agreed price into escrow]
    Path -->|Missing item| Match[Seller matches a paid listing to the request]
    Match --> Negotiate[Agents negotiate within the funded budget]
    Negotiate -->|Agreement| Escrow
    Negotiate -->|No agreement| Match
    Escrow --> Pickup{Did the buyer confirm pickup in time?}
    Pickup -->|Yes| Claim[Seller claims the HBAR in Sell]
    Pickup -->|Deadline passed| Refund[Buyer refunds escrow to the vault]
    Refund --> Withdraw[Buyer can withdraw available HBAR]
```

- **Buy an existing listing.** The seller verifies a payout wallet before publishing a paid item. Sellers with existing listings can also verify in **Sell → Orders & payouts**. The buyer opens the listing, enters a private limit, and starts negotiation. Once the agents agree, **Checkout** uses the accepted price and the existing hold. The seller can see the order without matching it again.
- **Request a missing item.** From the Buyer Agent’s plan, open the suggested funded request or enter the item under **Get → Orders & funded requests**. Once the reserve confirms, the seller selects an available paid listing and chooses **Have my agent negotiate**. Any difference between the reserved budget and the agreed price returns to the buyer’s available vault balance.
- **Get a free item.** Open the listing and request pickup. Acceptance creates a temporary hold in Trashure. Free pickup does not use a wallet or escrow.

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
    Buyer->>App: Start negotiation or propose a funded request
    App->>DB: Record the action and queue work
    DB->>Worker: Wake the appropriate worker
    Worker->>Nous: Get bounded agent proposals for negotiation
    Worker->>DB: Validate the action and save the transcript
    Buyer->>H: Sign vault creation, deposit and spending cap
    Buyer->>App: Fund purchase or publish request
    App->>DB: Queue the reserve
    DB->>Worker: Wake the funding worker
    Worker->>H: Reserve HBAR within the approved cap
    Note over Worker,H: An agreed price is required before escrow conversion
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
| Browse and plan | Get search or Ask your Buyer Agent | Results link to real listings and label missing parts |
| Paid listing checkout | Open a paid listing | The agreed price appears in Checkout, followed by an escrow receipt |
| Fund a missing item | Get → Orders & funded requests | The seller sees an open request after the reserve confirms |
| Settle a purchase | Get → Orders & funded requests, then Sell → Orders & payouts | Collection confirms, then the seller sees and claims the payout |
| Cancel an open funded request | Open its Testnet vault and choose Manage vault | The reserve returns to the buyer’s available HBAR |
| Release funds after expiry | Get → Orders & funded requests | Refund expired escrow or release the expired reserve, then withdraw available HBAR |
| Revoke authorization | Open the order’s vault and choose Manage vault | The executor loses authority to create new commitments in that vault |

For the demo, keep the buyer and seller tabs open and capture each successful HashScan receipt. On Testnet, both wallets also need HBAR for transaction fees.
