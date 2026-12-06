# Trashure Financial Protocol

`TrashureProtocol.sol` implements the project vault,
delegated spending limits, funded requests, escrow,
collection confirmation, refunds and claims.

Native HBAR only. Public testnet chain 296.
Local Hardhat chain 31337 for development.
No ERC20 issuance, HTS token, SaucerSwap or HCS dependency.

## Deploy TrashureProtocol

The one-approval Testnet vault is at
`0xac34d9124fde1f647a642a5b20ced75b463f9e9a`.
The earlier vault still handles the projects and payouts it holds.

Run the dedicated Hardhat deployment with an encrypted, funded Testnet deployer.

```sh
npm run hardhat:deploy -- --network hederaTestnet --tags TrashureProtocol
```

For automation, pass `__RUNTIME_DEPLOYER_PRIVATE_KEY` through a private
environment file to the workspace's `hardhat deploy` command. The deployment
task records the receipt and regenerates the scaffold contract declarations.
The original vault was deployed by `scripts/checkTrashureProtocol.ts`.

`openFundedProject` creates a project owned by the signing wallet, deposits
the supplied HBAR and sets the total authorization cap to that deposit. The
per-commitment cap and expiry travel in the same transaction. The worker
then reserves funds and confirms publication. First-time wallet ownership
verification remains a message signature with no HBAR fee.

## Amount units: first proof of concept

HBAR has 8 native decimals. EVM JSON-RPC exposes
18-decimal compatibility amounts.

Do not assume Solidity msg.value units from frontend
formatting or local Hardhat behavior.

The payable probe on Hedera Testnet (296) confirmed that
JSON-RPC uses 18-decimal amounts for transaction `value`
and `eth_getBalance`. Solidity's `msg.value`, contract
balance and internal HBAR transfers use tinybar, as does
the mirror node's account balance. One tinybar is
10,000,000,000 JSON-RPC units. Local Hardhat (31337) uses
18-decimal values for both JSON-RPC and Solidity. Local
tests of the protocol must account for this difference.

Use integer arithmetic and explicit unit conversions.
Application amounts stored in tinybar.
Network fees separate from project principal.

### Reproduce the probe

Run the probe in the Hardhat workspace with a funded
testnet account imported or generated using the scaffold's
encrypted deployer commands.

```sh
npm exec -w @sh/hardhat -- hardhat run scripts/checkHbarUnits.ts --network hederaTestnet
```

Use `--network hardhat` for the local check. The probe
deploys a new contract, deposits 0.01234567 HBAR and
withdraws to the same account. If a broadcast times out,
inspect the probe address and any printed hashes before
retrying. A confirmed leftover deposit can be recovered
by calling `withdraw()` on that probe as its deployer.

### Run the full protocol smoke test

Use three funded, dedicated Hedera Testnet ECDSA accounts.
Keep their keys in a private local environment file with
`__RUNTIME_DEPLOYER_PRIVATE_KEY` for the buyer,
`TRASHURE_SMOKE_EXECUTOR_KEY` for the executor and
`TRASHURE_SMOKE_SELLER_KEY` for the seller.

```sh
cd packages/hardhat
node --env-file="$TRASHURE_TESTNET_ENV_FILE" ../../node_modules/.bin/hardhat \
  run scripts/checkTrashureProtocol.ts --network hederaTestnet
```

The test deploys a new vault, deposits 0.03 HBAR, and
checks an on-chain spending rejection, collection and
seller payment, expiration and refund of a second order,
and withdrawal of the remaining principal. It logs each
transaction hash before submission and reconciles the
seller transfer and final vault balance with the mirror
node. Fees are charged separately to the test accounts.
If a call times out, inspect its hash and the printed
vault and order IDs before starting another run.
To resume after the first request was funded and before
conversion, keep the same keys and set
`TRASHURE_SMOKE_DEPLOY_HASH` and `TRASHURE_SMOKE_REJECTION_HASH`.
The script checks the deployed bytecode, recorded reserve,
and expected rejection before continuing on that vault.

## Roles

Owner:
- Creates and funds project.
- Authorizes executor and spending limits.
- Revokes authority.
- Cancels open funded requests.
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

createProject(salt) returns (projectId)
deposit(id) payable
authorizeAgent(id, executor, totalCap, perCommitCap, expiry)
revokeAgent(id)
createRequest(id, requestSalt, maxAmount, expiry, termsHash) returns (requestId)
cancelRequest(requestId)
expireRequest(requestId)
createOrder(id, orderId, seller, amount, expiry, termsHash)
convertRequestToOrder(requestId, orderSalt, seller, amount,
                      collectionDeadline, termsHash) returns (orderId)
confirmCollection(orderId)
refundExpiredOrder(orderId)
withdrawAvailable(id, amount)
claimPayment()

## Vault and delegated authority

The contract derives a project ID with
`keccak256(abi.encode(owner, salt))` and emits it in
`ProjectCreated`. The same owner and salt cannot create
another project. Two owners can use the same salt.

Only the project owner can deposit, withdraw available
funds, authorize an executor or revoke authority. The
executor must use an address distinct from the project
owner. The ledger and amount arguments use integer
tinybar on both supported chains. On local Hardhat the
vault requires exact multiples of the conversion factor.

A reservation requires the current executor, a block
timestamp strictly before expiry, enough available funds,
and room under both caps. Revocation and replacement
preserve live reservations and escrow. Replacing the policy
requires a total cap covering both live and settled amounts.
A lower per-commit cap applies to new commitments.

## Funded request lifecycle

The current executor creates a request for one unit and
reserves its maximum amount from the project in the same
transaction. A future deadline and a nonzero terms hash
are required. The contract derives the request ID with
`keccak256(abi.encode(projectId, requestSalt))`. That ID
can be used once, including after cancellation or expiry.
Keep private instructions and pickup addresses out of
the request terms.

Before the request deadline, the owner or the project's
current, unexpired executor can cancel it. A request can
outlive the executor's authorization. Revocation and
authorization expiry leave the reserve in place, and the
owner can still cancel it before the request deadline.

At or after the request deadline, any caller can invoke
`expireRequest`. Cancellation and expiry each return the
full reserve to the same project's available balance and
restore room under the total cap. The terminal status
prevents a second release. Expiry requires a transaction.

## Escrow conversion

The current executor can convert an active request before
both its deadline and the authorization expiry. The agreed
price must be positive, within the reserved amount, and
within the active spending limits. The total cap counts
live request reserves, order escrow and settled spending,
with the old reserve replaced by the final order amount.

The contract records the seller's payout address, the
accepted offer's terms hash and a future collection
deadline. The collection deadline may extend beyond the
request or authorization deadline. The contract derives
the order ID with `keccak256(abi.encode(projectId, orderSalt))`.
Each order ID is single-use, and a converted request points
to one order. Conversion moves the agreed amount into
escrow and returns the difference to the project's available
balance. HBAR stays in the vault at conversion.

## Collection, refunds and payment claims

Only the project owner can call `confirmCollection` while
the order is in escrow and before its collection deadline.
Confirmation credits the order's seller and moves the
amount from escrow into the project's settled spending.
Executor revocation or expiry leaves this owner action
available until the collection deadline.

At the deadline or later, anyone can call `refundExpiredOrder`
on an escrowed order. The funds return to the project's
available balance and restore room under the spending cap.
Confirmation and refund are terminal order actions, each
available once at most.

`claimPayment` pays the caller's full accrued seller balance
to the recorded payout address. Seller credit persists after
the collection deadline, and a failed transfer preserves it
for retry. A successful claim clears the seller credit while
the paid amount keeps counting toward the project's total cap.

Get loads the order from the confirmed conversion receipt and
reads its collection status directly from Hedera. The buyer
confirms receipt of the item before signing the collection
transaction. An expired escrow offers a refund instead.
Sell reads the verified payout wallet's balance and offers
one claim for the full accrued amount. Both screens use
successful receipts and matching events to show HashScan links.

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
