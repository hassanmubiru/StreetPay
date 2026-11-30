import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CreatePolicySchema,
  CreateBusinessSchema,
  CreateSupplierSchema,
  CreatePaymentRequestSchema,
} from './schemas.js';

test('CreateBusinessSchema - valid input', () => {
  const result = CreateBusinessSchema.safeParse({
    walletAddress: '0x1234567890abcdef1234567890abcdef12345678',
    name: 'Acme Corp',
  });
  assert.equal(result.success, true);
});

test('CreateBusinessSchema - invalid address', () => {
  const result = CreateBusinessSchema.safeParse({
    walletAddress: 'not-an-address',
    name: 'Acme Corp',
  });
  assert.equal(result.success, false);
});

test('CreatePolicySchema - valid input', () => {
  const result = CreatePolicySchema.safeParse({
    businessId: '00000000-0000-0000-0000-000000000001',
    agentAddress: '0xabcdef1234567890abcdef1234567890abcdef12',
    maxPaymentAmount: '10.000000',
    totalBudget: '50.000000',
    expiryHours: 24,
    name: 'Supplier Payments Q1',
  });
  assert.equal(result.success, true);
});

test('CreatePolicySchema - budget less than max payment fails', () => {
  const result = CreatePolicySchema.safeParse({
    businessId: '00000000-0000-0000-0000-000000000001',
    agentAddress: '0xabcdef1234567890abcdef1234567890abcdef12',
    maxPaymentAmount: '50.000000',
    totalBudget: '10.000000', // less than maxPayment
    expiryHours: 24,
  });
  assert.equal(result.success, false);
});

test('CreatePolicySchema - negative expiry hours fails', () => {
  const result = CreatePolicySchema.safeParse({
    businessId: '00000000-0000-0000-0000-000000000001',
    agentAddress: '0xabcdef1234567890abcdef1234567890abcdef12',
    maxPaymentAmount: '10',
    totalBudget: '50',
    expiryHours: -1,
  });
  assert.equal(result.success, false);
});

test('CreatePolicySchema - zero amount fails', () => {
  const result = CreatePolicySchema.safeParse({
    businessId: '00000000-0000-0000-0000-000000000001',
    agentAddress: '0xabcdef1234567890abcdef1234567890abcdef12',
    maxPaymentAmount: '0',
    totalBudget: '0',
    expiryHours: 24,
  });
  assert.equal(result.success, false);
});

test('CreateSupplierSchema - valid input', () => {
  const result = CreateSupplierSchema.safeParse({
    businessId: '00000000-0000-0000-0000-000000000001',
    name: 'Supplier A',
    walletAddress: '0xabcdef1234567890abcdef1234567890abcdef12',
  });
  assert.equal(result.success, true);
});

test('CreatePaymentRequestSchema - valid input', () => {
  const result = CreatePaymentRequestSchema.safeParse({
    businessId: '00000000-0000-0000-0000-000000000001',
    policyId: '00000000-0000-0000-0000-000000000002',
    supplierId: '00000000-0000-0000-0000-000000000003',
    amount: '5.000000',
    reference: 'INV-2026-001',
    description: 'Monthly services',
  });
  assert.equal(result.success, true);
});

test('CreatePaymentRequestSchema - invalid reference chars fails', () => {
  const result = CreatePaymentRequestSchema.safeParse({
    businessId: '00000000-0000-0000-0000-000000000001',
    policyId: '00000000-0000-0000-0000-000000000002',
    supplierId: '00000000-0000-0000-0000-000000000003',
    amount: '5',
    reference: 'INV 2026 001', // spaces not allowed
  });
  assert.equal(result.success, false);
});

console.log('All schema tests passed.');
