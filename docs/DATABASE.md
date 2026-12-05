# Database Specification

Supabase PostgreSQL with anonymous Auth and RLS.
UUIDs internally; stable identifiers for on-chain entities.
Money represented as integer tinybar and serialized strings.

## Tables

profiles: auth identity, private preferences.
agents: owner, role, instructions, policy; unique owner/role.
wallets: owner, verified address, chain.
listings: owner, title, description, optional lore,
condition, asking price, pickup area, status and photo path.
listing_seller_details: owner-only minimum and instructions.
Giveaway policy, seller deadlines and versioning are planned.
listing_images: listing and storage paths.
resource_profiles: properties, potential uses, provenance.
projects: owner, goal, budget, preferences, chain ID.
project_plans: project, alternatives, costs, assumptions.
plan_items: plan, listing or missing resource requirements.
negotiations: participants, agent IDs, private buyer ceiling, status,
turn version, expiry and hold deadline. Participant reads are
restricted to a public-safe column projection.
agent_messages: negotiation, turn, actor, typed action and amount.
Participants can read messages. The leased worker records them.
funded_requests: private request lifecycle, buyer wallet, goal, budget,
expiry, matching listing, agreement, and verified receipt hashes. The
public feed shows open requests with confirmed reserves. Participants
can see their own funding and escrow activity.
wallet_links and wallet_link_challenges: private wallet ownership and
single-use, expiring signature challenges.
orders: on-chain escrow records in the Trashure contract.
reservations: private, at most one hold per item. Expired holds can be replaced.
transactions: unique action key, hash, nonce, receipt, status.
agent_events: decision summary, policy outcome, transaction.
approvals: explicit human authorization requests.
jobs: private service queue with a unique key, payload,
attempts, availability, lease token and expiry. States
are queued, running, succeeded and dead.
wallet_challenges: unique nonce, wallet, identity, expiry.

No Collections table in MVP.

## Sell and Get

The first listing flow uses one optional photo per item.
The listing row and seller settings are written together
by `publish_listing`. The public listing columns contain
the item details and asking price. The owner-only table
holds the minimum and instructions. Search uses the
published title, description and pickup area.

The `listing-photos` bucket is private. Guests can read
photos linked to published listings. Owners can retry an
unpublished upload. The app re-encodes uploaded photos
as WebP before storing them.

## Rules

Public listing projections exclude private minimum prices,
private instructions and exact pickup locations.
Owner and participant RLS on private data.
No browser access to authoritative job or ledger writes.
Service role credentials server-only.
Atomic reservation, version checks and job enqueue.
Validate upload MIME/size and remove sensitive EXIF.
Do not delete active financial records during cleanup.
