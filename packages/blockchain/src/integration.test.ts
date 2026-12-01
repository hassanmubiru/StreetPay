/**
 * Integration test — runs against the LIVE Aevum Testnet.
 * Verifies: RPC connection, chain ID, tUSD8 contract reads.
 * Run: node --test dist/integration.test.js
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAevumProvider, verifyAevumConnection } from './provider.js';
import { Tusd8Token } from './token.js';
import { TUSD8_ADDRESS } from '@streetpay/shared';

test('Aevum connection — chain ID 44005', async () => {
  const provider = createAevumProvider();
  const result = await verifyAevumConnection(provider);
  console.log('Connection result:', result);
  assert.equal(result.connected, true, 'Must connect to chain 44005');
  assert.equal(result.chainId, 44005);
  assert.ok(result.blockNumber > 0, 'Block number must be positive');
});

test('tUSD8 contract — symbol is "tUSD8"', async () => {
  const provider = createAevumProvider();
  const token = new Tusd8Token(provider);
  const metadata = await token.metadata();
  console.log('Token metadata:', metadata);
  assert.equal(metadata.symbol, 'tUSD8');
  assert.equal(metadata.decimals, 6);
  assert.equal(metadata.name, 'tUSD8');
});

test('tUSD8 balanceOf — reads without error', async () => {
  const provider = createAevumProvider();
  const token = new Tusd8Token(provider);
  // Read the balance of the tUSD8 contract itself (always works)
  const balance = await token.balanceOf(TUSD8_ADDRESS);
  console.log('tUSD8 self-balance:', token.formatAmount(balance));
  assert.ok(typeof balance === 'bigint');
});
