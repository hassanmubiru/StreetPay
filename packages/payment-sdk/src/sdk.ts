import {
  createAevumProvider,
  Tusd8Token,
  PaymentVaultClient,
  TransactionMonitor,
  explorerTxUrl,
  truncateHash,
} from '@streetpay/blockchain';
import { AEVUM_RPC_URL } from '@streetpay/shared';
import type {
  StreetPayConfig, BalanceResult, PolicyCreateParams,
  PaymentRequestParams, ExecutionResult, TxVerification,
} from './types.js';

/**
 * StreetPay Agent TypeScript SDK.
 *
 * Provides typed methods for all payment operations.
 * Only exposes functionality that has been implemented and tested.
 */
export class StreetPaySDK {
  private readonly provider: ReturnType<typeof createAevumProvider>;
  private readonly tusd8: Tusd8Token;
  private readonly vault: PaymentVaultClient;
  private readonly monitor: TransactionMonitor;
  private readonly apiUrl: string;

  constructor(config: StreetPayConfig) {
    const rpcUrl = config.rpcUrl ?? AEVUM_RPC_URL;
    this.provider = createAevumProvider(rpcUrl);
    this.tusd8 = new Tusd8Token(this.provider);
    this.vault = new PaymentVaultClient(config.contractAddress, this.provider);
    this.monitor = new TransactionMonitor();
    this.apiUrl = (config.apiUrl ?? 'http://localhost:3000').replace(/\/$/, '');
  }

  // ── Blockchain read operations ─────────────────────────────────────────────

  /** Read the tUSD8 balance for any address. */
  async readTusd8Balance(address: string): Promise<BalanceResult> {
    const raw = await this.tusd8.balanceOf(address);
    return { raw, formatted: this.tusd8.formatAmount(raw) };
  }

  /** Parse a human-readable tUSD8 amount to raw bigint. */
  parseTusd8(human: string): bigint {
    return this.tusd8.parseAmount(human);
  }

  /** Format raw bigint tUSD8 to human-readable string. */
  formatTusd8(raw: bigint): string {
    return this.tusd8.formatAmount(raw);
  }

  /** Get the current status of a transaction by hash. */
  async getTransactionStatus(hash: string) {
    return this.monitor.getStatus(this.provider, hash);
  }

  /** Verify a transaction on-chain (authoritative — always reads chain). */
  async verifyTransaction(hash: string): Promise<TxVerification> {
    const resp = await fetch(`${this.apiUrl}/api/transactions/${hash}/verify`);
    return resp.json() as Promise<TxVerification>;
  }

  /** Get the full on-chain state of a policy. */
  async getOnChainPolicy(contractPolicyId: bigint) {
    return this.vault.getPolicy(contractPolicyId);
  }

  /** Check whether a supplier is authorized for a policy. */
  async isSupplierAuthorized(contractPolicyId: bigint, supplierAddress: string): Promise<boolean> {
    return this.vault.isSupplierAuthorized(contractPolicyId, supplierAddress);
  }

  // ── API operations ─────────────────────────────────────────────────────────

  /** Create a payment request via the API. */
  async createPaymentRequest(params: PaymentRequestParams) {
    return this.post('/api/payments/requests', params);
  }

  /** Execute a payment request via the API (agent-signed). */
  async executePayment(requestId: string, idempotencyKey?: string): Promise<ExecutionResult> {
    const key = idempotencyKey ?? crypto.randomUUID();
    const resp = await fetch(`${this.apiUrl}/api/payments/${requestId}/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    });
    return resp.json() as Promise<ExecutionResult>;
  }

  /** Get a payment request by ID. */
  async getPaymentRequest(id: string) {
    return this.get(`/api/payments/${id}`);
  }

  // ── Explorer helpers ───────────────────────────────────────────────────────

  explorerTxUrl(hash: string): string {
    return explorerTxUrl(hash);
  }

  truncateHash(hash: string): string {
    return truncateHash(hash);
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  private async get(path: string): Promise<unknown> {
    const resp = await fetch(`${this.apiUrl}${path}`);
    if (!resp.ok) throw new Error(`GET ${path} failed: ${resp.status}`);
    return resp.json();
  }

  private async post(path: string, body: unknown): Promise<unknown> {
    const resp = await fetch(`${this.apiUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      const err = await resp.json() as { message?: string };
      throw new Error(err.message ?? `POST ${path} failed: ${resp.status}`);
    }
    return resp.json();
  }
}
