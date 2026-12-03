# Trashure - Coding Agent Instructions

Trashure is a mobile-first, agent-powered circular economy
marketplace for the ETHGlobal Hedera Smartest DeFi Agent track.

Slogan: One person's trash is another's treasure.

## Before coding

Read README.md and every Markdown file in docs/.
DECISIONS.md supersedes older proposals.

## Mandatory constraints

- Human-first experience, agent-first infrastructure.
- Two primary screens: Sell and Get.
- Mobile-first responsive UI with camera/gallery uploads.
- No visible registration, email or Google authentication.
- Invisible anonymous Supabase identity.
- One Buyer Agent and one Seller Agent per identity.
- Individual listings with optional lore.
- Real agent negotiation and funded requests.
- Native HBAR only, Hedera testnet.
- External wallets connected only when needed.
- Contract-enforced spending limits and revocable permissions.
- Buyer confirms physical collection.
- Nous Research API, not OpenAI inference.
- Custom event-driven agent engine.
- Scaffold HBAR with npm workspaces.
- Vercel serverless functions and durable Supabase jobs.
- No standalone worker server.
- No Collections, HCS, SaucerSwap or USD conversion in MVP.

## Development workflow

Work incrementally, one milestone at a time.
Inspect the actual scaffold before making architectural changes.
Preserve generated workspace scripts and dependency lockfiles.
Explain significant changes before implementation.
Run relevant tests and update docs/PROGRESS.md.
Do not implement stretch goals without approval.
Never expose credentials or commit secrets.
Never give AI models private keys or arbitrary transaction access.
Never deploy to mainnet.
Freeze features at 75% of available hackathon time.
Protect time for the demo video and verified submission.
