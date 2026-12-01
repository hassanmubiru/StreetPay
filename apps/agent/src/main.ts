/**
 * StreetPay Autonomous Payment Agent
 *
 * Polls the API for pending payment requests.
 * Evaluates each request deterministically against the policy rules.
 * Submits approved payments to the API (which calls the smart contract).
 *
 * The agent NEVER:
 *   - Increases spending limits
 *   - Modifies supplier authorization
 *   - Bypasses the smart contract
 *   - Transfers to arbitrary wallets
 *   - Reuses executed payment references
 *
 * The smart contract is the final enforcement authority.
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Load .env file (no dependency — same minimal loader as API)
function loadEnvFile(path: string): void {
  if (!existsSync(path)) return;
  const content = readFileSync(path, 'utf-8');
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    if (key && !(key in process.env)) process.env[key] = value;
  }
}
loadEnvFile(resolve(process.cwd(), '.env'));

import { ApiClient } from './api-client.js';
import { AgentLogger } from './logger.js';
import { evaluatePaymentRequest } from './evaluator.js';
import type { PaymentRequest } from '@streetpay/shared';
import { AgentDecision } from '@streetpay/shared';

// ── Configuration ─────────────────────────────────────────────────────────────
const API_URL = process.env['API_URL'] ?? 'http://localhost:3000';
const BUSINESS_ID = process.env['BUSINESS_ID'];
const POLL_INTERVAL_MS = parseInt(process.env['AGENT_POLL_INTERVAL_MS'] ?? '5000', 10);

if (!BUSINESS_ID) {
  console.error('[agent] BUSINESS_ID not set — cannot poll. Set it in .env');
  process.exit(1);
}

const api = new ApiClient(API_URL);
const logger = new AgentLogger();

// ── Main polling loop ─────────────────────────────────────────────────────────
let running = true;

async function processRequest(request: PaymentRequest): Promise<void> {
  logger.requestReceived(request.id, request.reference, request.amount);

  // For the agent runtime, we call the execute endpoint which performs all
  // on-chain validation checks before submitting the transaction.
  // The API-layer evaluator mirrors the contract logic and rejects before
  // spending gas on obvious failures.
  try {
    const result = await api.executePayment(request.id);

    if (result.agentDecision === AgentDecision.APPROVED) {
      logger.requestApproved(request.id, request.reference);
      logger.paymentSubmitted(request.id, result.txHash, result.explorerUrl);
    } else {
      logger.requestRejected(request.id, request.reference, result.rejectionReason!);
    }
  } catch (err) {
    logger.policyEvalError(request.id, String(err));
  }
}

async function runCycle(): Promise<void> {
  try {
    const pending = await api.fetchPendingRequests(BUSINESS_ID!);
    if (pending.length > 0) {
      logger.cycleStart(pending.length);
    }
    // Process sequentially to avoid duplicate-execution races
    for (const request of pending) {
      await processRequest(request);
    }
  } catch (err) {
    console.error('[agent] Cycle error:', err);
  }
}

async function main(): Promise<void> {
  console.log(`[agent] StreetPay Payment Agent started`);
  console.log(`[agent] API: ${API_URL}`);
  console.log(`[agent] Business: ${BUSINESS_ID}`);
  console.log(`[agent] Poll interval: ${POLL_INTERVAL_MS}ms`);

  while (running) {
    await runCycle();
    await sleep(POLL_INTERVAL_MS);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

process.once('SIGTERM', () => { running = false; });
process.once('SIGINT', () => { running = false; console.log('[agent] Shutting down...'); process.exit(0); });

main().catch((err) => {
  console.error('[agent] Fatal error:', err);
  process.exit(1);
});
