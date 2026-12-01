/**
 * Pure, deterministic policy evaluator.
 * No network calls, no side effects — takes policy + request facts,
 * returns an approval or a specific rejection reason.
 *
 * The smart contract makes the same checks on-chain.
 * The agent never bypasses the contract — it pre-screens requests
 * to avoid wasted gas on obvious rejections.
 */
import { RejectionReason, PolicyStatus } from '@streetpay/shared';
import type { EvaluationResult, OnChainPolicy } from '@streetpay/shared';

export interface EvaluationInput {
  /** Amount to pay, as a human-readable decimal string ("5.000000"). */
  amount: string;
  /** Policy state read from the smart contract. */
  policy: OnChainPolicy;
  /** Whether the recipient wallet is authorized in the contract. */
  isSupplierAuthorized: boolean;
  /** Whether this payment reference has already been processed. */
  isReferenceUsed: boolean;
  /** Current Unix timestamp in seconds (injected for testability). */
  nowTimestamp: number;
}

export function evaluatePaymentRequest(input: EvaluationInput): EvaluationResult {
  const { policy, isSupplierAuthorized, isReferenceUsed, nowTimestamp } = input;

  // 1. Policy must be active
  if (!policy.active) {
    return { approved: false, reason: RejectionReason.POLICY_REVOKED };
  }

  // 2. Policy must not be expired
  if (nowTimestamp >= policy.expiry) {
    return { approved: false, reason: RejectionReason.POLICY_EXPIRED };
  }

  // 3. Amount must be positive
  const amountRaw = parseAmountToRaw(input.amount);
  if (amountRaw <= 0n) {
    return { approved: false, reason: RejectionReason.ZERO_AMOUNT };
  }

  // 4. Recipient must be authorized
  if (!isSupplierAuthorized) {
    return { approved: false, reason: RejectionReason.UNAUTHORIZED_RECIPIENT };
  }

  // 5. Amount must not exceed per-transaction limit
  if (amountRaw > policy.maxPayment) {
    return {
      approved: false,
      reason: RejectionReason.EXCEEDS_TRANSACTION_LIMIT,
      details: `Amount ${input.amount} exceeds per-tx limit ${formatRaw(policy.maxPayment)}`,
    };
  }

  // 6. Total spending must not exceed budget
  const newTotalSpent = policy.totalSpent + amountRaw;
  if (newTotalSpent > policy.totalBudget) {
    return {
      approved: false,
      reason: RejectionReason.EXCEEDS_TOTAL_BUDGET,
      details: `Would spend ${formatRaw(newTotalSpent)} total, budget is ${formatRaw(policy.totalBudget)}`,
    };
  }

  // 7. Funded balance must be sufficient
  if (policy.fundedBalance < amountRaw) {
    return {
      approved: false,
      reason: RejectionReason.INSUFFICIENT_FUNDS,
      details: `Funded balance ${formatRaw(policy.fundedBalance)}, need ${input.amount}`,
    };
  }

  // 8. Reference must not have been used
  if (isReferenceUsed) {
    return { approved: false, reason: RejectionReason.DUPLICATE_REFERENCE };
  }

  return { approved: true };
}

/** Parse human-readable tUSD8 string to raw bigint (6 decimal places). */
function parseAmountToRaw(human: string): bigint {
  const parts = human.split('.');
  const whole = BigInt(parts[0] ?? '0');
  const fracStr = (parts[1] ?? '').slice(0, 6).padEnd(6, '0');
  return whole * 1_000_000n + BigInt(fracStr);
}

/** Format raw bigint to human-readable tUSD8 string. */
function formatRaw(raw: bigint): string {
  const whole = raw / 1_000_000n;
  const frac = raw % 1_000_000n;
  return `${whole}.${frac.toString().padStart(6, '0')} tUSD8`;
}
