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

Sellers can ask Selly to draft item details from a photo and publish in
Sell. In Get, buyers can buy available
listings at the posted price or ask the Buyer Agent for a build
from several real listings. The Buyer Agent suggests parts, illustrated
assembly steps, tools and checks. Buyers can fund a request for a missing item and
let the agents negotiate once a seller matches it under **Funded buyer requests**
on Sell. One Hedera Testnet transaction sets up each new funded vault
and caps Getty's spending. Get shows
the order's collection state, and Sell shows the payout wallet's
claimable HBAR. The current Vercel deployment enables these controls
for Hedera Testnet testing. The MetaMask domain review is pending.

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

The Testnet wallet diagnostic is available at `/debug/wallet`
in development and in loopback builds with funding controls enabled.
Copy Trashure's public Reown Project ID into
`NEXT_PUBLIC_WALLET_CONNECT_PROJECT_ID` in
`packages/nextjs/.env.local` and restart Next.js. To use a phone
wallet with a local desktop browser, choose WalletConnect and scan
the QR code with a wallet that supports Hedera Testnet EVM
(`eip155:296`). The diagnostic verifies a message signature
without spending HBAR. An installed Coinbase Wallet can also
connect directly to the local check.
[Reown dashboard](https://dashboard.reown.com/) · [WalletConnect relay and local origins](https://docs.walletconnect.com/wallets/web/cloud/relay)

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

Get's **Ask Getty** uses those same settings in the
Next.js server environment. For a local app started with
`npm run next:dev`, set them in `packages/nextjs/.env.local`.
On Vercel, configure `NOUS_API_KEY` as a server secret and
set `AI_MODEL` for production. Keyword search also works
without an inference configuration.

`AI_GETTY_MODEL` optionally selects a separate Nous model for the build
planning pass. `AI_SELLY_MODEL` optionally selects a Nous model with
image input and defaults to `qwen/qwen3-vl-235b-a22b-instruct`.

To enable negotiation on a new deployment, apply the negotiation
migration and set `TRASHURE_NEGOTIATION_WORKER_SECRET` to a fresh
32-byte random value encoded as lowercase hex in the server's secret
environment. Set `worker_hash` in `private.negotiation_worker_config`
to the SHA-256 of that hex string and `endpoint` to the deployment's
HTTPS `/api/internal/negotiation` URL. The migration creates the
separate wake credential in Supabase Vault and schedules recovery.

The funded-request worker uses each project's Hedera Testnet vault.
Set `TRASHURE_TESTNET_EXECUTOR_KEY` to a dedicated, funded testnet
executor's key and `TRASHURE_FUNDING_SECRET` to a fresh 32-byte random
value encoded as lowercase hex. Keep both settings server-side. Set
`secret_hash` in `private.funding_config` to the SHA-256 of that hex
string and `endpoint` to the HTTPS `/api/internal/funding` URL. Use the
same testnet executor throughout any active requests.

Set `TRASHURE_TESTNET_FUNDING_UI=1` to enable the wallet controls
in a local or cleared Testnet deployment.
`TRASHURE_WALLET_ORIGIN` defaults to the public Trashure hostname.
For local wallet verification, set it to the exact local origin.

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
- docs/FLOWS.md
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
