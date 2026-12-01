# StreetPay Agent — Smart Contracts

## Deployment

| Network | Contract | Address | Status |
|---|---|---|---|
| **Aevum Testnet (44005)** | AgentPaymentVault | **0x5517788A106Eb1a6d573E56e8c5081bF16854cbd** | ✓ **LIVE** |
| Aevum Testnet (44005) | Deploy tx | 0xe9a722571f568eafdaada49a17260ede6a84d4204d7caaba43917f86580dcedb | ✓ Confirmed (block 4603713) |
| Local Anvil (44005 mirror) | AgentPaymentVault | 0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512 | ✓ Deployed |
| Local Anvil (44005 mirror) | MockTUSD8 | 0x5FbDB2315678afecb367f032d93F642f64180aa3 | ✓ Deployed |

**Live contract:** https://explorer-test.qday.info/address/0x5517788A106Eb1a6d573E56e8c5081bF16854cbd

**Live tUSD8 on Aevum Testnet:** `0x456569838f1d43009A91ebA4263147Afd7233483` (6 decimals)
Verified: `cast call 0x456569838f1d43009A91ebA4263147Afd7233483 "symbol()(string)" --rpc-url https://rpc-test.qday.info` → `"tUSD8"`

### Live on-chain policy (created via the API, real testnet txs)

| Field | Value |
|---|---|
| On-chain policy ID | 0 |
| Owner | 0xD4afc939b1c156B1502aB49DD1759036cb9a4256 |
| Agent | 0xd9E70f1Bd30a483eF4214422c5502B9deEa967e5 |
| Token | tUSD8 (real testnet token) |
| Max payment | 10 tUSD8 |
| Total budget | 50 tUSD8 |
| Authorized supplier | 0x05C125EB0ba6e62F53169682ff717f89e4050F4C ✓ (tx 0x8556ae75...) |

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
