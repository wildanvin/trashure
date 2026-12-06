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
- Goal-based Buyer Agent discovery deployed and verified on Vercel.
- Independent Buyer and Seller Agent negotiation, inventory holds and durable worker recovery verified on Vercel.
- Marketplace funded request and automated escrow conversion verified on Hedera Testnet.
- Buyer collection, expired escrow refunds, and seller claim controls added to the marketplace.
- WalletConnect pairing and message signing verified over the live relay on a local Hedera Testnet build.
- The project owner paired MetaMask Mobile with the local WalletConnect test without a warning.

## Next

- [ ] Request a MetaMask domain review and verify clearance for the public Vercel URL.
- [x] Configure the Trashure WalletConnect project and verify the relay from a local build.
- [x] Verify a WalletConnect message signature with MetaMask Mobile on the local build.
- [ ] Verify the physical phone wallet and return flow on a cleared public deployment.
- [x] Verify the Supabase webhook and cron recovery through the persistent Vercel endpoint.
- [x] Add Buyer and Seller Agent negotiation once discovery works.
- [x] Connect the agent flow to a funded request and authorized escrow on Hedera Testnet.
- [x] Add buyer collection confirmation and seller claims to the marketplace.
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

## Phase 4 buyer discovery

- Get accepts a natural-language goal, an HBAR budget and a DIY preference. Nous generates search terms and suggests options from published listings. The server rechecks the selected listings and sums current asking prices in tinybar. It classifies multi-part plans as DIY and can recover a verified exact-title match when the model proposes no usable option.
- Applied `20261204001054_discovery_quota.sql` to the confirmed Trashure project. A rollback-only SQL check verified the six-request buyer limit, the forty-request daily limit and denial of direct client reads of the counters. Vercel stores the Nous key as a server secret. The public browser test checked 21 loaded client scripts for the credential.
- `npm run next:build` and `git diff --check` passed. Tested a 390 CSS-pixel browser locally and on Vercel. Live Nous selected an 85.25 HBAR ready-made desk and a 60 HBAR two-item DIY option that identified missing fastening hardware. Verified the listing links, exclusion of the 600 HBAR fixture, and a separate exact-title test with an empty model plan. Kept all four marked Quillcrest fixtures published at the project owner's request. [Get on Vercel](https://trashure-nine.vercel.app/get)

## Phase 4 agent negotiation

- Added listing negotiation on Get and participant activity on Sell. The
  two agents take independent Nous turns with separate private price
  limits. PostgreSQL limits the conversation to six messages and
  atomically holds a listing for 30 minutes when the agents agree.
  The agreement is off-chain and carries no HBAR commitment.
- Applied `20261204040554_agent_negotiation.sql` to the confirmed Trashure
  project after a rollback-only smoke test. Verified refusal of
  self-negotiation, stale and duplicate writes, offers outside policy,
  and reads by unrelated identities. Verified that the webhook
  credential alone cannot claim work or read private agent context.
- Deployed the authenticated Vercel worker with a Supabase insert
  webhook and one-minute Cron recovery. With the initial webhook
  suppressed for a test fixture, Cron picked up the queued job and
  live Nous reached an agreement in four turns.
- The first paid-listing run hit the six-turn cap after agents quoted
  matching prices without accepting. Updated the worker to treat a
  reply matching the previous price as acceptance and kept the
  database's price and lease checks. A focused check verified matching
  offers, different offers and rejection of fractional tinybar.
- `npm run next:build` and `git diff --check` passed. On Vercel deployment
  `dpl_FJhKieyxyMCHjYavLVvanfAKjMqg`, the agents agreed on 4.1234 HBAR
  in three turns after the buyer tab closed. A seller turn succeeded
  on retry. Separate 320 and 390 CSS-pixel browsers showed the same
  persisted transcript. An unrelated identity could neither read it
  nor start another negotiation while the item was held. Removed the
  disposable negotiation fixtures and kept all four Quillcrest listings
  published. [Get on Vercel](https://trashure-nine.vercel.app/get)

- Confirmed the owner's lipstick test reached an agreement at zero HBAR.
  Free listings now request a hold without a spending-limit field, and
  an accepted free hold shows that no payment is needed. Pickup
  confirmation is still pending. The browser now shares one Supabase
  client for sign-in, offer submission, and activity polling. Reproduced
  the duplicate-client warning on the prior build and verified free and
  paid holds, session persistence, and expiry at 360 CSS pixels using
  mocked browser API responses. `npm run next:build` passed. Both
  browser checks passed on Vercel deployment `dpl_35jsCHA628ZuHn9gYtS7LDDcZ3av`
  without the duplicate-client warning. [Get on Vercel](https://trashure-nine.vercel.app/get)

## Phase 5 funded request and escrow

- Added a missing-item request in Get and listing matching in Sell.
  Buyers link a wallet with a single-use signature challenge, fund a
  dedicated vault, and authorize an expiring HBAR limit. Sellers match
  an owned paid listing using a verified payout wallet. Acceptance
  queues conversion using the recorded amount and payout address.
- Applied `20261204050832_funded_marketplace.sql`. A rollback-only
  database check covered private drafts, challenge replay, request
  submission idempotency, exclusive worker leases, immutable signed
  transaction intent, seller ownership, and agreement to escrow enqueue.
  The Next.js build and all 36 Hardhat tests passed. At 360 CSS pixels
  the local Get panel prefilled the missing item, required a wallet, and
  preserved guest browsing without creating a session.
- Deployed the Testnet worker on Vercel. The public wallet prompts stay
  gated pending the existing MetaMask domain review. A scripted live
  run verified separate buyer and seller ownership signatures, rejected
  signature replay, created a vault on Hedera Testnet, and deposited
  0.01 HBAR. The initial draft expired during the pause before signing
  authorization. The 0.01 HBAR remains available to its owner in that
  vault. Continued with a fresh draft and the same test identities.
  [Project creation](https://hashscan.io/testnet/transaction/0xfe5cc9931e581ca6adf9f0e8338e34939f4503076c782ac88d11b6a96c2c67b9)
  [Deposit](https://hashscan.io/testnet/transaction/0x72b0e10fa3a46233232711dc51d0e950d9df30ed894448d6911d0984d5903fc0)
- On Vercel deployment `dpl_5YyPagxmqsnsEq31KfdcDUMbSsWi`, the buyer
  signed a 0.01 HBAR spending cap. An `eth_call` on Hedera Testnet
  reverted with `PerCommitCapExceeded` for a request one tinybar over
  that cap. The worker reserved 0.01 HBAR, then the agents agreed on
  0.007 HBAR after the seller matched a paid fixture. The worker
  converted the reserve into 0.007 HBAR of escrow and released 0.003
  HBAR to the buyer's vault. Verified the payout address, transaction
  receipt, mirror event, and balances, plus the app's escrow status
  for both participants and its absence from an unrelated session.
  Reallocated existing test fixture HBAR for fees. The scheduled worker
  recovered the delayed conversion and reconciled the receipt.
  [Authorization](https://hashscan.io/testnet/transaction/0xc598a82e757264e5d3c05d8d4098acfff6a0f8b8e0deacc5a6cc4444198af43f)
  [Reserve](https://hashscan.io/testnet/transaction/0x0983749dc6b6d8e6a6d3a1cf1a6b0df46423a9624d0913bbe728171831643f75)
  [Escrow conversion](https://hashscan.io/testnet/transaction/0x9dfe2b5ae0bd051fc125cbb441f9c4452dd40d4859e9e6486e808025fdc4c5d2)

## Phase 5 marketplace settlement

- Get reads the order from the verified escrow receipt and shows its
  current Hedera collection status. Confirming pickup requires the
  buyer's Testnet wallet and a receipt acknowledgement. The buyer
  can request a refund after the collection deadline. Sell shows the
  linked payout wallet's aggregate claimable HBAR and lets that wallet
  claim it. The browser remembers submitted hashes across reloads and
  verifies a matching event before showing a successful receipt.
- The build, type check, lint, and all 36 Hardhat tests passed.
  A 360 CSS-pixel browser test used a simulated wallet and ledger to
  check wrong-wallet handling, confirmation, receipt persistence,
  seller claims, and refunds. On the deployed site, a separate
  read-only check loaded the existing Testnet order and its actual
  escrow receipt.
- Deployed `dpl_934Fz173EyYG3hQ7xMweWWdfZegr`. Verified that Get and
  Sell show their funding panels and that guest browsing still works.
  MetaMask's URL check still returned `BLOCK` for the stable
  hostname, so signing remains paused there. Public mobile signing
  still needs verification after clearance. [Trashure on Vercel](https://trashure-nine.vercel.app/get)

## Phase 5 WalletConnect

- Configured the project's public Reown ID locally and on Vercel.
  Get, Sell, and the wallet diagnostic share the connector chooser.
  The funding panel restores its location after reload.
- The installed RainbowKit QR renderer passed `border: 0` to a
  version of `qr` that rejected it. Pinned its `cuer` dependency
  to `qr@0.5.5` and updated the existing npm lockfile. The
  zero-border encoder check and `npm run next:build` passed.
- On the loopback build, a browser generated a QR and paired
  with a temporary WalletConnect client through the real relay.
  It requested only `eip155:296` and verified one message signature.
  The test spent no HBAR. The prior simulated Coinbase extension
  check also passed, including funding-panel restoration after reload.
- The project owner paired MetaMask Mobile with the loopback build
  without a warning. Pairing with HashPack and a Testnet ECDSA account
  failed. The cause is unconfirmed.
- Deployed `dpl_3qgdiXa2w5rHRBUL4QLjx3xmEsGV`. Verified the public
  marketplace still serves listings and pauses wallet signing.
  The signature diagnostic is available on the loopback build.

## Phase 5 paid-sale rehearsal — 2026-12-04

- Started the wallet diagnostic at `http://127.0.0.1:3125/debug/wallet`
  and verified HTTP 200. The project owner used MetaMask Mobile and
  confirmed **Signature verified**. This step spent no HBAR.
- The local `/api/marketplace/wallet` endpoint returned HTTP 503. The
  local environment lacks `TRASHURE_TESTNET_EXECUTOR_KEY` and
  `TRASHURE_FUNDING_SECRET`. Vercel lists both as write-only production
  secrets. A paid sale through the marketplace is still pending.
- The standard Hardhat suite could not reach the HashIO relay. Ran
  `test/TrashureProtocol.test.ts` with a temporary non-forked config.
  The request deadline test now pins the next block timestamp to the
  deadline it checks. All 25 protocol tests passed, including the
  spending-cap rejection, collection and seller claim.

## Phase 5 hosted Testnet rehearsal deployment — 2026-12-04

- At the project owner's request, deployed `dpl_6jsSw6acHYGGHdMYUiuMpDEUQZce`
  to the existing Vercel hostname. Enabled `TRASHURE_TESTNET_FUNDING_UI=1`
  for this deployment through the build and runtime environment flags.
- Vercel reported `READY`. The public wallet endpoint returned chain
  ID 296 and the existing Testnet vault. The wallet diagnostic returned
  404. A browser at 390 CSS pixels verified the wallet controls in Get
  and Sell and loaded an existing Quillcrest listing. The public wallet
  signature and complete paid sale still need verification. The MetaMask
  domain review is pending. [Trashure on Vercel](https://trashure-nine.vercel.app/get)

### Wallet authorization during funded request setup

- The MetaMask desktop extension rejected the ownership signature with
  provider error `4100` after the wallet appeared connected on Vercel.
  The attempt stopped before creating a funded request or moving HBAR.
- Wallet verification now asks the selected connector for its current
  accounts. A denied signing permission or missing account prompts the
  user to disconnect Trashure in the wallet and reconnect on Testnet.
  Type checking and lint passed. Simulated providers reproduced `4100`,
  rejected a stale account before signing, and returned a valid ownership
  signature for an authorized account.
- Vercel deployment `dpl_DpAkr52E3Wrfup6Eq4sg6zC7SDLf` is `READY` on
  the public Trashure hostname. The hosted wallet endpoint returned chain
  296 and Get served enabled funding controls. A retry with the owner's
  MetaMask extension is still pending.

### Hosted 1 HBAR rehearsal request

- The project owner completed wallet verification, vault setup and
  request submission in the deployed marketplace. Hedera Testnet
  reported 1 HBAR available in the buyer vault and zero reserved.
- The worker staged the signed reserve transaction and scheduled retries.
  The executor had 0.32760420 Testnet HBAR against a maximum gas charge
  of 0.46559394 HBAR for the staged transaction. Requested a Testnet top-up
  so the worker can retry the same transaction. The reserve and sale are
  pending. The owner reported that the upfront setup took many steps.
- The 3 HBAR top-up succeeded and brought the executor balance to
  3.32760420 HBAR. The reserve job exhausted its retries and entered
  review after the request deadline. The Testnet vault still shows 1 HBAR
  available and zero reserved, and the request does not exist on-chain.
  The executor nonce remains 9, the nonce used by the staged transaction.
  The staged gas price was below the relay's quote at the time of the
  final check. The relay's rejection after the top-up was not recorded.
  [Top-up receipt](https://hashscan.io/testnet/transaction/0.0.7314364@1796426078.200315796)

## Phase 5 listing checkout and mobile release — 2026-12-04

- Listing checkout carries the accepted price and verified seller
  wallet into the existing reserve and escrow queue. The buyer starts
  checkout from the listing after the agents agree. Missing-item
  requests still let sellers match their inventory and negotiate.
- Get brings search and listings forward, with the Buyer Agent and
  funded orders in expandable sections. Sell links to orders and
  payouts. Vault setup shows one primary action at a time, with
  cancellation, revocation, release and withdrawal under Manage vault.
- Applied `20261205033401_listing_checkout.sql` to Trashure. A
  rollback-only database test verified buyer authorization, seller wallet
  requirements, exact price, retry idempotency, reserve-to-escrow enqueue,
  cancellation and removal of a collected listing. Type checking and
  lint passed. [End-to-end flow diagrams](FLOWS.md)
- Rechecked the expired rehearsal on chain 296. No reserve existed and
  the vault balance had returned to zero. Marked the request expired and
  archived its signed transaction inside the job record so it could no
  longer block the funding queue. The worker now checks its balance
  against the full gas allowance before signing new commitments.
- Vercel deployment `dpl_ARMAKBsEai9gg5pXoL1XDgSkaj7R` reported `READY`
  on the stable hostname with Testnet funding enabled. A 390 CSS-pixel
  browser smoke test checked Sell/Get, missing-item prefill, wallet
  controls, and the 0.007 HBAR price appearing in Checkout for a simulated
  agreement. The owner's live listing purchase and payout rehearsal is
  pending.

## Phase 5 payout readiness — 2026-12-05

- The owner negotiated and funded the **Cool hand sign** listing for
  0.005 HBAR on Vercel, then confirmed collection with the buyer wallet.
  Hedera reported the order settled and 0.005 HBAR claimable. Sell’s
  mobile claim failed while the verified payout wallet had 0 HBAR for
  fees. The listing was removed from public browse after collection.
  [Testnet escrow receipt](https://hashscan.io/testnet/transaction/0x37eb365f4b48f5dcef63dfd535a93d9bf82f948db293db212a8b22b5458a90c6)
- New paid listings require payout verification in Sell before
  publishing. Free listings continue without a wallet. Applied
  `20261205045742_verify_paid_listing_payout.sql` after a rollback-only
  test for free publishing, denied unverified paid publishing, verified
  publishing, and idempotent retries. Type checking and lint passed.
- Settlement checks the signing wallet’s Testnet balance before sending
  a transaction and explains fee, permission and cancellation errors.
  The order labels the pickup deadline as the buyer’s confirmation
  deadline. The seller can claim any time after confirmation.
- Vercel deployment `dpl_CVfhUaZAyHwG4DXWmqXE4UynR5kT` is live.
  At 390 CSS pixels, Sell blocked paid publishing before verification,
  allowed free listings, and enabled paid publishing with a simulated
  previously verified wallet. The actual 0.005 HBAR claim is pending.

## Phase 5 direct purchases and project planning — 2026-12-05

- Removed agent negotiation from buying an individual listing. A paid
  purchase uses the posted price and creates a temporary inventory hold.
  The buyer’s final approval queues the reserve for escrow. A free item
  can be reserved for pickup without a wallet. Existing escrow orders
  remain available in the buyer and seller order panels.
- Applied `20261205052243_direct_listing_buy.sql` to Trashure. Rollback
  tests covered price mismatch, duplicate checkout, competing buyers,
  cancellation, free pickup, posted-price reserve-to-escrow enqueue, and
  legacy agent holds. Type checking and lint passed.
- Refocused the Buyer Agent on projects. It proposes combinations of real
  listings, explains part roles, suggests assembly steps and tools, and
  identifies missing materials. The server rechecks listing availability
  and total prices. Agents still negotiate when a seller matches a funded
  request for a missing item. [Updated flow diagrams](FLOWS.md)
- Deployed `dpl_6ddEhukoYKZFLdaYPy1PzwoDdsLC`. At 390 CSS pixels, the
  public site showed the direct Buy action and wallet-free pickup. A real
  Nous run under a 75 HBAR budget proposed the reclaimed pine tabletop
  and wooden trestles for 60 HBAR, with three assembly steps and optional
  fasteners. The browser check made no new purchase on Testnet.

## Phase 5 Getty and Selly redesign — 2026-12-05

- Sell opens with Selly and guides sellers through a photo, details and
  review. Questions about the item adapt to its title. Getty leads Get
  with a project brief and an editable 75 HBAR reading-corner example.
  [Design system and mascot artwork](DESIGN.md)
- Published six clearly marked demo listings in Quito using the existing
  seller flow, with generated object photos and a combined price of 62
  HBAR. The existing fixtures also remain available. This design pass
  used the existing text-only Nous integration and escrow flow.
- `npm run next:check-types`, `npm run next:lint -- --max-warnings=0`,
  and `git diff --check` passed. Chromium review at 320 × 740, 390 × 844
  and 1366 × 900 checked for overflow and keyboard skip navigation. At
  390 × 844 it also checked photo preview, title prompts, listing review
  and Getty’s example. Real-phone rehearsal is with the project owner.
- Vercel deployment `dpl_6g99JHfkuSTjS3NdXhUp4X2k2w6q` reached `READY`.
  Public Sell and Get pages served the redesigned headings, both mascot
  assets and the demo inventory. [Public Get page](https://trashure-nine.vercel.app/get)

### Demo pricing and wallet access — 2026-12-05

- Repriced the six staged items in Trashure to 0.001 HBAR each after
  checking for active holds and funded orders. Verified all six prices
  in Supabase. Getty’s reading-corner example now budgets 0.006 HBAR.
- Replaced the static network label with the optional RainbowKit wallet
  picker on Sell and Get. Type checking and lint passed. Vercel deployed
  `dpl_HaChgUFeGmSgiygw2JMXNm1JHRKX` to the public hostname.
- Checked public Sell and Get in Chromium at 320, 390 and 1366 pixels.
  At 390 pixels, opened and dismissed the picker and verified the demo
  price and Getty’s example budget.
- The authenticated Nous model catalog lists the configured DeepSeek
  model as text-only and Qwen3-VL models as image-capable. Selly can use
  a dedicated vision model once the photo request is wired up.

### Selly photo drafts and illustrated Getty builds — 2026-12-05

- Selly uses Qwen3-VL 235B through Nous to draft a title and visible
  features from a selected photo and ask one relevant question. Verified
  that a sample lamp photo produces a lamp title and asks whether it
  turns on. Sellers can edit the draft or supply details themselves.
- Getty uses Gemini 3.5 Flash through Nous for its creative planning pass,
  with the default Nous model as a fallback. The server checks current
  listing IDs and integer tinybar totals. It validates the drawing
  shapes and their listing references before rendering numbered sketches.
- Published ten new labeled demo listings with generated photos through
  the existing seller flow. Each costs 0.001 HBAR. All ten photo URLs
  returned 200. Getty’s example is now a portable seed-starting station.
  The live-inventory API rehearsal returned two 0.004 HBAR builds with
  four and three sketches. One used a wire dish rack as a seed-packet file
  and a birch turntable under a steel drip tray.
- Type checking, lint and `git diff --check` passed. The photo and plan
  rehearsals did not publish an order or send a Hedera transaction.
- Vercel deployment `dpl_2YooxgWqgcBgDACeUUhNRA1QbNkc` is live. At
  390 × 844, Selly’s draft was editable and Getty’s live example returned
  a rotating seed station and a portable basket caddy. Each listed four
  parts totaling 0.004 HBAR and rendered four numbered sketches.

### Getty build checkout and generated illustrations — 2026-12-05

- Gave the title the full width of each Getty plan and moved the listed
  total below it on one line.
- **Get this build** prepares the listed purchases in one checkout.
  Buyers can set a separate cap for each missing item they want Getty
  to request. The buyer funds one vault and approves the total and
  per-order cap. The existing worker processes each part separately.
  Free parts use pickup holds. Collection and refunds stay per order.
- Applied `20261205071827_build_pack_checkout.sql` to Trashure. A
  rollback-only test covered stale pricing, two paid listings, one
  funded missing item, one free pickup, session isolation, duplicate
  submissions and cancelling a draft. The test signed no transactions.
- **Illustrate this build** uses Nano Banana 2.1 through Nous. It draws
  from the published listing photos and Getty’s written steps. The
  generated guide sits alongside the existing numbered diagrams.
- Type checking, lint and all 25 Hardhat protocol tests passed. A
  production browser check generated an illustration at 320 CSS pixels,
  verified the review total, and prepared and cancelled a real pack
  draft. Funding and pickup still need a live wallet rehearsal.
- Final Vercel deployment `dpl_6W5NRXJ1Ua4DC8vyxXRErJ5vLQUF` is live.
  Browser checks at 320, 390 and 1366 CSS pixels confirmed the full-width
  title, single-line total and absence of horizontal overflow.

### Photographic build previews, photo galleries and selling activity — 2026-12-05

- Getty uses Nano Banana Pro through Nous for separate finished-build
  and step-by-step photographic previews. The model receives the
  published photos, extra angles when available, and the written steps.
  Checked both generated views in the live browser at 390 CSS pixels.
- New listings support a cover photo and up to three additional angles.
  Applied `20261205203603_listing_photo_galleries.sql` to Trashure.
  Rollback tests verified that undeclared and withdrawn photos are
  hidden, missing photos block publication, and older clients can
  still publish. The hosted browser uploaded a three-photo gallery.
- Sell separates payout balance, orders and open buyer requests.
  Individually expandable cards show order status, value and receipts.
  Negotiations show the outcome, time and any agreed amount, with
  transcripts inside. A mobile check verified card expansion and the
  collected status from an existing Hedera receipt.
- Type checking, lint and `git diff --check` passed. This release sent
  no wallet transactions.
- Vercel `dpl_3uzPtViTLyFWDWQecpkeTT7AUb5Z` is live. All three
  gallery views opened on the public URL at 320 and 390 CSS pixels.
  The temporary gallery fixture was withdrawn after verification.

### Private pickup coordination and catalog filters — 2026-12-05

- Free holds and confirmed paid escrows open private buyer-seller threads.
  Sellers propose the pickup point and time. Buyers accept or request a
  change, then travel to the pickup point. Free collection withdraws the
  listing and paid collection still uses the existing Hedera action.
- Getty shows in-app pickup updates, ready parts and agreed times for a
  build pack. Get supports pickup area, maximum price, condition, free
  listings and price sorting before the catalog result limit.
- Applied `20261205211333_private_pickup_threads.sql` to Trashure. A
  rollback test verified message visibility, retries, seller authority,
  stale proposal rejection, hold extension and replacement, and the paid
  contract deadline. Type checking, lint and `git diff --check` passed.
- Vercel `dpl_4kzbqY4okj4BJmvdXdVLs54u2Gnw` is live. A 390-pixel mobile
  browser rehearsal used separate buyer and seller sessions to coordinate
  a two-item free pack. Verified third-party rejection, private messages,
  proposing and accepting a pickup, collection and release. Filters passed
  at 320 pixels. The temporary fixtures were withdrawn. The rehearsal
  signed no Hedera transactions.

### Fresh Getty examples — 2026-12-05

- **Try an example** asks Nous for a short buyer goal inspired by affordable
  listings. It fills the editable goal and a 0.006 HBAR sample budget.
- The example endpoint reuses the discovery quota and checks that each
  response is complete, at most two sentences and different from the recent
  examples on the page.
- Type checking, targeted lint and formatting passed. A live API check
  returned two different one-sentence examples and rejected a request
  without a buyer session.
- Vercel deployment `dpl_2xsYNQbZFmgmAhP5W1V8EjaYyJJw` is live.
  Two taps at a 390-pixel viewport filled different one-sentence goals.
  The budget was 0.006 HBAR and the goal remained editable.

### One Getty plan, seller request board and one-approval funding

- Getty returns a single verified recommendation. Isometric step diagrams
  show numbered parts and movement arrows. The photo-based assembly
  preview uses a consistent three-quarter view and reference materials.
- **Sell → Funded buyer requests** shows open requests before the private
  orders and payouts section. Sellers can match one of their paid listings
  to a request and start agent negotiation.
- Removed the scaffold ERC20 and HTS examples and their deploy scripts.
  Added the tagged `TrashureProtocol` deployment. The HBAR units probe and
  settlement test fixtures remain available for verification.
- Deployed the new Testnet vault at
  `0xac34d9124fde1f647a642a5b20ced75b463f9e9a`. New vault setup creates the
  project, deposits HBAR and sets the executor caps in one transaction.
  Existing projects and payouts continue on their original vault.
- The 29 local contract tests passed. A Hedera Testnet smoke check verified
  the buyer, 0.001 HBAR deposit, caps and expiry from one receipt, then
  withdrew all of its test principal.
- Vercel build `dpl_CP7wDnwywYfifnWh7qVvjbisfNp9` is Ready at the public
  Trashure hostname. It frames each diagram around the parts in that step.
- A mobile-width browser check verified one live Getty recommendation and
  the publicly visible Sell board with Orders & payouts closed.
  A live Nous request produced both the finished-build photo and the
  illustrated assembly sequence.

### Clean catalog for the physical demo — 2026-12-05

- Withdrew 28 published demo listings in the Trashure Supabase project.
  Removed five closed orders or requests, two closed build packs, ten
  closed negotiations, and two closed free pickup threads.
- Checked both Hedera Testnet vaults before cleanup. Kept six order or
  request records and one build pack that still carry recoverable balances,
  reserves, or escrow. Accounts, photo files and database configuration
  were preserved.

### Demo checkout restoration and listing dimensions — 2026-12-05

- Restored Testnet wallet checkout on the public Vercel alias and saved
  `TRASHURE_TESTNET_FUNDING_UI=1` as a Production environment setting.
  Verified the reported tripod listing offered wallet connection again.
- Selly proposes editable dimensions when the photo provides enough
  information. The listing retains the estimate label if the seller keeps
  the suggestion. Get shows the published dimensions and Getty uses them
  for fit checks. Removed provider names from the public Sell copy.
- Applied `20261206034406_listing_dimensions.sql` to Trashure. A rollback-only
  check verified dimension storage, idempotent publication, and the existing
  gallery RPC. Type checking and targeted lint passed.
- Vercel release `dpl_3D9MxmVt4M5hBz9KRdTuWWGYcQb1` is Ready on the public
  domain and uses the project-level Testnet setting. A 390-pixel browser
  check produced a live tripod estimate, submitted edited dimensions in
  a rehearsal, and confirmed the live checkout could connect a wallet.

### Funding status and vault refresh feedback — 2026-12-05

- Verified two recent buyer deposits and their executor authorizations on
  Hedera Testnet. Both reserves were queued before signing because the worker
  had 0.18037665 HBAR against a 0.44095934 HBAR fee budget per reserve.
- **Check vault** shows a loading state and reports the available, reserved
  and escrowed amounts on success. The funding status identifies the HBAR
  reserve stage. Type checking and targeted lint passed.
- Vercel deployment `dpl_J58eKTdurkxnnygsPMUMLLLKaG16` is Ready on the
  public Trashure domain. A phone-width browser check confirmed that a manual
  vault refresh reports all three balances. The pending reserves still need
  a worker fee top-up.
- Verified a 10 HBAR Testnet top-up and both subsequent reserve receipts.
  The worker had 9.58417645 HBAR after the two reserves. The tripod and
  missing-item deadlines passed with 0.05 HBAR and 0.01 HBAR, respectively,
  still reserved and available for release from their vaults.

### Testing allowance and conversational listing flow — 2026-12-06

- Two active sessions reached the old six-call hourly inference limit.
  Applied `20261206054838_demo_inference_allowance.sql` to Trashure, raising
  the allowance to 60 per identity per hour and 300 per UTC day across the
  project. A rollback-only check verified that both previous thresholds
  can be exceeded.
- Selly and Getty now address the user in first person. Selly drafts
  buyer-focused descriptions and asks up to two item-specific questions
  with optional answers. The selected answers carry into listing review.
  Sell and listing detail both support switching numeric measurements
  between centimeters and inches.
- Next.js type checking and lint passed. Verified representative unit
  conversions and legacy free-form dimension handling.
- Vercel deployment `dpl_AxDciaBXbTLE8ZW8vztjf7FSZ1NM` is live. A
  390-pixel browser check used the real tripod photo, confirmed an
  item-specific question and carried a selected answer and converted
  dimensions through review. The buyer unit switch also worked.

Record exact commands, test results, blockers and next
actions here after each milestone.

### Getty catalog matching — 2026-12-06

- Examples now use a published listing and a budget based on its price.
  Getty recognizes broad goals and useful individual items. When an unchanged
  generated example produces no model plan, its available source listing
  provides a fallback.
- Removed schematic diagrams from the plan view and added Getty as the
  browser tab icon. Photo previews remain available.
- Vercel deployment `dpl_2RbQSfVhA9bhboMqoCwm4xcV3zU9` is live. The
  exercise query returned the abdominal bench, and a generated chair
  example returned the listed chair. Type checking and targeted lint passed.
