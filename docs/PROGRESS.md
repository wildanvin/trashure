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
- Persistent Vercel project created and linked from the repository root.
- Stable public Vercel deployment verified on Hedera testnet.
- Native HBAR units verified with a live Hedera Testnet deposit and withdrawal (2026-12-03).
- Project vault and delegated spending limits implemented and verified locally.
- Funded request creation, cancellation and expiry implemented and verified locally.
- Funded request to escrow conversion implemented and verified locally.
- Buyer collection confirmation, expired-order refunds and seller claims implemented and verified locally.
- Funded-request, escrow, collection, payout and refund flow verified on Hedera Testnet (2026-12-03).
- First Sell-to-Get listing flow deployed and verified on Vercel with two browser sessions.
- The project owner confirmed the deployed marketplace works on a physical phone.

## Next

- [ ] Request a MetaMask domain review and verify that the public Vercel URL is cleared before resuming wallet tests there.
- [ ] Configure WalletConnect and verify the external wallet return flow on the stable Vercel deployment.
- [ ] Verify the Supabase webhook and cron recovery through the persistent Vercel endpoint.
- [ ] Add buyer goal-based discovery using real published listings and Nous.
- [ ] Add Buyer and Seller Agent negotiation once discovery works.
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
- Created the persistent `trashure` Vercel project in the owner's signed-in scope. Set the Next.js preset, `packages/nextjs` as the Root Directory, Node.js 22.x, and access to files outside the Root Directory for the npm workspace. Verified the local `.vercel/project.json` link and the ignored `.env.local` configuration.
- The first Vercel build failed to resolve `ws` from the wallet stack's hoisted `isows` package. Added the existing `ws@8.18.3` version to the root runtime dependencies and updated the npm lockfile. A clean `npm ci` from the staged frontend workspace resolved the peer, and `npm run hardhat:check-types` passed. The next Vercel preview built successfully and redirected unauthenticated visitors. Published the same testnet frontend to the public domain with `vercel deploy --prod --yes --json` from a staged copy without local credentials. Verified HTTP 200 on the landing page and HTTP 400 for a mainnet account lookup. [Trashure on Vercel](https://trashure-nine.vercel.app)
- The demo plan now targets 3:40, places wallet authorization before funding, and covers collection and payment. Hedera prize eligibility confirmation is deferred.

### Public wallet test blocker

- MetaMask flagged `trashure-nine.vercel.app` before connection and warned again on the wallet-check signature. The landing page returned HTTP 200. MetaMask's URL scan returned `recommendedAction: BLOCK` for the hostname without a reason.
- Reviewed `packages/nextjs/app/wallet-check.tsx`. Its signature button requests a plain-text challenge containing the origin, testnet chain and fresh nonce. It verifies the signature locally and sends no transaction or token approval. The domain classification remains unresolved. Pause public wallet testing on this URL pending MetaMask review. [MetaMask domain review guidance](https://support.metamask.com/stay-safe/safety-in-web3/deceptive-site-ahead-when-trying-to-connect-to-a-site/)
- The **Open in MetaMask** fallback uses MetaMask's documented in-app browser link when the browser has no injected wallet and WalletConnect is unconfigured. The screenshots showed the domain alert on the desktop extension path. The scan returned a domain classification independently of either connection path. WalletConnect's return flow is still pending. [MetaMask deeplinks](https://docs.metamask.com/metamask-connect/evm/guides/metamask-exclusive/use-deeplinks/) · [WalletConnect mobile linking](https://docs.walletconnect.com/wallets/flutter/mobile-linking)

## Phase 2 HBAR units probe — 2026-12-03

- Deployed `HbarUnitsProbe` to Hedera Testnet (296), contract `0.0.11719615`. The probe allows only its deployer to deposit and withdraw and does not integrate with the app. [Deploy receipt](https://hashscan.io/testnet/transaction/0xc86ddb44350927e2fc77eea12604bab90b92786fca323cfefcbb669445762b5d)
- Deposited 0.01234567 HBAR. The successful receipt recorded Solidity `msg.value` and contract balance as `1234567`. The mirror account balance was `1234567` tinybar. The relay reported `12345670000000000` for transaction `value` and for `eth_getBalance`. [Deposit receipt](https://hashscan.io/testnet/transaction/0x247a26d82ff7a8d1a408b248274171fa25e6cdfe61ec7bc91d921df87ed2e2f8)
- The successful withdrawal returned `1234567` tinybar to the deployer. The mirror transfer entry for the deployer showed a net debit of `3755665` tinybar because it also paid the `4990232` tinybar withdrawal fee. The Solidity, RPC and mirror contract balances all returned to zero. The deployer paid `43303546` tinybar in total transaction fees across all three receipts. [Withdrawal receipt](https://hashscan.io/testnet/transaction/0x911d85465a06ced58abb262159e84f30587397b15cf4681e9b475532720ce935)
- `npm run hardhat:test` passed all 11 tests. The two new tests cover local balance and full return of principal, empty amounts and unauthorized callers. `npm run hardhat:check-types` and `npm run hardhat:lint -- --max-warnings=0` passed. The probe runner also passed separately on local Hardhat (31337), where Solidity reported the same 18-decimal value as JSON-RPC. Both runner commands are in `docs/HEDERA.md`.

## Phase 2 vault and spending limits

- Added `TrashureProtocol.sol` with owner-scoped project IDs, deposits and withdrawals in tinybar, and one revocable, expiring executor authorization per project. The contract checks available funds and both spending caps before moving a commitment into reserve. Replacing an authorization preserves reserved funds and cannot lower the total cap below them.
- Reservation tests use a local-only harness. The vault has no public reservation entry point until funded requests are implemented. The vault milestone was verified locally. The earlier HBAR probe is the live testnet evidence for the amount conversion.
- `npm run hardhat:compile`, `npm run hardhat:check-types`, `npm run hardhat:lint -- --max-warnings=0` and `npm run hardhat:test` passed. The suite ran 19 tests, including the exact authorization expiry, competing commitments in the same block, project and executor isolation, and withdrawal rollback and reentrancy. Isolated Hardhat checks exercised the native-unit path with chain ID 296 and deployment rejection with chain ID 295. Neither check broadcast to a public network.

## Phase 2 funded requests

- Added `createRequest`, `cancelRequest` and `expireRequest` to `TrashureProtocol.sol`. Every request reserves its maximum amount in tinybar for one item. IDs are derived from a project ID and request salt and are single-use. Request records carry a deadline and terms hash.
- The owner or current unexpired executor can cancel before the request deadline. The owner retains that right after executor revocation or expiry. At the exact request deadline, expiry becomes permissionless and releases the original reserve in full. Terminal states prevent a second release.
- Replaced the reservation harness with tests of the public request functions. `npm run hardhat:compile`, `npm run hardhat:check-types`, `npm run hardhat:lint -- --max-warnings=0` and `npm run hardhat:test` passed. The suite ran 24 tests, including project isolation, duplicate creation, competing reservations, canceled or expired requests, and the exact deadline. Verification ran locally on Hardhat.

## Phase 2 escrow conversion

- Added `convertRequestToOrder`. The active executor converts an active request into one order at or below the reserved amount. Conversion records the seller, offer terms hash and collection deadline, moves the agreed amount into escrow and releases the remainder to the buyer's available balance. Order IDs are scoped to the project. Revocation preserves the order and a replacement cap includes its escrow.
- The conversion uses both the request and executor deadlines. The separate order collection deadline can extend beyond either. The contract rechecks the per-commit cap and cumulative cap without counting the replaced reservation twice. The vault stays on the local development path until collection confirmation, expired-order refunds and seller claims are ready for the testnet run.
- `npm run hardhat:compile`, `npm run hardhat:check-types`, `npm run hardhat:lint -- --max-warnings=0` and `npm run hardhat:test` passed. All 30 tests ran locally on Hardhat. The new cases covered discounted and full-price conversion, escrow isolation, exact deadlines, changed authorization and duplicate conversion or order IDs.

## Phase 2 collection, refunds and claims

- Added `confirmCollection`, `refundExpiredOrder` and `claimPayment`. Only the buyer can confirm before the order deadline. Confirmation credits the seller, and the seller claims to the recorded payout address. Anyone can invoke a refund at or after the deadline, returning the escrow to the buyer's available vault balance. A terminal order cannot be confirmed or refunded again.
- The executor address must differ from the project owner. Settled spending continues to count toward the cumulative cap after the seller claims and after reauthorization. Refunded escrow releases budget capacity. Claim balances stay available after a failed payout, and the withdrawal and claim paths share a reentrancy guard.
- `npm run hardhat:compile`, `npm run hardhat:check-types`, `npm run hardhat:lint -- --max-warnings=0` and `npm run hardhat:test` passed. The 36 local tests cover authorization, the exact order deadline, duplicate settlement and refunds, seller balance isolation, and payout failure and retry. A separate isolated Hardhat run using chain ID 296 exercised the native tinybar path. It paid a 750,000-tinybar seller claim, refunded 500,000 tinybar at the deadline and reconciled the vault to zero after the buyer withdrew the remaining balance.

## Phase 2 live protocol verification — 2026-12-03

- Ran `scripts/checkTrashureProtocol.ts` against Hedera Testnet chain 296 with distinct buyer, executor and seller accounts. Deployed vault `0.0.11720067`, created a project and deposited 0.03 HBAR. The executor's request for 1,000,001 tinybar exceeded the 1,000,000-tinybar per-commitment cap. The mined transaction reverted with `PerCommitCapExceeded` and left the buyer's available balance intact. [Vault](https://hashscan.io/testnet/contract/0.0.11720067) · [Rejected spend](https://hashscan.io/testnet/transaction/0xd145fcba7b7a54d22a1e24aedb41a0e3c2d0494e513e8758b3ad37e8df27d223)
- Converted a 1,000,000-tinybar request into 750,000 tinybar of escrow and released 250,000 tinybar. The buyer confirmed collection and the seller claimed 750,000 tinybar. The mirror transfer confirmed the full principal and separately recorded a 5,444,534-tinybar transaction fee for the claim. [Conversion](https://hashscan.io/testnet/transaction/0x4c3378cfae893a7cc8784754bdcd58001a283aa3099da61a9a5518b854ecd103) · [Collection](https://hashscan.io/testnet/transaction/0x3060508a31189cf507ac8e5ce532f0826935ccc398f015f55ccea1128022cbfd) · [Seller claim](https://hashscan.io/testnet/transaction/0x5ee04354cc0f7d97bcc6caa980d74e6f888fa0806a291b42e2bd2d0c2b5315db)
- Converted a second request, revoked the executor and waited for the real collection deadline. The former executor invoked the permissionless refund and returned 500,000 tinybar to the buyer's available balance. The buyer withdrew 2,250,000 tinybar and both the JSON-RPC relay and mirror node reported a zero vault balance. [Refund](https://hashscan.io/testnet/transaction/0x0c16227b12841395ef1de1e19f85289777cb6d62e5930cad3b8b4ef621d7f7cf) · [Buyer withdrawal](https://hashscan.io/testnet/transaction/0x5053744d1da331a8cfa26ffe5fff640aaa12e70eeb8859442eedd750da486d4b)
- A relay funding transfer to a fresh alias and an escrow conversion both reported `INSUFFICIENT_GAS`. Funded the role accounts using native Hedera transfers, switched successful protocol calls to estimated gas with a margin, and resumed on the original vault after verifying its funded request and rejection. `npm run hardhat:check-types`, `npm run hardhat:lint -- --max-warnings=0` and `git diff --check` passed. The live run used scripted Testnet signers. The mobile wallet and marketplace integration remain separate milestones.

## Phase 3 first Sell-to-Get flow

- Added Sell at `/` and Get at `/get`. Sell accepts a camera or gallery photo, an exact HBAR price including Free, condition, approximate pickup area and optional story. Publishing starts an anonymous Supabase session when needed. Get searches only published listings and can be used without a session.
- Applied `20261203232424_marketplace_listings.sql` to the confirmed Trashure project after a rollback-only schema check. Public listing fields and private seller settings have separate grants and row policies. The upload handler re-encodes photos to WebP, and the private bucket permits guest reads for published listings. Supabase's advisor flagged anonymous policies as expected for the project. Verified the actual access boundaries with the Data API and Storage.
- `npm run next:build` and `git diff --check` passed. Automated Chromium checks passed with a 390 CSS-pixel seller session and separate 320 CSS-pixel guest session, both locally and on Vercel. Verified session creation on publish, reload persistence, image decode with EXIF removed, exact eight-decimal HBAR display, private-field isolation and denial of a second user's photo overwrite. Removed the disposable test listings, photos and identities. [Trashure on Vercel](https://trashure-nine.vercel.app)
- The project owner confirmed that the deployed marketplace worked on a physical phone.

Record exact commands, test results, blockers and next
actions here after each milestone.
