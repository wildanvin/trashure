# Technical Architecture v0.3

## Stack

- Scaffold HBAR npm monorepo.
- Node 22 and TypeScript.
- Next.js, Tailwind and compatible UI components.
- Hardhat and Solidity.
- viem, wagmi and RainbowKit.
- Supabase PostgreSQL, anonymous Auth and Storage.
- Nous Research OpenAI-compatible Chat Completions.
- Custom event-driven agent engine.
- Vercel serverless Node functions.
- Hedera testnet, chain ID 296.

No separate Railway worker, Redis or microservices.

## System flow

Mobile browser -> Next.js UI/API -> Supabase.
Supabase durable jobs -> Vercel internal API -> AI engine.
AI proposals -> deterministic policy -> transaction gateway.
Gateway -> restricted executor -> Hedera smart contract.
Receipts and contract state -> reconciliation -> Supabase UI.

Human wallet signatures are separate from agent execution.

## Proposed repository layout

packages/nextjs/app/
packages/nextjs/lib/ai/
packages/nextjs/lib/agents/
packages/nextjs/lib/jobs/
packages/nextjs/lib/policy/
packages/nextjs/lib/hedera/
packages/nextjs/lib/supabase/
packages/nextjs/contracts/
packages/hardhat/contracts/
packages/hardhat/test/
packages/hardhat/deploy/
supabase/migrations/
supabase/seed.sql
docs/

Preserve actual generated scaffold conventions.
Use root npm scripts and workspace commands.

## Identity

Public browsing without session.
Create anonymous Supabase identity before persistent actions.
Initialize Buyer and Seller Agent records idempotently.
Protect ownership with RLS and server authorization.

Connect external wallet only when necessary.
Verify wallet ownership with an expiring single-use signed
challenge, nonce, origin and network checks.
Wallet linking is not spending authorization.

## AI provider

Use Nous Research through a provider adapter.
Validate endpoint, model access and tool calling first.
Use structured schemas and bounded JSON fallback.
Vision and embeddings optional.
Start with text descriptions, full-text and functional search.
Do not require OpenAI credentials.

## Durable background jobs

Persist business mutation and next job atomically.
Supabase webhook invokes an authenticated Vercel endpoint.
Cron recovers failed or missed jobs.

Jobs require unique IDs, atomic claims, lease ownership,
timeouts, attempt limits, retry backoff and dead-letter state.
Process bounded work per invocation.
Do not depend on open browsers or untracked fire-and-forget.

Negotiation creates one durable job per agent turn. A `pg_net`
insert trigger wakes the Vercel worker after commit. Supabase
Cron checks each minute for due work and terminal failures.
The worker accepts a Vault-backed wake credential and uses a
separate Vercel secret for its restricted database RPC. The
database stores only the hash of the Vercel secret. The wake
credential alone cannot claim jobs or read agent context.
[Supabase pg_net privileges](https://supabase.com/kb/troubleshooting/revoking-access-to-pg_net-objects-has-no-effect-0bbc16)

## Sources of truth

Supabase: listings, agents, projects, offers and activity.
Hedera: confirmed financial balances and commitments.

No atomic transaction spans database and blockchain.
Use pending, confirmed, failed and reconciliation states.
Never blindly retry an uncertain financial transaction.

Validate mobile signing, Nous capabilities, Supabase
anonymous policies and Vercel execution limits early.
