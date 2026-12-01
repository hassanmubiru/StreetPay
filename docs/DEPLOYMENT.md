# StreetPay Agent — Deployment

## Environment Variables

Copy `.env.example` to `.env` at the repository root and fill in values:

| Variable | Required | Description |
|---|---|---|
| `PORT` | no | API port (default 3000) |
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `JWT_SECRET` | prod | ≥32 chars. Generate: `openssl rand -hex 24` |
| `SESSION_KEY` | prod | 64 hex chars. Generate: `openssl rand -hex 32` |
| `CORS_ORIGINS` | prod | Comma-separated allowed origins |
| `AEVUM_RPC_URL` | no | Aevum RPC (default: https://rpc-test.qday.info) |
| `VAULT_CONTRACT_ADDRESS` | yes | Deployed AgentPaymentVault address |
| `TUSD8_ADDRESS` | no | Override token address (local mock only) |
| `OWNER_PRIVATE_KEY` | yes | Business owner wallet key (testnet only!) |
| `AGENT_PRIVATE_KEY` | yes | Agent wallet key (testnet only!) |
| `API_URL` | agent | URL of the API |
| `BUSINESS_ID` | agent | The business the agent serves |
| `AGENT_POLL_INTERVAL_MS` | no | Agent poll interval (default 5000) |

## Local Development (Anvil)

### 1. Start PostgreSQL

```bash
docker run -d --name streetpay_pg \
  -e POSTGRES_USER=streetpay -e POSTGRES_PASSWORD=streetpay \
  -e POSTGRES_DB=streetpay -p 127.0.0.1:5434:5432 postgres:16-alpine

docker exec -i streetpay_pg psql -U streetpay -d streetpay \
  < apps/api/migrations/001_initial_schema.sql
```

### 2. Start Anvil (chain 44005 mirror)

```bash
anvil --chain-id 44005 --host 127.0.0.1 --port 8545 --block-time 1
```

### 3. Deploy contracts locally

```bash
cd packages/contracts
forge script script/LocalDeploy.s.sol --rpc-url http://127.0.0.1:8545 --broadcast
# Note the printed MOCK_TUSD8_ADDRESS and VAULT_ADDRESS
```

### 4. Mint mock tUSD8 to the owner (anvil account 0)

```bash
cast send $MOCK_TUSD8_ADDRESS "mint(address,uint256)" \
  0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266 10000000000 \
  --private-key 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 \
  --rpc-url http://127.0.0.1:8545
```

### 5. Configure apps/api/.env

```
DATABASE_URL=postgresql://streetpay:streetpay@127.0.0.1:5434/streetpay
AEVUM_RPC_URL=http://127.0.0.1:8545
TUSD8_ADDRESS=<MOCK_TUSD8_ADDRESS>
VAULT_CONTRACT_ADDRESS=<VAULT_ADDRESS>
OWNER_PRIVATE_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
AGENT_PRIVATE_KEY=0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d
```

### 6. Run the stack

```bash
pnpm --filter @streetpay/api dev      # API on :3000
pnpm --filter @streetpay/agent dev    # Agent runtime
pnpm --filter @streetpay/web dev      # Frontend on :5173
```

## Aevum Testnet Deployment

### 1. Get testnet funds

- Visit https://faucet.qday.info
- Claim tQDAY (gas) for the deployer and agent wallets
- Claim tUSD8 if available (or use the on-chain faucet contract)

### 2. Deploy the vault

```bash
export DEPLOYER_PRIVATE_KEY=0x...   # wallet with tQDAY
export AEVUM_RPC_URL=https://rpc-test.qday.info

cd packages/contracts
forge script script/Deploy.s.sol \
  --rpc-url $AEVUM_RPC_URL \
  --broadcast \
  --legacy
```

### 3. Record the address

Save the deployed address to:
- `packages/contracts/deployments/aevum-testnet.json`
- `apps/api/.env` → `VAULT_CONTRACT_ADDRESS`

### 4. Verify on the explorer

`https://explorer-test.qday.info/address/<deployed-address>`

## Docker Deployment

```bash
# Fill .env first (root-level)
docker compose -f docker/docker-compose.yml up --build
```

Services:
- `postgres` — database (migrations auto-applied via init script)
- `api` — StreetJS backend (port 3000)
- `agent` — payment agent runtime
- `web` — frontend (port 5173 via nginx)

## Security Checklist for Production

- [ ] `JWT_SECRET` and `SESSION_KEY` set (never reuse dev keys)
- [ ] `CORS_ORIGINS` restricted to your frontend domain
- [ ] `NODE_ENV=production` (enforces secrets)
- [ ] Database credentials rotated
- [ ] Private keys loaded from a secret manager, not .env
- [ ] HTTPS termination in front of the API
- [ ] Contract verified on the explorer
