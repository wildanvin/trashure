# Database Specification

Supabase PostgreSQL with anonymous Auth and RLS.
UUIDs internally; stable identifiers for on-chain entities.
Money represented as integer tinybar and serialized strings.

## Tables

profiles: auth identity, private preferences.
agents: owner, role, instructions, policy; unique owner/role.
wallets: owner, verified address, chain.
listings: owner, title, description, optional lore,
condition, asking price, private minimum, giveaway policy,
pickup area, deadline, status and version.
listing_images: listing and storage paths.
resource_profiles: properties, potential uses, provenance.
projects: owner, goal, budget, preferences, chain ID.
project_plans: project, alternatives, costs, assumptions.
plan_items: plan, listing or missing resource requirements.
negotiations: participants, offers, rounds, status, version.
agent_messages: negotiation, typed messages, causation.
funded_requests: requirements, reserve, expiry, status.
orders: listing, project, seller wallet, amount, state.
reservations: at most one active reservation per item.
transactions: unique action key, hash, nonce, receipt, status.
agent_events: decision summary, policy outcome, transaction.
approvals: explicit human authorization requests.
jobs: private service queue with a unique key, payload,
attempts, availability, lease token and expiry. States
are queued, running, succeeded and dead.
wallet_challenges: unique nonce, wallet, identity, expiry.

No Collections table in MVP.

## Rules

Public listing projections exclude private minimum prices,
private instructions and exact pickup locations.
Owner and participant RLS on private data.
No browser access to authoritative job or ledger writes.
Service role credentials server-only.
Atomic reservation, version checks and job enqueue.
Validate upload MIME/size and remove sensitive EXIF.
Do not delete active financial records during cleanup.
