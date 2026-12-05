# Product Requirements Document v0.4

## Vision

Trashure is an agent-first circular economy marketplace
that transforms discarded resources into creative
possibilities through autonomous discovery, collaboration
and decentralized commerce.

Slogan: One person's trash is another's treasure.

## Problem

Traditional marketplaces match keywords and categories.
Trashure matches human intentions with functional
properties and potential applications of available objects.

Target users: DIY enthusiasts, artists, makers, people
clearing space and budget-conscious consumers.

## User experience

Two main pages:

1. Sell: What do you want to sell?
2. Get: What do you want to get?

Mobile-first. No visible signup or initial wallet prompt.
Use anonymous Supabase sessions internally for ownership
and persistence. Every identity has two logical agents.

Anonymous session loss may prevent recovery of off-chain
history. On-chain wallet rights remain with the owner.

## Sell

- Take a photograph or upload from gallery.
- Preview, retake or remove photograph.
- Enter title, description, condition and price in HBAR.
- Support free items.
- Optional dimensions, materials and lore.
- Approximate pickup area, not public private addresses.
- Provide natural-language seller instructions.
- Explicit minimum price, deadline and giveaway permission.
- Publish individual listing.
- Seller Agent evaluates offers and funded requests.
- Price reductions must respect owner authorization.
- Show negotiation progress and required human actions.

Example:
"I need to clear space before Saturday. Try to sell this,
but you can give it away if necessary."

Lore is optional and distinct from technical descriptions
and instructions. AI must not invent the item's history.

## Get

- Describe desired outcome in natural language.
- Specify HBAR budget, DIY willingness and available tools.
- Search real marketplace inventory.
- Discover complete products and creative combinations.
- Compare alternatives, costs, effort and suitability.
- Show missing resources and assembly instructions.
- Buy listed items at the posted price, or reserve free items for pickup.
- Let agents negotiate once a seller matches a funded request.
- Publish funded requests for missing components.
- Execute authorized orders.
- Ask for human intervention only when necessary.

Example:
"Build or find me a desk for less than 300 HBAR.
Scratches are fine and I can assemble it myself."

AI must not invent listings, prices or verified physical
properties. Structural safety requires human verification.

## Funded requests

Core MVP feature. Buyer Agent reserves HBAR for a missing
resource and publishes functional requirements, maximum
price, area and expiration. Each request covers one unit.

Seller Agents discover requests and respond with compatible
inventory. One request converts to one order for MVP.
Unused reserve is released if the negotiated price is lower.
Expired or cancelled unfulfilled requests release funds.

## Finance

External wallet connected just in time.
Owner deposits HBAR and authorizes limited agent spending.
Agent executes funded requests and escrow orders.
Buyer confirms collection; seller claims payment.
Unused funds may be withdrawn.
Free items can be reserved off-chain.

## Acceptance criteria

- Full mobile experience without registration.
- Real photo upload and two independent anonymous sessions.
- Creative matching using actual marketplace listings.
- Independent AI agents negotiate autonomously.
- Real Hedera testnet funded request and escrow order.
- Unauthorized spending rejected by contract.
- Buyer confirmation and seller payment demonstrated.
- Actual transaction verifiable on HashScan.
- Public GitHub repository and a two-to-four-minute submission video.

## Deferred

Collections, HCS, x402, USD conversion, custom tokens,
SaucerSwap, external agent API, MCP, on-chain identities,
email/Google/ChatGPT login, account recovery, complex
logistics, dispute arbitration and native mobile apps.
Vision and embeddings are optional.
