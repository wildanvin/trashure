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

Phase 2 financial proof of concept verified on Hedera
Testnet. The Hardhat smoke test covers the vault, funded
requests, escrow, collection, seller claims and refunds.

## Development

Use Node 22, npm workspaces, Scaffold HBAR, Next.js,
Hardhat, Supabase, Nous Research and Vercel.

Read AGENTS.md and docs/ before implementing.

```sh
nvm use
npm ci
npm run next:dev
```

Open `http://localhost:3000` for the Hedera testnet
preview. Open **Test wallet connection** to connect and
sign a message without spending HBAR. The HTTPS preview
can open directly in MetaMask or Coinbase Wallet from a
regular mobile browser. Set
`NEXT_PUBLIC_WALLET_CONNECT_PROJECT_ID` in
`packages/nextjs/.env.local` to enable WalletConnect.

For local scaffold contracts, run `npm run hardhat:chain`
and `npm run hardhat:deploy -- --network localhost`.
Start `NEXT_PUBLIC_TRASHURE_LOCAL_CHAIN=1 npm run next:dev`
to use the local chain and the `/debug` page.

For Vercel, use the Next.js preset, `packages/nextjs` as
the Root Directory and Node.js 22.x. Allow access to
workspace files outside the Root Directory and set
`NEXT_PUBLIC_WALLET_CONNECT_PROJECT_ID` for the phone test.

To check Nous model access and typed tool calling, set
`NOUS_API_KEY` and `AI_MODEL` in an ignored `.env.local`
at the repo root, then run `node --env-file=.env.local
scripts/check-nous.mjs`.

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
