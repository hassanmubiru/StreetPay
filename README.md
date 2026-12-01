# StreetPay Agent

**Programmable Stablecoin Payments for Humans and AI Agents**

A programmable stablecoin payment infrastructure that enables businesses to authorize autonomous agents to execute controlled blockchain payments — without surrendering control over their funds.

**Businesses should be able to delegate payment execution without giving AI agents unrestricted access to business money.**

## The Core Demonstration

A business owner authorizes an agent → the agent receives a supplier payment request → the agent executes the payment within the owner's limits → the smart contract enforces those restrictions → Aevum confirms the transaction → StreetUI displays independently verifiable proof.

## Network

| Parameter | Value |
|---|---|
| Network | Aevum Testnet (QDay) |
| Chain ID | 44005 |
| RPC | https://rpc-test.qday.info |
| Explorer | https://explorer-test.qday.info |
| Stablecoin | tUSD8 (6 decimals) |
| tUSD8 Address | 0x456569838f1d43009A91ebA4263147Afd7233483 |
| **AgentPaymentVault (LIVE)** | **0x5517788A106Eb1a6d573E56e8c5081bF16854cbd** |
| Deploy tx | [0xe9a722...cedb](https://explorer-test.qday.info/tx/0xe9a722571f568eafdaada49a17260ede6a84d4204d7caaba43917f86580dcedb) (block 4603713) |

## Quick Start (Local Anvil)

```bash
# 1. Clone and install
git clone <repo-url> && cd streetpay-agent
pnpm install

# 2. Start PostgreSQL and apply schema
docker run -d --name streetpay_pg -e POSTGRES_USER=streetpay \
  -e POSTGRES_PASSWORD=streetpay -e POSTGRES_DB=streetpay \
  -p 127.0.0.1:5434:5432 postgres:16-alpine
docker exec -i streetpay_pg psql -U streetpay -d streetpay \
  < apps/api/migrations/001_initial_schema.sql

# 3. Start Anvil (local chain 44005 mirror) and deploy
anvil --chain-id 44005 --port 8545 --block-time 1 &
cd packages/contracts && forge script script/LocalDeploy.s.sol \
  --rpc-url http://127.0.0.1:8545 --broadcast && cd ../..

# 4. Configure .env (see docs/DEPLOYMENT.md for full guide)

# 5. Run the stack
pnpm --filter @streetpay/api dev      # API :3000
pnpm --filter @streetpay/agent dev    # Agent runtime
pnpm --filter @streetpay/web dev      # UI :5173
```

## Verified End-to-End Workflow

The full payment workflow has been verified on a local Anvil chain (chain ID 44005, mirroring Aevum):

1. ✅ Business registered
2. ✅ Policy created **on-chain** (max 10 tUSD8/tx, 50 tUSD8 budget, 24h expiry)
3. ✅ Supplier authorized **on-chain**
4. ✅ Policy funded with 50 tUSD8 (**real ERC-20 transfer**)
5. ✅ Payment request created (5 tUSD8, INV-2026-001)
6. ✅ **Autonomous agent** evaluated and executed the payment
7. ✅ Transaction confirmed on-chain (block 1288)
8. ✅ Unauthorized supplier payment → **rejected** (`UNAUTHORIZED_RECIPIENT`)
9. ✅ Over-limit payment → **rejected** (`EXCEEDS_TRANSACTION_LIMIT`)
10. ✅ Policy revoked → **all further payments blocked**

Run the security suite yourself:

```bash
bash tests/e2e/security-tests.sh
# → Results: 9 passed, 0 failed
```

## Architecture

- **StreetJS** backend (apps/api) — REST API, payment orchestration, PostgreSQL
- **StreetUI** frontend (apps/web) — merchant dashboard, wallet connection
- **Agent runtime** (apps/agent) — autonomous payment executor (deterministic evaluator)
- **AgentPaymentVault.sol** (packages/contracts) — 36 tested smart contract, the enforcement authority
- **Aevum integration** (packages/blockchain) — typed EVM client
- **Payment SDK** (packages/payment-sdk) — reusable TypeScript SDK

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full system diagram and trust model.

## The Trust Model

The smart contract is the final authority for all payment permissions. The application database is a tracking layer only. A compromised API cannot authorize a payment that the contract would reject.

The contract enforces, on every payment: agent identity, per-transaction limit, total budget, authorized supplier, policy expiry, and replay protection (unique payment references).

## Testing

```bash
pnpm --filter @streetpay/contracts test    # 36 Solidity tests (Foundry)
pnpm --filter @streetpay/shared test       # 9 schema tests
pnpm --filter @streetpay/blockchain test   # 13 unit tests
pnpm --filter @streetpay/agent test        # 10 evaluator tests
bash tests/e2e/security-tests.sh           # 9 E2E security checks
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — system diagram, trust model, data flow
- [Security](docs/SECURITY.md) — what the contract enforces, attack surface, limitations
- [API Reference](docs/API.md) — all REST endpoints
- [Contracts](docs/CONTRACTS.md) — contract functions, events, deployment
- [Demo Script](docs/DEMO.md) — the 5-minute demonstration
- [Deployment](docs/DEPLOYMENT.md) — local and testnet deployment

## Status

Built for the Aevum Builder Challenge. Submission deadline: December 11, 2026 08:00 UTC.

**No external security audit has been conducted.** This is a hackathon submission with tested-but-unaudited contracts.
