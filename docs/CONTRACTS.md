# StreetPay Agent — Smart Contracts

## Deployment

| Network | Contract | Address | Status |
|---|---|---|---|
| Aevum Testnet (44005) | AgentPaymentVault | (deploy pending — awaiting testnet tQDAY funds) | — |
| Local Anvil (44005 mirror) | AgentPaymentVault | 0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512 | ✓ Deployed |
| Local Anvil (44005 mirror) | MockTUSD8 | 0x5FbDB2315678afecb367f032d93F642f64180aa3 | ✓ Deployed |

**Live tUSD8 on Aevum Testnet:** `0x456569838f1d43009A91ebA4263147Afd7233483` (6 decimals)
Verified: `cast call 0x456569838f1d43009A91ebA4263147Afd7233483 "symbol()(string)" --rpc-url https://rpc-test.qday.info` → `"tUSD8"`

## AgentPaymentVault

**Source:** `packages/contracts/src/AgentPaymentVault.sol`
**Compiler:** Solidity 0.8.24, Shanghai EVM, optimizer enabled (200 runs)
**Dependencies:** OpenZeppelin SafeERC20, ReentrancyGuard

### Functions

```solidity
// Policy lifecycle — owner only
createPolicy(agent, token, maxPayment, totalBudget, expiryTimestamp) → policyId
addSupplier(policyId, supplier)
removeSupplier(policyId, supplier)
fundPolicy(policyId, amount)       // requires prior ERC-20 approve()
revokePolicy(policyId)
withdrawFunds(policyId, amount)    // only after revoke or expiry

// Payment execution — agent only
executePayment(policyId, recipient, amount, paymentReference)

// Read
getPolicy(policyId) → Policy
isSupplierAuthorized(policyId, supplier) → bool
isReferenceUsed(policyId, ref) → bool
getOwnerPolicies(owner) → uint256[]
```

### Events

```solidity
PolicyCreated(uint256 indexed policyId, address indexed owner, address indexed agent, ...)
PolicyFunded(uint256 indexed policyId, address indexed funder, uint256 amount, ...)
SupplierAuthorized(uint256 indexed policyId, address indexed supplier, ...)
SupplierRemoved(uint256 indexed policyId, address indexed supplier, ...)
PaymentExecuted(uint256 indexed policyId, address indexed agent, address indexed recipient, uint256 amount, bytes32 paymentReference)
PolicyRevoked(uint256 indexed policyId, address indexed revokedBy, uint256 remainingBalance)
FundsWithdrawn(uint256 indexed policyId, address indexed owner, uint256 amount)
```

### Security Properties (all verified by test suite)

- Only the registered agent can call `executePayment()` for its policy
- Only the owner can add/remove suppliers, fund, revoke, or withdraw
- Policy expiry is enforced at the block timestamp level
- Each `paymentReference` can be used exactly once per policy (keccak256 of invoice ID)
- CEI pattern + ReentrancyGuard prevent reentrancy
- `SafeERC20` handles non-standard ERC-20 transfers

## Test Results

```
forge test -vv
Ran 1 test suite: 36 tests passed, 0 failed
  - Fuzz tests: testFuzz_executePayment_amountLimit (256 runs), testFuzz_createPolicy_validParams (256 runs)
  - All 14+ security scenarios verified
```

## Deploying to Aevum Testnet

```bash
# Prerequisites: DEPLOYER_PRIVATE_KEY must have tQDAY for gas
# Get tQDAY from: https://faucet.qday.info

export DEPLOYER_PRIVATE_KEY=0x...
export AEVUM_RPC_URL=https://rpc-test.qday.info

cd packages/contracts
forge script script/Deploy.s.sol \
  --rpc-url $AEVUM_RPC_URL \
  --broadcast \
  --legacy

# Record the deployed address in:
# - packages/contracts/deployments/aevum-testnet.json
# - apps/api/.env VAULT_CONTRACT_ADDRESS
# - .env.example (address only, no keys)
```
