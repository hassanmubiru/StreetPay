import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ethers } from 'ethers';
import { Tusd8Token } from './token.js';

// Use a mock provider — no network needed for these tests
const mockProvider = new ethers.JsonRpcProvider('http://localhost:0');

test('formatAmount converts 1M raw units to "1.000000"', () => {
  const token = new Tusd8Token(mockProvider);
  assert.equal(token.formatAmount(1_000_000n), '1.000000');
});

test('formatAmount converts 5M raw units to "5.000000"', () => {
  const token = new Tusd8Token(mockProvider);
  assert.equal(token.formatAmount(5_000_000n), '5.000000');
});

test('formatAmount handles fractional amounts', () => {
  const token = new Tusd8Token(mockProvider);
  assert.equal(token.formatAmount(1_234_567n), '1.234567');
});

test('formatAmount handles zero', () => {
  const token = new Tusd8Token(mockProvider);
  assert.equal(token.formatAmount(0n), '0.000000');
});

test('parseAmount converts "5" to 5M raw units', () => {
  const token = new Tusd8Token(mockProvider);
  assert.equal(token.parseAmount('5'), 5_000_000n);
});

test('parseAmount converts "5.5" to 5.5M raw units', () => {
  const token = new Tusd8Token(mockProvider);
  assert.equal(token.parseAmount('5.5'), 5_500_000n);
});

test('parseAmount rejects invalid formats', () => {
  const token = new Tusd8Token(mockProvider);
  assert.throws(() => token.parseAmount('abc'));
  assert.throws(() => token.parseAmount('-1'));
  assert.throws(() => token.parseAmount('1.1234567')); // 7 decimals
});

test('parseAmount then formatAmount round-trips', () => {
  const token = new Tusd8Token(mockProvider);
  const human = '12.345678';
  const raw = token.parseAmount(human);
  assert.equal(token.formatAmount(raw), human);
});

console.log('Token tests passed.');
