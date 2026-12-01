# StreetPay Agent — API Reference

Base URL: `http://localhost:3000`

All responses are JSON. Error responses follow this structure:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [{ "field": "walletAddress", "message": "..." }]
  }
}
```

## Health

### GET /health
Liveness check.

### GET /health/ready
Readiness check — verifies database connectivity.

## Wallet

### GET /api/wallet/:address/balance

Reads tUSD8 and native gas balances directly from the Aevum chain.

**Response:**
```json
{
  "address": "0x...",
  "network": "Aevum Testnet",
  "chainId": 44005,
  "tusd8Balance": { "raw": "50000000", "formatted": "50.000000" },
  "nativeBalance": { "raw": "1000000000000000", "formatted": "0.001000" }
}
```

## Businesses

### POST /api/businesses

**Body:** `{ "walletAddress": "0x...", "name": "Acme Corp" }`

**Response:** 201 — the created business object.

### GET /api/businesses/:id

Returns the business.

## Suppliers

### POST /api/suppliers

**Body:** `{ "businessId": "<uuid>", "name": "Supplier A", "walletAddress": "0x..." }`

### GET /api/suppliers?businessId=\<uuid\>

Returns `{ "suppliers": [...] }`

### DELETE /api/suppliers/:id

Deauthorizes the supplier. Returns 204.

## Policies

### POST /api/policies

Creates a policy both in the DB and on-chain (signed by the owner key).

**Body:**
```json
{
  "businessId": "<uuid>",
  "agentAddress": "0x...",
  "maxPaymentAmount": "10",
  "totalBudget": "50",
  "expiryHours": 24,
  "name": "Supplier Payments"
}
```

**Response:** 201 — policy with `contractPolicyId` (on-chain ID).

### GET /api/policies?businessId=\<uuid\>

### GET /api/policies/:id

### POST /api/policies/:id/suppliers

**Body:** `{ "supplierId": "<uuid>" }` — authorizes the supplier's wallet on-chain for this policy.

### POST /api/policies/:id/fund

**Body:** `{ "amount": "50" }` — approves tUSD8 allowance and funds the policy on-chain.

**Response:** `{ "txHash": "0x...", "explorerUrl": "...", "policy": { ... } }`

### POST /api/policies/:id/revoke

Revokes the policy on-chain and in the DB. The agent is blocked immediately.

## Payments

### POST /api/payments/requests

**Body:**
```json
{
  "businessId": "<uuid>",
  "policyId": "<uuid>",
  "supplierId": "<uuid>",
  "amount": "5",
  "reference": "INV-2026-001",
  "description": "Web development services"
}
```

**Response:** 201 — payment request with `status: "PENDING"`.

Duplicate references for the same policy return `409 Conflict`.

### GET /api/payments?businessId=\<uuid\>[&status=PENDING|SUBMITTED|CONFIRMED|FAILED][&page=1&limit=20]

### GET /api/payments/:id

### POST /api/payments/:id/execute

**Header:** `Idempotency-Key: <uuid>` (required)

Executes the payment on-chain (agent key signs). Runs all 10 contract-level pre-checks. On rejection, returns the reason:

**Response (approved):** 202
```json
{
  "paymentRequestId": "<uuid>",
  "txHash": "0x...",
  "explorerUrl": "https://explorer-test.qday.info/tx/0x...",
  "status": "SUBMITTED",
  "agentDecision": "APPROVED"
}
```

**Response (rejected):** 200
```json
{
  "paymentRequestId": "<uuid>",
  "txHash": "",
  "status": "FAILED",
  "agentDecision": "REJECTED",
  "rejectionReason": "UNAUTHORIZED_RECIPIENT"
}
```

Rejection reasons: `POLICY_EXPIRED`, `POLICY_REVOKED`, `POLICY_INACTIVE`, `UNAUTHORIZED_RECIPIENT`, `EXCEEDS_TRANSACTION_LIMIT`, `EXCEEDS_TOTAL_BUDGET`, `INSUFFICIENT_FUNDS`, `DUPLICATE_REFERENCE`, `ZERO_AMOUNT`.

## Transactions

### GET /api/transactions?businessId=\<uuid\>

### GET /api/transactions/:hash

### GET /api/transactions/:hash/verify

**Always reads from the blockchain — never the database.** This is the authoritative proof endpoint.

**Response:**
```json
{
  "confirmed": true,
  "blockNumber": 1288,
  "timestamp": 1796106364,
  "status": "CONFIRMED",
  "explorerUrl": "https://explorer-test.qday.info/tx/0x..."
}
```

## Rate Limiting

300 requests per 60 seconds per IP (StreetJS RateLimiter).

## Authentication

Development mode: endpoints are unauthenticated (demo). Production: JWT required (StreetJS JwtService) — configure `JWT_SECRET`.
