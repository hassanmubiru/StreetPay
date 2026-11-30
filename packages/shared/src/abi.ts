// AgentPaymentVault ABI
// Generated from packages/contracts/src/AgentPaymentVault.sol
// Populate after contract deployment (Task 3) — this is the canonical ABI
// consumed by @streetpay/blockchain and @streetpay/payment-sdk.

export const AGENT_PAYMENT_VAULT_ABI = [
  // Read operations
  'function getPolicy(uint256 policyId) view returns (tuple(address owner, address agent, address token, uint256 maxPayment, uint256 totalBudget, uint256 totalSpent, uint256 fundedBalance, uint256 expiry, bool active))',
  'function isSupplierAuthorized(uint256 policyId, address supplier) view returns (bool)',
  'function isReferenceUsed(uint256 policyId, bytes32 reference) view returns (bool)',
  'function getOwnerPolicies(address owner) view returns (uint256[])',
  'function nextPolicyId() view returns (uint256)',

  // Write operations
  'function createPolicy(address agent, address token, uint256 maxPayment, uint256 totalBudget, uint256 expiryTimestamp) returns (uint256)',
  'function addSupplier(uint256 policyId, address supplier)',
  'function removeSupplier(uint256 policyId, address supplier)',
  'function fundPolicy(uint256 policyId, uint256 amount)',
  'function executePayment(uint256 policyId, address recipient, uint256 amount, bytes32 paymentReference)',
  'function revokePolicy(uint256 policyId)',
  'function withdrawFunds(uint256 policyId, uint256 amount)',

  // Events
  'event PolicyCreated(uint256 indexed policyId, address indexed owner, address indexed agent, uint256 maxPayment, uint256 totalBudget, uint256 expiry)',
  'event PolicyFunded(uint256 indexed policyId, address indexed funder, uint256 amount, uint256 newBalance)',
  'event SupplierAuthorized(uint256 indexed policyId, address indexed supplier, address indexed authorizedBy)',
  'event SupplierRemoved(uint256 indexed policyId, address indexed supplier, address indexed removedBy)',
  'event PaymentExecuted(uint256 indexed policyId, address indexed agent, address indexed recipient, uint256 amount, bytes32 paymentReference)',
  'event PolicyRevoked(uint256 indexed policyId, address indexed revokedBy, uint256 remainingBalance)',
  'event FundsWithdrawn(uint256 indexed policyId, address indexed owner, uint256 amount)',
] as const;
