# StreetPay Agent — Security Documentation

## Trust Hierarchy

```
Smart Contract (highest authority)
  └─ API Backend
       └─ Agent Runtime
            └─ Frontend (display only)
```

## What the Smart Contract Enforces

The `AgentPaymentVault` contract independently verifies all 10 conditions on every `executePayment()` call:

1. **Caller is the authorized agent** — the specific wallet address recorded in the policy
2. **Policy exists** — policyId must have a registered owner
3. **Policy is active** — `active == true`; revocation sets this to false immediately
4. **Policy has not expired** — `block.timestamp < expiry`
5. **Amount > 0** — zero-value payments are rejected
6. **Recipient is authorized** — wallet must be explicitly added by the owner via `addSupplier()`
7. **Within per-transaction limit** — `amount <= maxPayment`
8. **Within total budget** — `totalSpent + amount <= totalBudget`
9. **Sufficient funded balance** — `fundedBalance >= amount`
10. **No duplicate reference** — each `paymentReference` can be used exactly once per policy

**A compromised API process cannot bypass these checks.** The contract is the enforcement layer.

## What Requires Application Trust

| Concern | Layer | Notes |
|---|---|---|
| Business identity | DB | Wallet address is the identity; no KYC |
| Supplier names | DB | Only the wallet address matters for payments |
| Payment descriptions | DB | Treated as metadata only; not used for authorization |
| Transaction status (UI display) | Chain | `/api/transactions/:hash/verify` always reads from chain |

## Attack Surface

### Private Keys

- `OWNER_PRIVATE_KEY`: Held only in the API process. Used to create/fund/revoke policies and authorize suppliers. If compromised, an attacker can interact with policies that this address owns — but cannot exceed the on-chain limits.
- `AGENT_PRIVATE_KEY`: Held only in the API process. Can only call `executePayment()` on the vault — and only on policies where this address is the registered agent. Cannot create policies, add suppliers, or withdraw funds.
- Never in frontend code. Never in Git. Never in logs.

### Prompt Injection

The agent runtime accepts payment requests as structured data from the API. It does NOT parse free-text supplier messages or invoice descriptions to determine authorization. The LLM adapter (if used) only interprets request descriptions for parsing — it cannot modify policy permissions, spending limits, or supplier lists.

### Reentrancy

`executePayment()` uses:
- `ReentrancyGuard` (OpenZeppelin)
- CEI pattern: state changes (totalSpent, fundedBalance, usedReferences) happen before the token transfer

### ERC-20 Interaction

Uses OpenZeppelin `SafeERC20.safeTransfer()` and `safeTransferFrom()` which revert on failed transfers and handle non-standard token return values.

## Known Limitations

1. **No external security audit.** This is a hackathon submission. The contract has been tested (36 test cases including fuzz) but not audited by a security firm.
2. **Single-owner model.** The vault does not support multi-sig policy ownership.
3. **No time-locked revocation.** Revocation is immediate which is correct for the security model but means owners should monitor carefully.
4. **Private key custody.** The API process holds both owner and agent keys. Production deployments should use a hardware security module or key management service.
5. **RPC provider trust.** The system trusts the Aevum RPC endpoint. A malicious RPC could serve stale data to the monitoring layer (but cannot affect on-chain state).
6. **No upgrade path.** The vault contract is not upgradeable. A new deployment would require migrating policies.

## Deployment Security

- Never deploy to mainnet with test keys
- Set strong `JWT_SECRET` (≥32 chars) and `SESSION_KEY` (64 hex chars) in production
- Set `CORS_ORIGINS` to only your frontend domains in production
- Use `NODE_ENV=production` which enforces required secrets
- PostgreSQL credentials should be rotated per environment
