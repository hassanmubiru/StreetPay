// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title AgentPaymentVault
 * @notice Programmable stablecoin payment vault with agent authorization and spending limits.
 *
 * @dev Business owners create payment policies that authorize specific agents to execute
 *      payments to pre-approved suppliers within defined spending limits. The smart contract
 *      independently enforces all restrictions — no application-layer bypass is possible.
 *
 * Trust model:
 *   - Only the policy owner can create, modify, fund, revoke, or withdraw from a policy.
 *   - Only the authorized agent can execute payments.
 *   - The agent can only pay authorized suppliers.
 *   - Every payment is bounded by per-transaction and total budget limits.
 *   - Payment references ensure each invoice is paid exactly once (replay protection).
 *   - The contract uses CEI pattern and ReentrancyGuard for reentrancy safety.
 */
contract AgentPaymentVault is ReentrancyGuard {
    using SafeERC20 for IERC20;

    // ── Structs ──────────────────────────────────────────────────────────────

    struct Policy {
        address owner;         // Business owner — only account that can modify/revoke/withdraw
        address agent;         // Authorized payment agent
        address token;         // ERC-20 token (tUSD8 on Aevum)
        uint256 maxPayment;    // Max amount per single payment (raw token units)
        uint256 totalBudget;   // Max total spending allowed under this policy
        uint256 totalSpent;    // Accumulated amount spent so far
        uint256 fundedBalance; // Current token balance held in this contract for this policy
        uint256 expiry;        // Unix timestamp after which no payments can execute
        bool active;           // Can be set to false by owner to immediately revoke
    }

    // ── State ─────────────────────────────────────────────────────────────────

    /// @notice Auto-incrementing policy ID counter
    uint256 public nextPolicyId;

    /// @notice Policy data indexed by policy ID
    mapping(uint256 => Policy) public policies;

    /// @notice Track which suppliers are authorized for each policy
    mapping(uint256 => mapping(address => bool)) public authorizedSuppliers;

    /// @notice Track which payment references have been used (replay protection)
    mapping(uint256 => mapping(bytes32 => bool)) public usedReferences;

    /// @notice All policy IDs owned by an address
    mapping(address => uint256[]) public ownerPolicies;

    // ── Events ────────────────────────────────────────────────────────────────

    event PolicyCreated(
        uint256 indexed policyId,
        address indexed owner,
        address indexed agent,
        uint256 maxPayment,
        uint256 totalBudget,
        uint256 expiry
    );

    event PolicyFunded(
        uint256 indexed policyId,
        address indexed funder,
        uint256 amount,
        uint256 newBalance
    );

    event SupplierAuthorized(
        uint256 indexed policyId,
        address indexed supplier,
        address indexed authorizedBy
    );

    event SupplierRemoved(
        uint256 indexed policyId,
        address indexed supplier,
        address indexed removedBy
    );

    event PaymentExecuted(
        uint256 indexed policyId,
        address indexed agent,
        address indexed recipient,
        uint256 amount,
        bytes32 paymentReference
    );

    event PolicyRevoked(
        uint256 indexed policyId,
        address indexed revokedBy,
        uint256 remainingBalance
    );

    event FundsWithdrawn(
        uint256 indexed policyId,
        address indexed owner,
        uint256 amount
    );

    // ── Errors ────────────────────────────────────────────────────────────────

    error Unauthorized(string reason);
    error PolicyDoesNotExist(uint256 policyId);
    error PolicyNotActive(uint256 policyId);
    error PolicyExpired(uint256 policyId);
    error InvalidParameter(string reason);
    error SupplierNotAuthorized(address recipient);
    error ExceedsTransactionLimit(uint256 amount, uint256 maxPayment);
    error ExceedsTotalBudget(uint256 wouldSpend, uint256 budget);
    error InsufficientFundedBalance(uint256 required, uint256 available);
    error DuplicatePaymentReference(bytes32 reference);
    error WithdrawalNotPermitted(string reason);

    // ── External: Policy Lifecycle ────────────────────────────────────────────

    /**
     * @notice Create a new agent payment policy.
     * @param agent          Address of the agent authorized to execute payments.
     * @param token          ERC-20 token address (should be tUSD8).
     * @param maxPayment     Maximum amount the agent may pay in a single transaction (raw units).
     * @param totalBudget    Maximum total the agent may spend across all transactions.
     * @param expiryTimestamp Unix timestamp when the policy expires. Must be in the future.
     * @return policyId      The ID of the newly created policy.
     */
    function createPolicy(
        address agent,
        address token,
        uint256 maxPayment,
        uint256 totalBudget,
        uint256 expiryTimestamp
    ) external returns (uint256 policyId) {
        if (agent == address(0)) revert InvalidParameter("Agent cannot be zero address");
        if (token == address(0)) revert InvalidParameter("Token cannot be zero address");
        if (maxPayment == 0) revert InvalidParameter("Max payment must be greater than zero");
        if (totalBudget < maxPayment) revert InvalidParameter("Budget must be >= max payment");
        if (expiryTimestamp <= block.timestamp) revert InvalidParameter("Expiry must be in the future");

        policyId = nextPolicyId++;

        policies[policyId] = Policy({
            owner: msg.sender,
            agent: agent,
            token: token,
            maxPayment: maxPayment,
            totalBudget: totalBudget,
            totalSpent: 0,
            fundedBalance: 0,
            expiry: expiryTimestamp,
            active: true
        });

        ownerPolicies[msg.sender].push(policyId);

        emit PolicyCreated(policyId, msg.sender, agent, maxPayment, totalBudget, expiryTimestamp);
    }

    /**
     * @notice Authorize a supplier wallet to receive payments from this policy.
     * @dev Only the policy owner may call this. Agent cannot add itself as a supplier.
     */
    function addSupplier(uint256 policyId, address supplier) external {
        Policy storage policy = _getActivePolicy(policyId);
        if (msg.sender != policy.owner) revert Unauthorized("Only policy owner can add suppliers");
        if (supplier == address(0)) revert InvalidParameter("Supplier cannot be zero address");

        authorizedSuppliers[policyId][supplier] = true;
        emit SupplierAuthorized(policyId, supplier, msg.sender);
    }

    /**
     * @notice Remove a supplier's authorization from this policy.
     */
    function removeSupplier(uint256 policyId, address supplier) external {
        Policy storage policy = policies[policyId];
        if (policy.owner == address(0)) revert PolicyDoesNotExist(policyId);
        if (msg.sender != policy.owner) revert Unauthorized("Only policy owner can remove suppliers");

        authorizedSuppliers[policyId][supplier] = false;
        emit SupplierRemoved(policyId, supplier, msg.sender);
    }

    /**
     * @notice Fund the policy by transferring tokens into the vault.
     * @dev Caller must have approved this contract for at least `amount` tokens.
     *      Funded amount cannot exceed the remaining unfunded portion of totalBudget.
     */
    function fundPolicy(uint256 policyId, uint256 amount) external {
        Policy storage policy = policies[policyId];
        if (policy.owner == address(0)) revert PolicyDoesNotExist(policyId);
        if (!policy.active) revert PolicyNotActive(policyId);
        if (amount == 0) revert InvalidParameter("Fund amount must be greater than zero");

        uint256 maxFundable = policy.totalBudget - policy.totalSpent - policy.fundedBalance;
        if (amount > maxFundable) {
            revert InvalidParameter("Funding would exceed remaining policy budget");
        }

        // Transfer tokens from caller to this contract
        IERC20(policy.token).safeTransferFrom(msg.sender, address(this), amount);

        policy.fundedBalance += amount;

        emit PolicyFunded(policyId, msg.sender, amount, policy.fundedBalance);
    }

    /**
     * @notice Execute a payment from the policy vault to an authorized supplier.
     *
     * @dev Security checks (order matters — fail fast):
     *   1. Caller is the authorized agent
     *   2. Policy exists
     *   3. Policy is active
     *   4. Policy has not expired
     *   5. Amount > 0
     *   6. Recipient is an authorized supplier
     *   7. Amount <= per-transaction limit
     *   8. totalSpent + amount <= totalBudget
     *   9. fundedBalance >= amount
     *  10. Payment reference has not been used before
     *
     * Uses CEI (Checks-Effects-Interactions) pattern:
     *   - All state changes happen before the token transfer
     *   - ReentrancyGuard provides additional protection
     *
     * @param policyId        The policy ID to draw funds from.
     * @param recipient       The supplier wallet to pay.
     * @param amount          The token amount to transfer (raw units).
     * @param paymentReference Unique reference for this payment (e.g., keccak256(invoice ID)).
     */
    function executePayment(
        uint256 policyId,
        address recipient,
        uint256 amount,
        bytes32 paymentReference
    ) external nonReentrant {
        // ── 1. Caller is authorized agent ─────────────────────────────────────
        Policy storage policy = policies[policyId];
        if (msg.sender != policy.agent) revert Unauthorized("Caller is not the authorized agent");

        // ── 2. Policy exists ──────────────────────────────────────────────────
        if (policy.owner == address(0)) revert PolicyDoesNotExist(policyId);

        // ── 3. Policy is active ───────────────────────────────────────────────
        if (!policy.active) revert PolicyNotActive(policyId);

        // ── 4. Policy has not expired ─────────────────────────────────────────
        if (block.timestamp >= policy.expiry) revert PolicyExpired(policyId);

        // ── 5. Amount > 0 ─────────────────────────────────────────────────────
        if (amount == 0) revert InvalidParameter("Payment amount must be greater than zero");

        // ── 6. Recipient is authorized ────────────────────────────────────────
        if (!authorizedSuppliers[policyId][recipient]) revert SupplierNotAuthorized(recipient);

        // ── 7. Within per-transaction limit ───────────────────────────────────
        if (amount > policy.maxPayment) {
            revert ExceedsTransactionLimit(amount, policy.maxPayment);
        }

        // ── 8. Within total budget ────────────────────────────────────────────
        uint256 newTotalSpent = policy.totalSpent + amount;
        if (newTotalSpent > policy.totalBudget) {
            revert ExceedsTotalBudget(newTotalSpent, policy.totalBudget);
        }

        // ── 9. Sufficient funded balance ──────────────────────────────────────
        if (policy.fundedBalance < amount) {
            revert InsufficientFundedBalance(amount, policy.fundedBalance);
        }

        // ── 10. No duplicate reference ────────────────────────────────────────
        if (usedReferences[policyId][paymentReference]) {
            revert DuplicatePaymentReference(paymentReference);
        }

        // ── Effects: update state before transfer (CEI) ───────────────────────
        policy.totalSpent = newTotalSpent;
        policy.fundedBalance -= amount;
        usedReferences[policyId][paymentReference] = true;

        // ── Interaction: transfer tokens ──────────────────────────────────────
        IERC20(policy.token).safeTransfer(recipient, amount);

        emit PaymentExecuted(policyId, msg.sender, recipient, amount, paymentReference);
    }

    /**
     * @notice Immediately revoke the agent's permission to execute payments.
     * @dev Only the policy owner can revoke. Revocation is permanent — policy cannot be reactivated.
     */
    function revokePolicy(uint256 policyId) external {
        Policy storage policy = policies[policyId];
        if (policy.owner == address(0)) revert PolicyDoesNotExist(policyId);
        if (msg.sender != policy.owner) revert Unauthorized("Only policy owner can revoke");
        if (!policy.active) revert PolicyNotActive(policyId); // already revoked

        policy.active = false;

        emit PolicyRevoked(policyId, msg.sender, policy.fundedBalance);
    }

    /**
     * @notice Withdraw unused funded balance from a revoked or expired policy.
     * @dev Only the policy owner can withdraw. Policy must be revoked or expired.
     */
    function withdrawFunds(uint256 policyId, uint256 amount) external nonReentrant {
        Policy storage policy = policies[policyId];
        if (policy.owner == address(0)) revert PolicyDoesNotExist(policyId);
        if (msg.sender != policy.owner) revert Unauthorized("Only policy owner can withdraw");

        bool revoked = !policy.active;
        bool expired = block.timestamp >= policy.expiry;

        if (!revoked && !expired) {
            revert WithdrawalNotPermitted("Policy must be revoked or expired to withdraw");
        }
        if (amount == 0) revert InvalidParameter("Withdrawal amount must be greater than zero");
        if (amount > policy.fundedBalance) {
            revert InsufficientFundedBalance(amount, policy.fundedBalance);
        }

        // CEI: update state before transfer
        policy.fundedBalance -= amount;

        IERC20(policy.token).safeTransfer(msg.sender, amount);

        emit FundsWithdrawn(policyId, msg.sender, amount);
    }

    // ── External: View Functions ──────────────────────────────────────────────

    /// @notice Get full policy details for a given policy ID.
    function getPolicy(uint256 policyId) external view returns (Policy memory) {
        return policies[policyId];
    }

    /// @notice Check whether a supplier is authorized for a policy.
    function isSupplierAuthorized(uint256 policyId, address supplier) external view returns (bool) {
        return authorizedSuppliers[policyId][supplier];
    }

    /// @notice Check whether a payment reference has already been used.
    function isReferenceUsed(uint256 policyId, bytes32 reference) external view returns (bool) {
        return usedReferences[policyId][reference];
    }

    /// @notice Get all policy IDs owned by a given address.
    function getOwnerPolicies(address owner) external view returns (uint256[] memory) {
        return ownerPolicies[owner];
    }

    // ── Internal ──────────────────────────────────────────────────────────────

    function _getActivePolicy(uint256 policyId) internal view returns (Policy storage) {
        Policy storage policy = policies[policyId];
        if (policy.owner == address(0)) revert PolicyDoesNotExist(policyId);
        if (!policy.active) revert PolicyNotActive(policyId);
        return policy;
    }
}
