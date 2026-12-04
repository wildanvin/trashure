# Trashure

One person's trash is another's treasure.

Trashure transforms discarded resources into creative
possibilities through autonomous discovery, collaboration
and decentralized commerce.

Users photograph unwanted objects or describe something
they need. Personal AI agents discover, negotiate and
combine resources, then execute authorized financial
operations on Hedera.

## Status

Sellers can publish items in Sell. In Get, buyers can browse,
ask the Buyer Agent for options, and start a negotiation on an
individual listing. The agents can agree on a price and hold the
item off-chain. The separate Hardhat smoke test verified the
financial protocol on Hedera Testnet.

## Development

Use Node 22, npm workspaces, Scaffold HBAR, Next.js,
Hardhat, Supabase, Nous Research and Vercel.

Read AGENTS.md and docs/ before implementing.

```sh
nvm use
npm ci
npm run next:dev
```

Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`
in `packages/nextjs/.env.local` using the project URL and
publishable key. Apply the Supabase migrations and enable
anonymous sign-ins on the project. Open
`http://localhost:3000` for Sell and `/get` to browse.

The wallet diagnostic is available at `/debug/wallet`
in development. Set `NEXT_PUBLIC_WALLET_CONNECT_PROJECT_ID`
in `packages/nextjs/.env.local` to enable WalletConnect.

For local scaffold contracts, run `npm run hardhat:chain`
and `npm run hardhat:deploy -- --network localhost`.
Start `NEXT_PUBLIC_TRASHURE_LOCAL_CHAIN=1 npm run next:dev`
to use the local chain and the `/debug` page.

For Vercel, use the Next.js preset, `packages/nextjs` as
the Root Directory and Node.js 22.x. Allow access to
workspace files outside the Root Directory and configure
the same two public Supabase settings for production.

To check Nous model access and typed tool calling, set
`NOUS_API_KEY` and `AI_MODEL` in an ignored `.env.local`
at the repo root, then run `node --env-file=.env.local
scripts/check-nous.mjs`.

Get's **Find options** uses those same settings in the
Next.js server environment. For a local app started with
`npm run next:dev`, set them in `packages/nextjs/.env.local`.
On Vercel, configure `NOUS_API_KEY` as a server secret and
set `AI_MODEL` for production. Keyword search also works
without an inference configuration.

To enable negotiation on a new deployment, apply the negotiation
migration and set `TRASHURE_NEGOTIATION_WORKER_SECRET` to a fresh
32-byte random value encoded as lowercase hex in the server's secret
environment. Set `worker_hash` in `private.negotiation_worker_config`
to the SHA-256 of that hex string and `endpoint` to the deployment's
HTTPS `/api/internal/negotiation` URL. The migration creates the
separate wake credential in Supabase Vault and schedules recovery.

## Documentation

- docs/PRD.md
- docs/ARCHITECTURE.md
- docs/AGENT_PROTOCOL.md
- docs/DATABASE.md
- docs/HEDERA.md
- docs/SECURITY.md
- docs/DECISIONS.md
- docs/DESIGN.md
- docs/ROADMAP.md
- docs/DEMO.md
- docs/PLAYGROUND.md
- docs/PROGRESS.md

## Resources

- https://docs.hedera.com/
- https://docs.hedera.com/solutions/tools/scaffold-hbar
- https://github.com/hedera-dev/hedera-skills
- https://hashscan.io/testnet
- https://portal.nousresearch.com/
- https://supabase.com/docs
- https://vercel.com/docs

Hedera testnet only.
