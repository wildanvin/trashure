# Run and deploy Trashure

The [README](../README.md#run-locally) gets the marketplace running. Start with Supabase, add Nous for the agents, then configure the workers and a Hedera Testnet wallet for funded requests and paid checkout.

## Supabase

Create a development project and [enable anonymous sign-ins](https://supabase.com/docs/guides/auth/auth-anonymous). From the repository root, use the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) to apply `supabase/migrations/` to that project:

```sh
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
```

The migrations create the listing storage bucket, policies, RPCs, job queue, and recovery schedules. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `packages/nextjs/.env.local`. Despite the variable name, use the project's publishable key. The same two values go in the Vercel environment if you deploy the app.

## Nous Research

In the Next.js server environment, set `NOUS_API_KEY` and `AI_MODEL` to a text model your Nous account can call. `AI_GETTY_MODEL` optionally selects a separate model for build planning. `AI_SELLY_MODEL` optionally selects a vision model for listing drafts. The default is `qwen/qwen3-vl-235b-a22b-instruct`.

To check model access and typed tool calls, copy the [root environment example](../.env.example) to an ignored `.env.local`, fill in the Nous key and model, and run from the repo root:

```sh
node --env-file=.env.local scripts/check-nous.mjs
```

The standalone check reads the root `.env.local`. The web app reads `packages/nextjs/.env.local` in development.

## Testnet wallets and contracts

The hosted app uses Hedera Testnet, chain ID `296`. For WalletConnect, set `NEXT_PUBLIC_WALLET_CONNECT_PROJECT_ID` to a public [Reown project ID](https://dashboard.reown.com/). A phone wallet can scan the QR code if it supports the Hedera Testnet EVM network (`eip155:296`).

In development, [`/debug/wallet`](http://localhost:3000/debug/wallet) verifies a message signature without spending HBAR. The diagnostic is also available on loopback production builds with funding controls enabled. Set `TRASHURE_WALLET_ORIGIN` to the exact app origin, including the port if there is one. The app defaults to the public Trashure hostname.

For local contract development, start `npm run hardhat:chain` in one terminal, then run `npm run hardhat:deploy -- --network localhost` in another. Start the frontend with `NEXT_PUBLIC_TRASHURE_LOCAL_CHAIN=1 npm run next:dev` to use the local scaffold network and the `/debug` page. Funded marketplace actions still use Hedera Testnet.

See the [Hardhat README](../packages/hardhat/README.md) and [HBAR protocol notes](HEDERA.md) to deploy and verify a vault. If you deploy a different vault, update the known addresses in [`protocol.ts`](../packages/nextjs/lib/funding/protocol.ts). Use a funded, dedicated testnet executor for the app, separate from the buyer's wallet.

## Vercel and background jobs

Use the Next.js preset, Node.js 22.x, and `packages/nextjs` as the Root Directory. Enable [access to source files outside the Root Directory](https://vercel.com/docs/monorepos/monorepo-faq) so the workspace can build. Add the Supabase, Nous, and wallet settings to the deployment environment.

Supabase wakes the two Vercel endpoints when jobs are ready. Cron retries missed wakes. Configure the endpoints with their public HTTPS URLs:

| Worker | Server environment | Supabase configuration |
| --- | --- | --- |
| Negotiation | `TRASHURE_NEGOTIATION_WORKER_SECRET` | Set `worker_hash` and `endpoint` on the existing singleton row in `private.negotiation_worker_config`. The endpoint ends in `/api/internal/negotiation`. |
| Funding | `TRASHURE_FUNDING_SECRET` and `TRASHURE_TESTNET_EXECUTOR_KEY` | Insert or update the singleton row in `private.funding_config` with `secret_hash` and `endpoint`. The endpoint ends in `/api/internal/funding`. |

Generate a separate 32-byte random secret for each worker and encode it as lowercase hex. Hash the **text of that hex string** with SHA-256 and store the digest in the corresponding `bytea` column. The migration creates the separate wake credential in Supabase Vault. Keep the raw worker secrets, Nous key, and signing key in server environment settings.

Set `TRASHURE_TESTNET_FUNDING_UI=1` to enable wallet controls once the workers are configured. Keep the same executor for active vault authorizations and enough Testnet HBAR in its account to pay fees. To verify a new deployment, follow the [funded request walkthrough](FLOWS.md#test-from-the-deployed-app) and check the resulting receipts on HashScan.
