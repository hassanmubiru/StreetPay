# StreetPay Agent — 5-Minute Demo Script

## Prerequisites

- API running (`pnpm --filter @streetpay/api dev`)
- Agent runtime running (`pnpm --filter @streetpay/agent dev`)
- Frontend running (`pnpm --filter @streetpay/web dev`)
- PostgreSQL container running
- Anvil (local demo) or Aevum testnet (live demo)
- A funded wallet (tQDAY for gas, tUSD8 for payments)

## Part 1: The Problem (30s)

> "Small businesses pay suppliers manually: manual bank transfers, manual
> reconciliation, no visibility. And when you try to automate payments, you
> have to hand an AI agent full access to your money.
>
> StreetPay fixes this: you authorize an agent to pay your approved suppliers
> within strict limits — and the smart contract enforces every rule on-chain.
> The agent can never exceed your budget, never pay an unapproved wallet,
> and you can revoke it instantly."

## Part 2: Connect and Authorize (60s)

1. Open http://localhost:5173
2. **Wallet screen** — connect MetaMask (or the test wallet)
3. Point out: address, Aevum Testnet chain, tUSD8 balance, gas balance
4. Register the business

**Script:**
> "I connect my business wallet. The app reads my real tUSD8 balance from
> the Aevum chain — nothing is simulated. I register my business."

5. Go to **Policies** — create a new policy:
   - Agent wallet: (paste agent address)
   - Max payment: 10 tUSD8
   - Total budget: 50 tUSD8
   - Expiry: 24 hours

**Script:**
> "I authorize an agent with a 50 tUSD8 total budget, 10 tUSD8 max per
> payment, expiring in 24 hours. This creates a real on-chain policy."

## Part 3: Fund the Policy (30s)

1. Click **Fund Policy** on the new policy — enter 50 tUSD8
2. Show the transaction hash and explorer link

**Script:**
> "I fund the policy with 50 tUSD8. This is a real ERC-20 transfer — the
> tokens are now held by the vault contract. The agent can only spend what
> is in the policy."

## Part 4: Autonomous Payment (90s)

1. Go to **Suppliers** — add "Kampala Web Services" with its wallet
2. Go to **Payments** — create a request:
   - Policy: the one created
   - Supplier: Kampala Web Services
   - Amount: 5 tUSD8
   - Reference: INV-2026-001
3. Watch the **Agent Activity** screen — the agent picks it up within seconds
4. Show the evaluation log: "request_received → evaluation → APPROVED → payment_submitted"
5. The payment request status transitions: PENDING → SUBMITTED → CONFIRMED

**Script:**
> "I create an invoice for 5 tUSD8. My agent picks it up automatically,
> evaluates it against the policy — supplier authorized, amount within
> limit, budget sufficient — and executes the payment on-chain."

## Part 5: Blockchain Proof (30s)

1. Go to **Transactions** — show the confirmed transaction
2. Click the **explorer link** — opens the real block explorer page
3. Point out: transaction hash, block number, recipient, amount, tUSD8 transfer event

**Script:**
> "Every payment is independently verifiable. This is the actual transaction
> on the Aevum block explorer — hash, block, recipient, amount. The verify
> endpoint reads directly from the blockchain, never from our database."

## Part 6: Security Demo (60s)

### Unauthorized supplier

1. Add a new supplier "Rogue Vendor" (not added to the policy on-chain)
2. Create a payment request to Rogue Vendor
3. Watch the agent REJECT it: `UNAUTHORIZED_RECIPIENT`

**Script:**
> "What if someone tries to route a payment to an unauthorized wallet? The
> agent rejects it. And even if a compromised agent tried to bypass this,
> the smart contract itself would revert the transaction."

### Over-limit payment

1. Create a payment request for 15 tUSD8 (limit is 10)
2. Agent REJECTS: `EXCEEDS_TRANSACTION_LIMIT`

### Revocation

1. Go to **Policies** — revoke the active policy
2. Create a new payment request
3. The API rejects it: policy is REVOKED

**Script:**
> "Finally, revocation. The moment I revoke, the agent can never execute
> another payment — even requests already pending are blocked. The owner
> always retains full control."

## Summary (15s)

> "That's StreetPay: programmable stablecoin payments where the agent does
> the work and the smart contract enforces the rules. Businesses delegate
> payment execution without surrendering control of their money."

---

## Running the Security Tests

```bash
# Full automated security suite
bash tests/e2e/security-tests.sh
```

Expected output: 9 checks passed.

## Demo Evidence Log

| Test | Result | Evidence |
|---|---|---|
| Authorized payment | APPROVED + confirmed on-chain | tx hash + block number |
| Duplicate reference | 409 at create layer | HTTP response |
| Unauthorized supplier | REJECTED with UNAUTHORIZED_RECIPIENT | agent log |
| Over-limit amount | REJECTED with EXCEEDS_TRANSACTION_LIMIT | agent log |
| Idempotency replay | Same txHash returned | HTTP response |
| Post-revocation block | 422 "Policy is not active" | HTTP response |
| On-chain verification | confirmed: true, block number | verify endpoint |
