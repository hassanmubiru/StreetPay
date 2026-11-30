// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console2} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {AgentPaymentVault} from "../src/AgentPaymentVault.sol";

/// @title Mock tUSD8 token for testing (6 decimals like the real one)
contract MockTUSD8 is ERC20 {
    constructor() ERC20("Mock tUSD8", "tUSD8") {
        _mint(msg.sender, 1_000_000 * 10 ** 6); // 1M tokens
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// @title Malicious reentrancy-attempting token
contract MaliciousToken is ERC20 {
    AgentPaymentVault public vault;
    uint256 public policyId;
    bool public attackAttempted;

    constructor() ERC20("Malicious", "MAL") {}

    function setTarget(AgentPaymentVault _vault, uint256 _policyId) external {
        vault = _vault;
        policyId = _policyId;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    // Attempt re-entry during transfer
    function _update(address from, address to, uint256 value) internal override {
        super._update(from, to, value);
        if (address(vault) != address(0) && !attackAttempted && from == address(vault)) {
            attackAttempted = true;
            // Attempt to call executePayment again during the transfer
            try vault.executePayment(policyId, to, 1, bytes32("reentry-attack")) {
                // if this succeeds the vault is vulnerable
            } catch {
                // expected to revert
            }
        }
    }
}

contract AgentPaymentVaultTest is Test {
    AgentPaymentVault public vault;
    MockTUSD8 public token;

    // Test actors
    address public owner = makeAddr("owner");          // Business owner
    address public agent = makeAddr("agent");          // Authorized payment agent
    address public supplier = makeAddr("supplier");    // Authorized supplier
    address public attacker = makeAddr("attacker");     // Unauthorized party
    address public unauthorizedSupplier = makeAddr("unauthorizedSupplier");

    uint256 public constant MAX_PAYMENT = 10 * 10 ** 6;    // 10 tUSD8
    uint256 public constant TOTAL_BUDGET = 50 * 10 ** 6;  // 50 tUSD8
    uint256 public constant FUND_AMOUNT = 50 * 10 ** 6;   // 50 tUSD8
    uint256 public constant PAYMENT_AMOUNT = 5 * 10 ** 6; // 5 tUSD8
    uint256 public policyId;

    bytes32 public constant REF_1 = keccak256(abi.encodePacked("INV-2026-001"));
    bytes32 public constant REF_2 = keccak256(abi.encodePacked("INV-2026-002"));
    bytes32 public constant REF_3 = keccak256(abi.encodePacked("INV-2026-003"));
    bytes32 public constant REF_4 = keccak256(abi.encodePacked("INV-2026-004"));

    function setUp() public {
        vm.prank(owner);
        token = new MockTUSD8();

        vault = new AgentPaymentVault();

        // Owner creates a policy authorizing the agent
        vm.prank(owner);
        policyId = vault.createPolicy(
            agent,
            address(token),
            MAX_PAYMENT,
            TOTAL_BUDGET,
            block.timestamp + 24 hours
        );

        // Owner authorizes the supplier
        vm.prank(owner);
        vault.addSupplier(policyId, supplier);

        // Owner funds the policy
        vm.startPrank(owner);
        token.approve(address(vault), FUND_AMOUNT);
        vault.fundPolicy(policyId, FUND_AMOUNT);
        vm.stopPrank();
    }

    // ════════════════════════════════════════════════════════════════════════
    // Policy Creation
    // ════════════════════════════════════════════════════════════════════════

    function test_CreatePolicy_success() public {
        uint256 newPolicyId = vault.createPolicy(
            agent,
            address(token),
            1 ether,
            10 ether,
            block.timestamp + 48 hours
        );

        AgentPaymentVault.Policy memory p = vault.getPolicy(newPolicyId);
        assertEq(p.owner, address(this));
        assertEq(p.agent, agent);
        assertEq(p.token, address(token));
        assertEq(p.maxPayment, 1 ether);
        assertEq(p.totalBudget, 10 ether);
        assertEq(p.totalSpent, 0);
        assertEq(p.fundedBalance, 0);
        assertTrue(p.active);
    }

    function test_CreatePolicy_zeroAgent_reverts() public {
        vm.expectRevert(abi.encodeWithSelector(AgentPaymentVault.InvalidParameter.selector, "Agent cannot be zero address"));
        vault.createPolicy(address(0), address(token), 1e6, 10e6, block.timestamp + 1 hours);
    }

    function test_CreatePolicy_zeroToken_reverts() public {
        vm.expectRevert(abi.encodeWithSelector(AgentPaymentVault.InvalidParameter.selector, "Token cannot be zero address"));
        vault.createPolicy(agent, address(0), 1e6, 10e6, block.timestamp + 1 hours);
    }

    function test_CreatePolicy_budgetLessThanMax_reverts() public {
        vm.expectRevert(abi.encodeWithSelector(AgentPaymentVault.InvalidParameter.selector, "Budget must be >= max payment"));
        vault.createPolicy(agent, address(token), 10 ether, 5 ether, block.timestamp + 1 hours);
    }

    function test_CreatePolicy_pastExpiry_reverts() public {
        vm.expectRevert(abi.encodeWithSelector(AgentPaymentVault.InvalidParameter.selector, "Expiry must be in the future"));
        vault.createPolicy(agent, address(token), 1 ether, 10 ether, block.timestamp - 1);
    }

    // ════════════════════════════════════════════════════════════════════════
    // Supplier Authorization
    // ════════════════════════════════════════════════════════════════════════

    function test_AddSupplier_success() public {
        address newSupplier = makeAddr("newSupplier");
        assertTrue(!vault.isSupplierAuthorized(policyId, newSupplier));

        vm.prank(owner);
        vault.addSupplier(policyId, newSupplier);

        assertTrue(vault.isSupplierAuthorized(policyId, newSupplier));
    }

    function test_AddSupplier_notOwner_reverts() public {
        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(AgentPaymentVault.Unauthorized.selector, "Only policy owner can add suppliers"));
        vault.addSupplier(policyId, attacker);
    }

    function test_RemoveSupplier_success() public {
        assertTrue(vault.isSupplierAuthorized(policyId, supplier));

        vm.prank(owner);
        vault.removeSupplier(policyId, supplier);

        assertTrue(!vault.isSupplierAuthorized(policyId, supplier));
    }

    function test_RemoveSupplier_notOwner_reverts() public {
        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(AgentPaymentVault.Unauthorized.selector, "Only policy owner can remove suppliers"));
        vault.removeSupplier(policyId, supplier);
    }

    // ════════════════════════════════════════════════════════════════════════
    // Funding
    // ════════════════════════════════════════════════════════════════════════

    function test_FundPolicy_success() public {
        // policy already funded 50 in setUp; test incremental funding on a fresh policy
        uint256 freshId = vault.createPolicy(agent, address(token), 5e6, 20e6, block.timestamp + 1 days);

        uint256 amount = 10 * 10 ** 6;
        vm.startPrank(owner);
        token.approve(address(vault), amount);
        vault.fundPolicy(freshId, amount);
        vm.stopPrank();

        AgentPaymentVault.Policy memory p = vault.getPolicy(freshId);
        assertEq(p.fundedBalance, amount);
    }

    function test_FundPolicy_exceedsBudget_reverts() public {
        // Create fresh policy with budget 10
        uint256 freshId = vault.createPolicy(agent, address(token), 5e6, 10e6, block.timestamp + 1 days);

        uint256 amount = 11 * 10 ** 6; // more than budget
        vm.startPrank(owner);
        token.approve(address(vault), amount);
        vm.expectRevert(abi.encodeWithSelector(AgentPaymentVault.InvalidParameter.selector, "Funding would exceed remaining policy budget"));
        vault.fundPolicy(freshId, amount);
        vm.stopPrank();
    }

    function test_FundPolicy_zeroAmount_reverts() public {
        vm.startPrank(owner);
        vm.expectRevert(abi.encodeWithSelector(AgentPaymentVault.InvalidParameter.selector, "Fund amount must be greater than zero"));
        vault.fundPolicy(policyId, 0);
        vm.stopPrank();
    }

    // ════════════════════════════════════════════════════════════════════════
    // Payment Execution — Success Cases
    // ════════════════════════════════════════════════════════════════════════

    function test_ExecutePayment_success() public {
        uint256 supplierBalBefore = token.balanceOf(supplier);

        vm.prank(agent);
        vault.executePayment(policyId, supplier, PAYMENT_AMOUNT, REF_1);

        assertEq(token.balanceOf(supplier), supplierBalBefore + PAYMENT_AMOUNT);

        AgentPaymentVault.Policy memory p = vault.getPolicy(policyId);
        assertEq(p.totalSpent, PAYMENT_AMOUNT);
        assertEq(p.fundedBalance, FUND_AMOUNT - PAYMENT_AMOUNT);
        assertTrue(vault.isReferenceUsed(policyId, REF_1));
    }

    function test_ExecutePayment_successfulSequentialPayments() public {
        uint256 supplierBalBefore = token.balanceOf(supplier);

        // Execute 3 payments of 5 tUSD8 each = 15 total
        vm.startPrank(agent);
        vault.executePayment(policyId, supplier, PAYMENT_AMOUNT, REF_1);
        vault.executePayment(policyId, supplier, PAYMENT_AMOUNT, REF_2);
        vault.executePayment(policyId, supplier, PAYMENT_AMOUNT, REF_3);
        vm.stopPrank();

        assertEq(token.balanceOf(supplier), supplierBalBefore + 3 * PAYMENT_AMOUNT);

        AgentPaymentVault.Policy memory p = vault.getPolicy(policyId);
        assertEq(p.totalSpent, 3 * PAYMENT_AMOUNT);
        assertEq(p.fundedBalance, FUND_AMOUNT - 3 * PAYMENT_AMOUNT);

        // 4th payment of 5 would exceed remaining budget (50 - 15 = 35, but let's push it over)
        // Actually 5 fits within 35. Let's test with larger amounts to hit the ceiling.
        // Budget remaining after 3 x 5: 35 tUSD8. Send 4 x 10 (maxPayment) = 40 > 35
        vm.prank(agent);
        vault.executePayment(policyId, supplier, 10 * 10 ** 6, keccak256("INV-2026-004"));
        vm.prank(agent);
        vault.executePayment(policyId, supplier, 10 * 10 ** 6, keccak256("INV-2026-005"));
        vm.prank(agent);
        vault.executePayment(policyId, supplier, 10 * 10 ** 6, keccak256("INV-2026-006"));

        // Spent so far: 15 + 30 = 45. Budget remaining: 5. Next 10-payment exceeds budget.
        vm.prank(agent);
        vm.expectRevert(
            abi.encodeWithSelector(
                AgentPaymentVault.ExceedsTotalBudget.selector,
                55 * 10 ** 6,
                TOTAL_BUDGET
            )
        );
        vault.executePayment(policyId, supplier, 10 * 10 ** 6, keccak256("INV-2026-007"));
    }

    // ════════════════════════════════════════════════════════════════════════
    // Payment Execution — Failure Cases
    // ════════════════════════════════════════════════════════════════════════

    function test_ExecutePayment_unauthorizedAgent_reverts() public {
        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(AgentPaymentVault.Unauthorized.selector, "Caller is not the authorized agent"));
        vault.executePayment(policyId, supplier, PAYMENT_AMOUNT, REF_1);
    }

    function test_ExecutePayment_nonexistentPolicy_reverts() public {
        vm.prank(agent);
        uint256 fakePolicyId = 999;
        // agent check passes for policy 0? No — policies[999].agent is address(0) != agent
        vm.expectRevert(abi.encodeWithSelector(AgentPaymentVault.Unauthorized.selector, "Caller is not the authorized agent"));
        vault.executePayment(fakePolicyId, supplier, PAYMENT_AMOUNT, REF_1);
    }

    function test_ExecutePayment_expiredPolicy_reverts() public {
        vm.warp(block.timestamp + 25 hours); // past the 24h expiry

        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(AgentPaymentVault.PolicyExpired.selector, policyId));
        vault.executePayment(policyId, supplier, PAYMENT_AMOUNT, REF_1);
    }

    function test_ExecutePayment_revokedPolicy_reverts() public {
        vm.prank(owner);
        vault.revokePolicy(policyId);

        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(AgentPaymentVault.PolicyNotActive.selector, policyId));
        vault.executePayment(policyId, supplier, PAYMENT_AMOUNT, REF_1);
    }

    function test_ExecutePayment_unauthorizedSupplier_reverts() public {
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(AgentPaymentVault.SupplierNotAuthorized.selector, unauthorizedSupplier));
        vault.executePayment(policyId, unauthorizedSupplier, PAYMENT_AMOUNT, REF_1);
    }

    function test_ExecutePayment_exceedsTransactionLimit_reverts() public {
        uint256 excessiveAmount = MAX_PAYMENT + 1;
        vm.prank(agent);
        vm.expectRevert(
            abi.encodeWithSelector(
                AgentPaymentVault.ExceedsTransactionLimit.selector,
                excessiveAmount,
                MAX_PAYMENT
            )
        );
        vault.executePayment(policyId, supplier, excessiveAmount, REF_1);
    }

    function test_ExecutePayment_exceedsTotalBudget_reverts() public {
        // Create policy with tight budget
        vm.startPrank(owner);
        uint256 tightId = vault.createPolicy(agent, address(token), 10e6, 12e6, block.timestamp + 1 days);
        vault.addSupplier(tightId, supplier);
        token.approve(address(vault), 12e6);
        vault.fundPolicy(tightId, 12e6);
        vm.stopPrank();

        // Spend 10 (hits per-transaction limit). Remaining budget: 2.
        vm.prank(agent);
        vault.executePayment(tightId, supplier, 10e6, REF_1);

        // Attempt another 5: 15 > 12 budget
        vm.prank(agent);
        vm.expectRevert(
            abi.encodeWithSelector(
                AgentPaymentVault.ExceedsTotalBudget.selector,
                15e6,
                12e6
            )
        );
        vault.executePayment(tightId, supplier, 5e6, REF_2);
    }

    function test_ExecutePayment_insufficientFunds_reverts() public {
        // Create policy with budget 50 but only fund 3
        vm.startPrank(owner);
        uint256 underfundedId = vault.createPolicy(agent, address(token), 10e6, 50e6, block.timestamp + 1 days);
        vault.addSupplier(underfundedId, supplier);
        token.approve(address(vault), 3e6);
        vault.fundPolicy(underfundedId, 3e6);
        vm.stopPrank();

        // Attempt 5 payment but only 3 funded
        vm.prank(agent);
        vm.expectRevert(
            abi.encodeWithSelector(
                AgentPaymentVault.InsufficientFundedBalance.selector,
                5e6,
                3e6
            )
        );
        vault.executePayment(underfundedId, supplier, 5e6, REF_1);
    }

    function test_ExecutePayment_zeroAmount_reverts() public {
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(AgentPaymentVault.InvalidParameter.selector, "Payment amount must be greater than zero"));
        vault.executePayment(policyId, supplier, 0, REF_1);
    }

    function test_ExecutePayment_duplicateReference_reverts() public {
        vm.prank(agent);
        vault.executePayment(policyId, supplier, PAYMENT_AMOUNT, REF_1);

        // Same reference again — even for different amount/recipient
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(AgentPaymentVault.DuplicatePaymentReference.selector, REF_1));
        vault.executePayment(policyId, supplier, PAYMENT_AMOUNT, REF_1);
    }

    // ════════════════════════════════════════════════════════════════════════
    // Revocation
    // ════════════════════════════════════════════════════════════════════════

    function test_RevokePolicy_success() public {
        vm.prank(owner);
        vault.revokePolicy(policyId);

        AgentPaymentVault.Policy memory p = vault.getPolicy(policyId);
        assertFalse(p.active);
    }

    function test_RevokePolicy_notOwner_reverts() public {
        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(AgentPaymentVault.Unauthorized.selector, "Only policy owner can revoke"));
        vault.revokePolicy(policyId);
    }

    function test_RevokePolicy_alreadyRevoked_reverts() public {
        vm.startPrank(owner);
        vault.revokePolicy(policyId);
        vm.expectRevert(abi.encodeWithSelector(AgentPaymentVault.PolicyNotActive.selector, policyId));
        vault.revokePolicy(policyId);
        vm.stopPrank();
    }

    // ════════════════════════════════════════════════════════════════════════
    // Withdrawal
    // ════════════════════════════════════════════════════════════════════════

    function test_WithdrawFunds_afterRevoke_success() public {
        // First spend some
        vm.prank(agent);
        vault.executePayment(policyId, supplier, PAYMENT_AMOUNT, REF_1);

        uint256 ownerBalBefore = token.balanceOf(owner);

        vm.prank(owner);
        vault.revokePolicy(policyId);

        uint256 remaining = FUND_AMOUNT - PAYMENT_AMOUNT;
        vm.prank(owner);
        vault.withdrawFunds(policyId, remaining);

        assertEq(token.balanceOf(owner), ownerBalBefore + remaining);

        AgentPaymentVault.Policy memory p = vault.getPolicy(policyId);
        assertEq(p.fundedBalance, 0);
    }

    function test_WithdrawFunds_afterExpiry_success() public {
        vm.warp(block.timestamp + 25 hours); // past expiry

        uint256 ownerBalBefore = token.balanceOf(owner);
        vm.prank(owner);
        vault.withdrawFunds(policyId, FUND_AMOUNT);

        assertEq(token.balanceOf(owner), ownerBalBefore + FUND_AMOUNT);
    }

    function test_WithdrawFunds_activePolicy_reverts() public {
        vm.prank(owner);
        vm.expectRevert(
            abi.encodeWithSelector(
                AgentPaymentVault.WithdrawalNotPermitted.selector,
                "Policy must be revoked or expired to withdraw"
            )
        );
        vault.withdrawFunds(policyId, FUND_AMOUNT);
    }

    function test_WithdrawFunds_notOwner_reverts() public {
        vm.prank(owner);
        vault.revokePolicy(policyId);

        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(AgentPaymentVault.Unauthorized.selector, "Only policy owner can withdraw"));
        vault.withdrawFunds(policyId, FUND_AMOUNT);
    }

    // ════════════════════════════════════════════════════════════════════════
    // Fuzz Tests
    // ════════════════════════════════════════════════════════════════════════

    function testFuzz_executePayment_amountLimit(uint96 amount) public {
        vm.assume(amount > MAX_PAYMENT); // only fuzz amounts above the limit
        vm.prank(agent);
        vm.expectRevert(
            abi.encodeWithSelector(
                AgentPaymentVault.ExceedsTransactionLimit.selector,
                amount,
                MAX_PAYMENT
            )
        );
        vault.executePayment(policyId, supplier, amount, REF_1);
    }

    function testFuzz_createPolicy_validParams(
        uint120 maxPayment,
        uint120 budget,
        uint32 expiryOffset
    ) public {
        vm.assume(maxPayment > 0);
        vm.assume(budget >= maxPayment);
        vm.assume(expiryOffset > 0);

        uint256 id = vault.createPolicy(
            agent,
            address(token),
            maxPayment,
            budget,
            block.timestamp + expiryOffset
        );

        AgentPaymentVault.Policy memory p = vault.getPolicy(id);
        assertEq(p.maxPayment, maxPayment);
        assertEq(p.totalBudget, budget);
        assertTrue(p.active);
    }

    // ════════════════════════════════════════════════════════════════════════
    // Invariant Test
    // ════════════════════════════════════════════════════════════════════════

    /// @dev Track spent amounts to verify budget invariant
    mapping(uint256 => uint256) internal trackedSpent;

    function invariant_setup() internal {
        // This is handled via the handler-style approach below
    }

    function test_invariant_totalSpentNeverExceedsBudget() public {
        // Execute a series of payments under the limit
        vm.startPrank(agent);
        for (uint256 i = 0; i < 5; i++) {
            bytes32 ref = keccak256(abi.encodePacked("inv", i));
            try vault.executePayment(policyId, supplier, PAYMENT_AMOUNT, ref) {
                trackedSpent[policyId] += PAYMENT_AMOUNT;
            } catch {
                break; // budget exhausted
            }
        }
        vm.stopPrank();

        AgentPaymentVault.Policy memory p = vault.getPolicy(policyId);
        assertLe(p.totalSpent, p.totalBudget, "totalSpent must never exceed totalBudget");
        assertEq(p.totalSpent, trackedSpent[policyId]);
    }

    // ════════════════════════════════════════════════════════════════════════
    // Events
    // ════════════════════════════════════════════════════════════════════════

    function test_PaymentExecuted_eventEmitted() public {
        vm.expectEmit(true, true, true, true, address(vault));
        emit AgentPaymentVault.PaymentExecuted(policyId, agent, supplier, PAYMENT_AMOUNT, REF_1);

        vm.prank(agent);
        vault.executePayment(policyId, supplier, PAYMENT_AMOUNT, REF_1);
    }

    function test_PolicyRevoked_eventEmitted() public {
        vm.expectEmit(true, true, true, true, address(vault));
        emit AgentPaymentVault.PolicyRevoked(policyId, owner, FUND_AMOUNT);

        vm.prank(owner);
        vault.revokePolicy(policyId);
    }
}
