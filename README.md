# StreetPay Agent

**Programmable Stablecoin Payments for Humans and AI Agents**

A programmable stablecoin payment infrastructure that enables businesses to authorize autonomous agents to execute controlled blockchain payments — without surrendering control over their funds.

**Businesses should be able to delegate payment execution without giving AI agents unrestricted access to business money.**

## The Core Demonstration

A business owner authorizes an agent → the agent receives a supplier payment request → the agent executes the payment within the owner's limits → the smart contract enforces those restrictions → Aevum confirms the transaction → StreetUI displays independently verifiable proof.

## Live Testnet Details

| Parameter | Value |
|---|---|
| Network | Aevum Testnet (QDay) |
| Chain ID | 44005 |
| RPC | https://rpc-test.qday.info |
| Explorer | https://explorer-test.qday.info |
| Stablecoin | tUSD8 (6 decimals) |
| tUSD8 Address | 0x456569838f1d43009A91ebA4263147Afd7233483 |
| AgentPaymentVault | (populated after deployment) |

## Quick Start

```bash
cp .env.example .env     # fill in required values
docker compose -f docker/docker-compose.yml up --build
```

Open http://localhost:5173

## Architecture

- **StreetJS** backend (apps/api) — REST API, payment orchestration
- **StreetUI** frontend (apps/web) — merchant dashboard
- **Agent runtime** (apps/agent) — autonomous payment executor
- **Solidity** contract (packages/contracts) — AgentPaymentVault
- **Aevum integration** (packages/blockchain) — typed EVM client
- **Shared types** (packages/shared) — types, Zod schemas, constants
- **Payment SDK** (packages/payment-sdk) — reusable TypeScript SDK

## Trust Model

The smart contract is the final authority for all payment permissions. The application database is a tracking layer only. A compromised API cannot authorize a payment that the contract would reject.

## Status

Under active development for the Aevum Builder Challenge. Deadline: December 11, 2026 08:00 UTC.
