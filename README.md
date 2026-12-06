# Trashure

**One person's trash is another's treasure.**

[Open Trashure](https://trashure-nine.vercel.app/) · [Try Getty](https://trashure-nine.vercel.app/get) · [Demo walkthrough](docs/DEMO.md) · [Testnet receipts](#hedera-testnet-receipts)

![Trashure's Sell and Get screens on mobile, with Selly and Getty](docs/images/trashure-cover.webp)

Take a photo of something you don't need and **Selly** helps you list it. Tell **Getty** what you want to make and it looks for parts people are already selling. You can browse without signing up or connecting a wallet.

For a stargazing setup, Getty found a flexible tripod, a nightstand to put it on, and a field guide to the night sky. The phone clamp was still missing. That gave the buyer something specific to request.

## When a part is missing

1. The buyer funds a request in HBAR and approves an expiring spending limit.
2. A seller matches a listing to the request. Getty and Selly exchange offers using the buyer's cap and the seller's private price floor.
3. If they agree, a restricted executor moves the agreed amount into escrow on Hedera Testnet. Any unused reserve goes back to the buyer's available vault balance.
4. The buyer and seller arrange pickup in a private thread. The buyer confirms collection, then the seller can claim the HBAR.

You can also buy existing listings at their posted price or reserve free items for pickup. Free pickup needs no wallet.

## Hedera Testnet receipts

- **Marketplace rehearsal:** The buyer [reserved 0.01 HBAR](https://hashscan.io/testnet/transaction/0x0983749dc6b6d8e6a6d3a1cf1a6b0df46423a9624d0913bbe728171831643f75). The agents agreed on 0.007 HBAR, and [the escrow transaction](https://hashscan.io/testnet/transaction/0x9dfe2b5ae0bd051fc125cbb441f9c4452dd40d4859e9e6486e808025fdc4c5d2) returned the remaining 0.003 HBAR to the buyer's available balance.
- **Contract smoke test:** Hedera [rejected a request one tinybar above its cap](https://hashscan.io/testnet/transaction/0xd145fcba7b7a54d22a1e24aedb41a0e3c2d0494e513e8758b3ad37e8df27d223). A separate order in the same test went through [buyer confirmation](https://hashscan.io/testnet/transaction/0x3060508a31189cf507ac8e5ce532f0826935ccc398f015f55ccea1128022cbfd) and [seller payment](https://hashscan.io/testnet/transaction/0x5ee04354cc0f7d97bcc6caa980d74e6f888fa0806a291b42e2bd2d0c2b5315db).

The [Solidity vault](packages/hardhat/contracts/TrashureProtocol.sol) enforces total and per-order caps, expiration, and revocation. The models propose offers. The application validates them, and the executor submits only allowed contract calls. Pickup confirmation requires the buyer's wallet. This is a Testnet prototype.

## Run locally

Use the Node 22 version in [`.nvmrc`](.nvmrc). From the repo root:

```sh
nvm use
npm ci
cp packages/nextjs/.env.example packages/nextjs/.env.local
```

1. Set up a Supabase project, [enable anonymous sign-ins](https://supabase.com/docs/guides/auth/auth-anonymous), and apply [the repo's migrations](docs/DEPLOYMENT.md#supabase).
2. In `packages/nextjs/.env.local`, set `NEXT_PUBLIC_SUPABASE_URL` and put the project's publishable key in `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Add `NOUS_API_KEY` and `AI_MODEL` to try the agents. You can browse and publish manually with just Supabase.
3. Run `npm run next:dev`. Open [Sell](http://localhost:3000/) or [Get](http://localhost:3000/get).

Use `npm run next:check-types` and `npm run next:lint` for the web app. Run `npm run hardhat:test` for the contract suite. It uses the Hedera Testnet RPC for local forking. The [deployment guide](docs/DEPLOYMENT.md) covers wallet setup, Vercel, and the two background workers.

## Inside the repo

- [Web app](packages/nextjs) — Next.js and TypeScript in a Scaffold HBAR workspace.
- [Agent code](packages/nextjs/lib/agents) and [negotiation worker](packages/nextjs/app/api/internal/negotiation/route.ts) — Nous Research models draft listings, plan around live inventory, and take turns on offers.
- [Migrations](supabase/migrations) — anonymous accounts, listings, pickup messages, and jobs. Supabase wakes the Vercel workers and retries missed work.
- [Contracts and tests](packages/hardhat) — native HBAR vault, escrow, and settlement on Hedera Testnet.

Start with [the app flows](docs/FLOWS.md), [architecture](docs/ARCHITECTURE.md), or [HBAR protocol notes](docs/HEDERA.md) for more detail.

We used Codex to help build and test Trashure, and OpenAI image generation for the Selly and Getty artwork. The app's inference runs through Nous Research, including its photo drafts and build previews.
