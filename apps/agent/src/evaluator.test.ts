import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluatePaymentRequest } from './evaluator.js';
import { RejectionReason } from '@streetpay/shared';
import type { OnChainPolicy } from '@streetpay/shared';

const NOW = 1_800_000_000; // fixed timestamp for tests

function basePolicy(overrides: Partial<OnChainPolicy> = {}): OnChainPolicy {
  return {
    policyId: 1,
    owner: '0xowner',
    agent: '0xagent',
    token: '0xtoken',
    maxPayment: 10_000_000n, // 10 tUSD8
    totalBudget: 50_000_000n, // 50 tUSD8
    totalSpent: 0n,
    fundedBalance: 50_000_000n,
    expiry: NOW + 86_400,     // expires tomorrow
    active: true,
    ...overrides,
  };
}

test('valid payment is approved', () => {
  const result = evaluatePaymentRequest({
    amount: '5.000000',
    policy: basePolicy(),
    isSupplierAuthorized: true,
    isReferenceUsed: false,
    nowTimestamp: NOW,
  });
  assert.equal(result.approved, true);
  assert.equal(result.reason, undefined);
});

test('revoked policy is rejected', () => {
  const result = evaluatePaymentRequest({
    amount: '5.000000',
    policy: basePolicy({ active: false }),
    isSupplierAuthorized: true,
    isReferenceUsed: false,
    nowTimestamp: NOW,
  });
  assert.equal(result.approved, false);
  assert.equal(result.reason, RejectionReason.POLICY_REVOKED);
});

test('expired policy is rejected', () => {
  const result = evaluatePaymentRequest({
    amount: '5.000000',
    policy: basePolicy({ expiry: NOW - 1 }),
    isSupplierAuthorized: true,
    isReferenceUsed: false,
    nowTimestamp: NOW,
  });
  assert.equal(result.approved, false);
  assert.equal(result.reason, RejectionReason.POLICY_EXPIRED);
});

test('unauthorized supplier is rejected', () => {
  const result = evaluatePaymentRequest({
    amount: '5.000000',
    policy: basePolicy(),
    isSupplierAuthorized: false,
    isReferenceUsed: false,
    nowTimestamp: NOW,
  });
  assert.equal(result.approved, false);
  assert.equal(result.reason, RejectionReason.UNAUTHORIZED_RECIPIENT);
});

test('amount exceeding per-tx limit is rejected', () => {
  const result = evaluatePaymentRequest({
    amount: '15.000000', // > 10 max
    policy: basePolicy(),
    isSupplierAuthorized: true,
    isReferenceUsed: false,
    nowTimestamp: NOW,
  });
  assert.equal(result.approved, false);
  assert.equal(result.reason, RejectionReason.EXCEEDS_TRANSACTION_LIMIT);
});

test('amount exceeding budget is rejected', () => {
  const result = evaluatePaymentRequest({
    amount: '5.000000',
    policy: basePolicy({ totalSpent: 48_000_000n }), // 48 spent, 50 budget, 5 would exceed
    isSupplierAuthorized: true,
    isReferenceUsed: false,
    nowTimestamp: NOW,
  });
  assert.equal(result.approved, false);
  assert.equal(result.reason, RejectionReason.EXCEEDS_TOTAL_BUDGET);
});

test('insufficient funded balance is rejected', () => {
  const result = evaluatePaymentRequest({
    amount: '5.000000',
    policy: basePolicy({ fundedBalance: 3_000_000n }), // only 3 tUSD8 funded
    isSupplierAuthorized: true,
    isReferenceUsed: false,
    nowTimestamp: NOW,
  });
  assert.equal(result.approved, false);
  assert.equal(result.reason, RejectionReason.INSUFFICIENT_FUNDS);
});

test('duplicate reference is rejected', () => {
  const result = evaluatePaymentRequest({
    amount: '5.000000',
    policy: basePolicy(),
    isSupplierAuthorized: true,
    isReferenceUsed: true,
    nowTimestamp: NOW,
  });
  assert.equal(result.approved, false);
  assert.equal(result.reason, RejectionReason.DUPLICATE_REFERENCE);
});

test('zero amount is rejected', () => {
  const result = evaluatePaymentRequest({
    amount: '0',
    policy: basePolicy(),
    isSupplierAuthorized: true,
    isReferenceUsed: false,
    nowTimestamp: NOW,
  });
  assert.equal(result.approved, false);
  assert.equal(result.reason, RejectionReason.ZERO_AMOUNT);
});

test('exactly at budget limit is approved', () => {
  const result = evaluatePaymentRequest({
    amount: '10.000000',
    policy: basePolicy({ totalSpent: 40_000_000n, fundedBalance: 10_000_000n }),
    isSupplierAuthorized: true,
    isReferenceUsed: false,
    nowTimestamp: NOW,
  });
  assert.equal(result.approved, true);
});

console.log('Agent evaluator tests done.');
