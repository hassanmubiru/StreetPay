import assert from 'node:assert/strict';
import { test } from 'node:test';
import { explorerTxUrl, explorerAddressUrl, truncateHash, truncateAddress } from './explorer.js';

test('explorerTxUrl returns correct format', () => {
  const url = explorerTxUrl('0xabc123def456');
  assert.equal(url, 'https://explorer-test.qday.info/tx/0xabc123def456');
});

test('explorerAddressUrl returns correct format', () => {
  const url = explorerAddressUrl('0xabcdef1234567890abcdef1234567890abcdef12');
  assert.equal(url, 'https://explorer-test.qday.info/address/0xabcdef1234567890abcdef1234567890abcdef12');
});

test('truncateHash shortens correctly', () => {
  const hash = '0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef12';
  const result = truncateHash(hash);
  assert.equal(result, '0x12345678...abcdef12');
});

test('truncateAddress shortens correctly', () => {
  const addr = '0xabcdef1234567890abcdef1234567890abcdef12';
  const result = truncateAddress(addr);
  assert.equal(result, '0xabcd...ef12');
});

test('truncateHash handles short hashes unchanged', () => {
  const hash = '0xshort';
  assert.equal(truncateHash(hash), '0xshort');
});

console.log('Explorer tests passed.');
