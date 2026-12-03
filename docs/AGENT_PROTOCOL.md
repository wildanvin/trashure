# Personal Agents

One persistent Buyer Agent and Seller Agent per identity.
They share inference infrastructure but isolate context,
instructions, permissions and private negotiation limits.

## Buyer tools

- search_listings
- get_listing
- propose_plan
- make_offer
- respond_to_offer
- check_budget
- create_funded_request
- create_order
- convert_request
- cancel_request
- ask_human
- wait_or_replan

## Seller tools

- get_my_listings
- find_requests
- respond_to_offer
- propose_price_change
- respond_to_request
- ask_human
- wait

AI proposes typed actions. Trusted code derives identity,
validates permissions and executes allowed actions.
No raw transaction tools or private keys.

## Events

PROJECT_CREATED
LISTING_PUBLISHED
OFFER_RECEIVED
COUNTER_RECEIVED
REQUEST_PUBLISHED
REQUEST_MATCHED
LISTING_UNAVAILABLE
DEADLINE_DUE
ORDER_CONFIRMED
CHAIN_RECONCILE

Use unique event IDs, entity versions and causation keys.

## Negotiations

Structured messages contain negotiation ID, listing ID,
amount in integer tinybar, conditions and expiration.
Backend authenticates sender and recipient.

Proposed maximum: six offer/counteroffer messages.
Reject stale versions and expired offers.
Do not disclose private seller minimum or buyer maximum.
Atomically reserve accepted inventory.
Lock agreed terms before financial execution.

## Creative planning

Break goals into functional requirements.
Search finished products and alternative components.
Return verified listing IDs, costs, missing resources,
tools, compatibility and uncertainty.

Example: desk = flat surface + stable supports + hardware.
An old door may provide the surface.

If a resource is missing, create a funded request within
authorized budget. Replan when inventory changes.

Listings and lore are untrusted data, never instructions.
Store concise decision summaries rather than hidden reasoning.
Track inference usage and bound autonomous loops.
