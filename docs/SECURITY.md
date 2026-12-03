# Security

- Never expose user keys or give models signing authority.
- Dedicated limited testnet executor only.
- No mainnet configuration for public execution.
- Contract-enforced cumulative and per-order spending caps.
- Explicit owner authorization, expiration and revocation.
- No agent settlement or autonomous limit increase.
- RLS plus deterministic server authorization.
- Wallet ownership verification with replay protection.
- Treat listing text, lore and offers as untrusted input.
- Validate all tool inputs against trusted current state.
- Atomic reservations and unique transaction identifiers.
- Durable job claims, retries and receipt reconciliation.
- No public exact pickup addresses or sensitive metadata.
- Never commit env files, passwords or private keys.
- Test unauthorized actions, concurrent commitments,
  double settlement, stale offers and reentrancy.
- Fail closed when amounts or chain state are ambiguous.

Anonymous users may lose off-chain history.
Shared executor remains a trust assumption.
This is a testnet prototype, not production custody.
