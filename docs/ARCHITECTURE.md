# StreetPay Agent — Architecture

## Overview

StreetPay Agent enables businesses to authorize autonomous agents to execute controlled stablecoin payments on the QDay Aevum Testnet. The smart contract is the final authority for all payment permissions.

## System Diagram

```
┌────────────────────────────────────────────────────────────────┐
│                    Business Owner                               │
│               (browser + MetaMask wallet)                       │
└──────────────────────┬─────────────────────────────────────────┘
                       │  HTTPS (EIP-1193 wallet)
                       ▼
┌────────────────────────────────────────────────────────────────┐
│                   StreetUI Frontend                             │
│              apps/web  (port 5173)                             │
│  Dashboard • Wallet • Policies • Suppliers • Payments          │
└──────────────────────┬─────────────────────────────────────────┘
                       │  REST API
                       ▼
┌────────────────────────────────────────────────────────────────┐
│                  StreetJS Backend                               │
│               apps/api  (port 3000)                            │
│  Business • Policy • Supplier • Payment • Transaction modules  │
└──────────┬────────────────────────────────┬────────────────────┘
           │  PgPool                        │  BlockchainService
           ▼                                ▼
┌──────────────────────┐     ┌──────────────────────────────────┐
│     PostgreSQL        │     │         Aevum Testnet            │
│   (port 5434)         │     │   Chain ID: 44005                │
│  Metadata + tracking  │     │   RPC: rpc-test.qday.info        │
└──────────────────────┘     └──────────────┬───────────────────┘
                                             │
                              ┌──────────────▼───────────────────┐
                              │      AgentPaymentVault.sol        │
                              │    (deployed on Aevum Testnet)    │
                              │                                   │
                              │  createPolicy() — owner only      │
                              │  addSupplier()  — owner only      │
                              │  fundPolicy()   — owner only      │
                              │  executePayment() — agent only    │
                              │  revokePolicy() — owner only      │
                              │                                   │
                              │  Enforces independently:          │
                              │  • Agent identity                 │
                              │  • Per-tx spending limit          │
                              │  • Total budget                   │
                              │  • Authorized suppliers           │
                              │  • Policy expiry                  │
                              │  • Payment replay protection      │
                              └───────────────┬──────────────────┘
                                              │  ERC-20 transfer
                                              ▼
                              ┌──────────────────────────────────┐
                              │         tUSD8 Token              │
                              │  0x456569838f1d43009A91e...      │
                              │  6 decimals                      │
                              └──────────────────────────────────┘

┌────────────────────────────────────────────────────────────────┐
│                 Agent Runtime                                   │
│               apps/agent                                       │
│  Polls API → Evaluates policy → Triggers execution             │
│  Deterministic evaluator (no AI dependency for core flow)      │
└────────────────────────────────────────────────────────────────┘
```

## Component Responsibilities

| Component | Responsibility |
|---|---|
| **StreetUI Frontend** | Business owner UI: wallet connection, policy management, supplier management, payment requests, transaction history |
| **StreetJS Backend** | REST API, authentication, payment orchestration, DB tracking, blockchain monitoring |
| **Agent Runtime** | Polls for PENDING payment requests, evaluates against policy rules, triggers execution via API |
| **AgentPaymentVault.sol** | On-chain policy enforcement: spending limits, supplier restrictions, expiry, replay protection |
| **tUSD8 Token** | ERC-20 stablecoin on Aevum Testnet. The only token used. |
| **PostgreSQL** | Metadata, audit log, idempotency keys, tracking |
| **@streetpay/blockchain** | Typed EVM client: provider, vault client, token client, tx monitor |
| **@streetpay/shared** | Types, Zod schemas, constants, ABI |
| **@streetpay/payment-sdk** | Reusable TypeScript SDK for external integrations |

## Trust Model

```
Trust hierarchy (most authoritative → least):
  Contract > API > Agent > Frontend

1. The smart contract independently verifies all payment conditions.
   A compromised API or agent cannot bypass contract restrictions.

2. The API does application-layer pre-screening to avoid wasting gas.
   It mirrors the contract's checks but is NOT the enforcement layer.

3. The agent never holds the owner's private key.
   The owner key is only in the API process (server-side).

4. The frontend reads balances and displays state.
   It NEVER determines whether a payment succeeded based on its own records.
   It calls GET /api/transactions/:hash/verify which always reads from chain.
```

## Data Flow: Authorized Payment

```
1. Owner creates policy (API → contract.createPolicy())
2. Owner adds supplier (API → contract.addSupplier())
3. Owner funds policy (API → token.approve() → contract.fundPolicy())
4. Payment request created (API → DB)
5. Agent polls pending requests (Agent → API)
6. Agent triggers execution (Agent → API → contract.executePayment())
7. Contract verifies 10 conditions and transfers tUSD8
8. Tx hash returned (API → Agent → DB)
9. Monitor confirms block (API background job)
10. Frontend verifies (UI → GET /api/transactions/:hash/verify → chain)
```

## Monorepo Structure

```
streetpay-agent/
  apps/
    web/           StreetUI frontend (Vite + StreetUI v0.1)
    api/           StreetJS backend (port 3000)
    agent/         Autonomous payment agent runtime
  packages/
    contracts/     Solidity (Foundry): AgentPaymentVault.sol
    blockchain/    TypeScript EVM client: provider, vault, token, monitor
    shared/        Types, Zod schemas, constants, ABI
    payment-sdk/   Reusable TypeScript SDK
  docker/
    docker-compose.yml
  docs/
    ARCHITECTURE.md   (this file)
    SECURITY.md
    API.md
    CONTRACTS.md
    DEMO.md
    DEPLOYMENT.md
```

## Technology Choices

| Layer | Technology | Reason |
|---|---|---|
| Backend | StreetJS v1.2.15 | Required framework for hackathon |
| Frontend | StreetUI v0.1 | Required framework; signal-based reactivity |
| Smart contracts | Solidity 0.8.24 | EVM standard |
| Blockchain toolchain | Foundry | Official Aevum recommendation |
| EVM client | ethers.js v6 | Standard, well-tested EVM library |
| Database | PostgreSQL 16 | Relational, reliable, StreetJS native support |
| Token | tUSD8 (6 decimals) | Official Aevum stablecoin |
| Network | Aevum Testnet (44005) | Required competition chain |
