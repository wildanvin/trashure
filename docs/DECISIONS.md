# Approved Decisions

- Brand: Trashure.
- Slogan: One person's trash is another's treasure.
- Human-first UX, agent-first infrastructure.
- Two personal agents per anonymous identity.
- No visible registration or email/Google authentication.
- Two main screens: Sell and Get.
- Mobile-first responsive application and camera-based demo.
- Individual listings, optional lore and seller instructions.
- Funded requests are core.
- External wallet, connected just in time.
- Native HBAR only.
- Buyer confirms collection.
- Own financial protocol, no SaucerSwap dependency.
- Contract-enforced spending restrictions.
- Nous Research API available; OpenAI key unavailable.
- Custom agent engine, Vercel functions, Supabase jobs.
- Scaffold HBAR with npm workspaces.
- Collections and HCS deferred.
- Development proceeds one milestone at a time.
- Protect video and submission time.
- One unit per funded request and one order per request in the MVP.
- Test the mobile wallet on the Vercel HTTPS deployment.
- Defer Hedera prize eligibility confirmation while building the MVP.

## Proposed implementation details

Supabase anonymous sessions, shared limited executor,
pull payments, bounded negotiation
rounds and a feature freeze at 75% of elapsed event time.

## Outstanding validation

Event deadline and kickoff in the Hacker Dashboard.
Nous model capabilities and API endpoint.
Actual HBAR units on testnet.
Mobile external wallet signing.
Anonymous session isolation and durable serverless jobs.
Contract expiry/refund and authorization semantics.
