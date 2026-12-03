# Trashure Financial Protocol

Proposed single Solidity contract: TrashureProtocol.sol.

Native HBAR only. Public testnet chain 296.
Local Hardhat chain 31337 for development.
No ERC20 issuance, HTS token, SaucerSwap or HCS dependency.

## Amount units: first proof of concept

HBAR has 8 native decimals. EVM JSON-RPC exposes
18-decimal compatibility amounts.

Do not assume Solidity msg.value units from frontend
formatting or local Hardhat behavior.

Deploy a payable probe on public testnet. Compare RPC
value, Solidity msg.value, contract balance, receipt and
mirror account balance. Test deposit and withdrawal.

Use integer arithmetic and explicit unit conversions.
Application amounts stored in tinybar.
Network fees separate from project principal.

## Roles

Owner:
- Creates and funds project.
- Authorizes executor and spending limits.
- Revokes authority.
- Confirms physical collection.
- Withdraws available funds.

Restricted executor:
- Creates funded requests.
- Creates funded escrow orders.
- Converts requests into orders.
- Cancels eligible requests.
- Cannot confirm delivery or withdraw owner funds.

Seller:
- Verified payout address.
- Claims earned payment.

Shared backend executor is a trusted component. Its
compromise could abuse authorized limits. Testnet only.

## Contract interface proposal

createProject(id)
deposit(id) payable
authorizeAgent(id, executor, totalCap, perCommitCap, expiry)
revokeAgent(id)
createRequest(id, requestId, maxAmount, expiry, termsHash)
cancelRequest(requestId)
expireRequest(requestId)
createOrder(id, orderId, seller, amount, expiry, termsHash)
convertRequestToOrder(requestId, orderId, seller, amount,
                      expiry, termsHash)
confirmCollection(orderId)
refundExpiredOrder(orderId)
withdrawAvailable(id, amount)
claimPayment()

## Accounting

Track available funds, request reserves, order escrow,
settled amounts and seller claimable balances.

Consumed budget = settled + live commitments.
Deposits do not automatically increase authorized limits.
Cancellation/refund releases commitment capacity.
Settlement permanently consumes the authorized budget.

Request conversion atomically releases unused reserve.
One funded request converts to one order.
Prevent duplicate IDs and repeated settlement/refund.

Owner withdrawals cannot touch reserved funds or seller
claimable balances. Revocation blocks new commitments
without invalidating previously funded orders.

Apply expiry, per-commit caps and cumulative caps to every
agent commitment path, including request conversion.

Confirm collection before expiry. Refund at/after expiry.
Use checks-effects-interactions and reentrancy protection.
Seller claims funds through pull payment.

Do not publish private instructions or pickup addresses.

## Transaction execution

Allowlisted contract methods only.
Explicit chain and contract validation.
Stable action IDs, durable transaction intent and nonce
coordination. Simulate where supported.
Reconcile unknown broadcasts before retrying.
Mark confirmed only after successful receipt and matching
contract event/state.

## Required tests

Deposit, authorization, funded request, conversion,
reserve release, over-limit rejection, unauthorized caller,
duplicate execution, revoked authority, expiry, refund,
collection confirmation, seller claim and withdrawal.

Test concurrent commitments and mobile owner signing.
No production funds. Physical fulfillment is not
independently verified by blockchain.
