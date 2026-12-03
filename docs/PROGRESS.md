# Progress

## Completed

- Product vision.
- MVP decisions.
- Technical architecture.
- Mobile-first design direction.
- Scaffold HBAR playground.
- Public Hedera testnet deployment and external signing.
- Initial documentation handoff.
- Documentation review and Phase 1 initialization plan (2026-12-02).
- Phase 1 scaffold import, local chain verification, hosted identity migration and temporary HTTPS deployment (2026-12-03).
- Real-phone wallet check confirmed by the project owner (2026-12-03).
- Private job queue and lease recovery verified in hosted PostgreSQL (2026-12-03).
- Hosted anonymous sign-ins, session refresh and identity isolation verified (2026-12-03).
- Live Nous inference and typed tool calling verified (2026-12-03).

## Next

- [ ] Link a persistent Vercel project and configure WalletConnect for the external wallet return flow.
- [ ] Verify the Supabase webhook and cron recovery through the persistent Vercel endpoint.
- [ ] Validate native HBAR amount units.
- [ ] Build financial protocol proof of concept.
- [ ] Implement Sell/Get and personal agents.
- [ ] Complete integrated demo.
- [ ] Freeze features, record video and submit.

## Documentation review — 2026-12-02

The Trashure repository started clean with project documentation, `.nvmrc`, `.gitignore` and `.env.example`. The separate playground has working references for the Next.js and Hardhat workspaces, a root `package-lock.json`, and root npm scripts. Its current configuration exposes more networks than Trashure requires. Its lockfile provides a reference for the Coinbase SDK, wagmi and `@x402/evm` dependency chain if the earlier module error recurs.

### Scope and decisions to resolve

- **Demo and eligibility.** The PRD requires buyer-confirmed collection and seller payment, while the storyboard calls payment optional and places wallet authorization after the funded request. Plan to show authorization before any commitment, then agent execution, a rejected out-of-policy spend, collection confirmation and seller claim. ETHGlobal’s submission guide specifies a 2–4 minute upload at 720p or higher and disallows recording the submission with a phone. Target 3:30–3:50 with desktop capture of a mirrored phone and human narration. Keep phone recordings as development references. [ETHGlobal submission guide](https://ethglobal.com/events/agenticmarkets/info/details)
- **Event clock and sponsor fit.** The submission guide gives December 6, 2026 at noon EST (noon in Guayaquil). The public calendar lists December 3–10 for the event. Plan against December 6 until the Hacker Dashboard confirms the submission deadline and official kickoff. Freeze at 75% of the kickoff-to-submission window, then reserve the final quarter for rehearsal, editing, upload and receipt verification. Confirm that autonomous funding and escrow on Trashure’s own contract qualifies before committing to the Phase 2 design. Record the playground as pre-existing work and confirm the track’s kickoff rules. [Submission guide](https://ethglobal.com/events/agenticmarkets/info/details) · [Event calendar](https://ethglobal.com/events) · [Hedera prizes](https://ethglobal.com/events/agenticmarkets/prizes#hedera) · [ETHGlobal rules](https://ethglobal.com/rules)
- **Anonymous identity.** Follow the PRD and approved decisions by creating the invisible Supabase session on the first persistent action, then provisioning exactly two role records once per identity. Phase 1 should verify public browsing, reload persistence and data isolation with two independent sessions. Supabase anonymous users have the `authenticated` role. Use owner and participant predicates for private rows and explicit grants for intended Data API access. [Supabase Auth users](https://supabase.com/docs/guides/auth/users) · [Supabase Data API changelog](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically)
- **Nous and durable jobs.** The documented Nous base URL matches `.env.example`. The project credential, model ID and tool calling still need an authenticated test with a harmless schema-validated action and bounded JSON fallback. For job recovery, the architecture leaves the cron host and cadence open. Prefer Supabase Cron calling the authenticated Vercel endpoint if using Vercel Hobby, whose Cron Jobs run at most daily. Verify that a missed webhook is recovered and a duplicate invocation leaves a single outcome before enabling financial tools. [Nous Portal configuration](https://hermes-agent.nousresearch.com/docs/integrations/nous-portal#configuration-reference) · [Vercel Cron limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing) · [Supabase Cron](https://supabase.com/docs/guides/cron)
- **Wallet and HBAR.** The playground demonstrates desktop signing. Phase 1 needs proof on a real phone over HTTPS, including connection, return to Trashure and a signed testnet action. Phase 2 should begin with the payable probe and reconcile RPC value, Solidity `msg.value`, contract balance, receipt and mirror balance for a known deposit and withdrawal. Capture the actual local chain ID from the generated configuration.
- **Contract rules and inventory.** Funded requests have a quantity field, while the data model represents individual listings and the protocol permits one order per request. Propose quantity one per request for MVP, with separate requests for additional units. Before coding the contract, specify who can cancel or expire requests, what happens to outstanding requests on revocation, how cap changes account for settled and live commitments, and which deadline governs conversion and order refunds. Encode the choices as acceptance tests, including double execution and the exact expiry boundary.

### Proposed Phase 1 initialization

1. Activate Node `22.23.5` from `.nvmrc` and verify `node`, `npm` and `npx` resolve to the Linux toolchain. Generate the blank Next.js App Router and Hardhat template for Hedera testnet with npm outside Trashure. This uses the current `scaffold-hbar` entry point and pins the CLI version. The built-in template is fetched separately, so also record its resolved revision if available. [Scaffold HBAR CLI guide](https://docs.hedera.com/solutions/tools/scaffold-hbar)

   ```sh
   staging_dir=$(mktemp -d /tmp/trashure-scaffold.XXXXXX)
   cd "$staging_dir"
   npx scaffold-hbar@1.1.1 trashure --yes --template blank \
     --frontend nextjs-app --solidity-framework hardhat --network testnet \
     --package-manager npm --skip-install --skip-hedera-skills
   ```

2. Inspect the staged files and root npm scripts. If a generated npm lockfile is present, validate it with `npm ci`. If absent, create it with `npm install` in staging and verify it with `npm ci`. Using the actual scripts, confirm Hardhat compilation and template tests, a local deploy and contract read, and a Next.js production build. Check that the browser starts without a wallet connection or secrets.
3. Import the reviewed workspaces and root tooling, keeping the generated scripts and verified npm lockfile. Preserve `README.md`, `AGENTS.md`, `docs/`, `.nvmrc` and `.env.example`. Merge needed ignore entries by hand. Leave the staging repository metadata, local env files, keys, dependencies and build outputs in staging. Verify the public network is Hedera testnet (296), local development is explicit, and the public frontend has its burner wallet disabled. Review the file diff and repeat install and smoke checks from the Trashure root.
4. Continue Phase 1 with the minimal Vercel HTTPS frontend, phone wallet smoke test, and the isolated Supabase and Nous checks. Capture a backup phone walkthrough once HTTPS works. Defer optional vision, embeddings, animations and realtime updates to preserve recording and submission time.

### Review verification

- `git status --short --branch` showed a clean `master` before the review. `git ls-files docs` listed all 12 project documents, which were read with `AGENTS.md` and `README.md`.
- `node --version` reported `v24.13.0` in the default shell. The NVM installation was checked directly and reported `v22.23.5`, matching `.nvmrc`. The playground’s manifests, lockfile and wallet/network configuration were inspected read-only.
- `npm view scaffold-hbar version bin engines --json --fetch-retries=0 --fetch-timeout=6000` initially hit sandbox DNS restrictions. The registry lookup succeeded outside the sandbox and returned `1.1.1`, CLI binary `scaffold-hbar`, and minimum Node `22.23.4`.
- `git diff --check` passed. `git status --short --branch` showed `docs/PROGRESS.md` as the sole change.

## Phase 1 foundation — 2026-12-03

- Generated the blank Next.js and Hardhat template with `scaffold-hbar@1.1.1` under `/tmp` using Node `22.23.5` and npm `10.9.9`. Imported the workspaces, root scripts, license and lockfile. Preserved project documentation and environment ignore rules and added the scaffold’s applicable cache, IDE and build-output ignores.
- The stock `npm run next:build` reproduced the playground’s missing Coinbase SDK peers. Pinned `@x402/core`, `@x402/evm`, `@x402/extensions` and `@x402/svm` at `2.33.0` for the scaffold wallet dependency graph. Installed `ws@8.18.3` explicitly for the wallet stack’s WebSocket peer so the isolated Vercel build can omit Hardhat dependencies. Trashure has no x402 payment flow.
- Verified `npm run hardhat:compile`, `npm run hardhat:check-types`, `npm run hardhat:test` (nine passing), `npm run hardhat:lint -- --max-warnings=0`, and `npm run next:build`. `npm run hardhat:chain` and `npm run hardhat:deploy -- --network localhost --tags HederaToken` deployed a local scaffold sample and returned its `name()` on chain 31337. The public configuration targets Hedera testnet (296), and the public wallet check signs a message without spending HBAR.
- Applied `20261203141631_anonymous_identity.sql` on the confirmed Trashure Supabase project. Verified that the two test identities each received a profile, Buyer Agent and Seller Agent, and could see only their own rows. Verified that the public role cannot read the tables and authenticated clients cannot write them. The SQL check rolled back its test identities. Supabase Security Advisor returned no findings.
- Hosted anonymous sign-in was disabled when checked through the Auth API. The hosted sign-in and refresh smoke test requires enabling it in the Trashure dashboard. The migration and local Auth configuration are in `supabase/`.
- The local Nous check is available with `node --env-file=.env.local scripts/check-nous.mjs`. A local response fixture passed. Live model and tool-call verification requires `NOUS_API_KEY` and `AI_MODEL`.
- `vercel deploy --temporary --yes` built the isolated frontend and returned an HTTPS URL. Verified HTTP 200 for the landing page and HTTP 400 for a mainnet account lookup. Vercel lists this URL as expiring December 3 at 10:16 a.m. Guayaquil time. The owner can test a signature in the MetaMask in-app browser. The external WalletConnect return flow needs the project ID on the persistent deployment. [Temporary deployment](https://spry-plateau-ahhnjo9.tmp.now/)
- The first phone test in Chrome showed an empty wallet picker even with wallet apps installed. Desktop wallet connection worked for the owner. The HTTPS test now offers links into MetaMask and Coinbase Wallet when it finds no injected wallet and WalletConnect is unconfigured. Injected providers can connect directly, including providers that lack wallet discovery metadata. [MetaMask deeplinks](https://docs.metamask.com/metamask-connect/evm/guides/metamask-exclusive/use-deeplinks/) · [Coinbase Wallet deeplinks](https://main.d39g7xymw2r1c0.amplifyapp.com/wallet-sdk/docs/deep-link)
- Redeployed the mobile wallet fix with `vercel deploy --temporary --yes` and verified the links at 390 CSS pixels and connection plus signature verification using simulated MetaMask and Coinbase Wallet providers. `npm run next:check-types` and the Vercel production build passed. The project owner confirmed that the updated wallet check worked on the phone. The temporary URL expired December 3 at 10:55 a.m. Guayaquil time. [Updated temporary deployment](https://turbo-eclipse-m5uiyrn.tmp.now/)
- Applied `20261203160744_durable_job_leases.sql` to the confirmed Trashure database. The private queue supports unique job keys, one-minute leases, bounded retry backoff and a terminal dead state. `scripts/smoke-durable-jobs.sql` passed for duplicates, exclusive claims, expired leases, stale acknowledgments, backoff, completion and exhausted attempts. Two separate claim requests received distinct jobs, though the test did not establish overlapping execution. Test jobs were rolled back or removed. The Security Advisor’s informational RLS finding reflects the intentional service-only access.
- Rechecked `/auth/v1/settings` after the phone test. Hosted anonymous sign-ins were still disabled. The `pg_cron` and `pg_net` extensions were available and uninstalled. The scheduler and Vercel endpoint are still pending.
- After the project owner reported enabling anonymous sign-ins, a fresh settings check on the confirmed Trashure project still returned `anonymous_users: false`. A direct anonymous signup returned HTTP 422 with `anonymous_provider_disabled` and created no test identities. Verify the saved provider setting in the Trashure dashboard before rerunning the hosted test.
- Selected `Hermes-4.3-36B` as the first Nous model to test. The local `.env.local` was initially created with the model ID and an empty key field. [Nous model card](https://huggingface.co/NousResearch/Hermes-4.3-36B)
- After the owner saved the Auth setting, two real Trashure sessions signed in anonymously and each received one Buyer Agent and one Seller Agent. The Auth API refreshed a session without changing its identity. The Data API denied guest access and returned no other identity's agent rows. Removed both test identities after verification.
- With the owner's Nous key, `node --env-file=.env.local scripts/check-nous.mjs` found 413 catalog entries. `Hermes-4.3-36B` was absent and the direct request returned HTTP 404. A live test against catalog-listed `deepseek/deepseek-v4-flash` through the same Nous endpoint returned the expected structured `report_ready` function call and validated its arguments. Updated only `AI_MODEL` in the ignored `.env.local` to the verified model.
- The demo plan now targets 3:40, places wallet authorization before funding, and covers collection and payment. Hedera prize eligibility confirmation is deferred.

Record exact commands, test results, blockers and next
actions here after each milestone.
