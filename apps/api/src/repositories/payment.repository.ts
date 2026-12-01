import { Injectable } from 'streetjs';
import type { PaymentRequest, TransactionRecord } from '@streetpay/shared';
import { PaymentStatus, AgentDecision, RejectionReason } from '@streetpay/shared';
import { resolvePool, toCamel, type Row } from './base.repository.js';
import { explorerTxUrl } from '@streetpay/blockchain';

function rowToPayment(row: Row): PaymentRequest {
  const c = toCamel(row);
  return {
    id: String(c['id']),
    businessId: String(c['businessId']),
    policyId: String(c['policyId']),
    supplierId: String(c['supplierId']),
    amount: String(c['amount']),
    reference: String(c['reference']),
    description: c['description'] ? String(c['description']) : null,
    status: c['status'] as PaymentStatus,
    agentDecision: c['agentDecision'] ? (c['agentDecision'] as AgentDecision) : null,
    rejectionReason: c['rejectionReason'] ? (c['rejectionReason'] as RejectionReason) : null,
    createdAt: new Date(String(c['createdAt'])),
    supplierName: c['supplierName'] ? String(c['supplierName']) : undefined,
    supplierAddress: c['supplierAddress'] ? String(c['supplierAddress']) : undefined,
    policyName: c['policyName'] ? String(c['policyName']) : undefined,
  };
}

function rowToTransaction(row: Row): TransactionRecord {
  const c = toCamel(row);
  return {
    id: String(c['id']),
    paymentRequestId: String(c['paymentRequestId']),
    txHash: String(c['txHash']),
    status: c['status'] as PaymentStatus,
    blockNumber: c['blockNumber'] ? Number(c['blockNumber']) : null,
    confirmedAt: c['confirmedAt'] ? new Date(String(c['confirmedAt'])) : null,
    explorerUrl: String(c['explorerUrl'] ?? explorerTxUrl(String(c['txHash']))),
    createdAt: new Date(String(c['createdAt'])),
  };
}

@Injectable()
export class PaymentRepository {
  // ── Payment Requests ──────────────────────────────────────────────────────

  async createRequest(request: PaymentRequest): Promise<void> {
    const pool = resolvePool();
    await pool.query(
      `INSERT INTO payment_requests (id, business_id, policy_id, supplier_id, amount,
        reference, description, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        request.id, request.businessId, request.policyId, request.supplierId,
        request.amount, request.reference, request.description ?? null,
        request.status, request.createdAt.toISOString(),
      ],
    );
  }

  async findRequestById(id: string): Promise<PaymentRequest | null> {
    const pool = resolvePool();
    const result = await pool.query(
      `SELECT pr.*, s.name as supplier_name, s.wallet_address as supplier_address,
              p.name as policy_name
       FROM payment_requests pr
       JOIN suppliers s ON s.id = pr.supplier_id
       JOIN policies p ON p.id = pr.policy_id
       WHERE pr.id = $1`,
      [id],
    );
    const row = result.rows[0] as Row | undefined;
    return row ? rowToPayment(row) : null;
  }

  async findRequestsByBusiness(
    businessId: string,
    status?: PaymentStatus,
    page = 1,
    limit = 20,
  ): Promise<{ requests: PaymentRequest[]; total: number }> {
    const pool = resolvePool();
    const offset = (page - 1) * limit;
    const params: unknown[] = [businessId];
    let where = 'WHERE pr.business_id = $1';
    if (status) { params.push(status); where += ` AND pr.status = $${params.length}`; }

    const [dataResult, countResult] = await Promise.all([
      pool.query(
        `SELECT pr.*, s.name as supplier_name, s.wallet_address as supplier_address,
                p.name as policy_name
         FROM payment_requests pr
         JOIN suppliers s ON s.id = pr.supplier_id
         JOIN policies p ON p.id = pr.policy_id
         ${where}
         ORDER BY pr.created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset],
      ),
      pool.query(`SELECT COUNT(*) as total FROM payment_requests pr ${where}`, params),
    ]);

    return {
      requests: (dataResult.rows as Row[]).map(rowToPayment),
      total: parseInt(String((countResult.rows[0] as Row)?.['total'] ?? '0'), 10),
    };
  }

  async updateRequestStatus(
    id: string,
    status: PaymentStatus,
    agentDecision?: AgentDecision,
    rejectionReason?: RejectionReason,
  ): Promise<void> {
    const pool = resolvePool();
    await pool.query(
      `UPDATE payment_requests
       SET status = $1, agent_decision = $2, rejection_reason = $3
       WHERE id = $4`,
      [status, agentDecision ?? null, rejectionReason ?? null, id],
    );
  }

  // ── Transactions ──────────────────────────────────────────────────────────

  async createTransaction(tx: TransactionRecord): Promise<void> {
    const pool = resolvePool();
    await pool.query(
      `INSERT INTO transactions (id, payment_request_id, tx_hash, status, explorer_url, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [tx.id, tx.paymentRequestId, tx.txHash, tx.status, tx.explorerUrl, tx.createdAt.toISOString()],
    );
  }

  async updateTransactionStatus(
    txHash: string,
    status: PaymentStatus,
    blockNumber?: number,
    confirmedAt?: Date,
  ): Promise<void> {
    const pool = resolvePool();
    await pool.query(
      `UPDATE transactions
       SET status = $1, block_number = $2, confirmed_at = $3
       WHERE tx_hash = $4`,
      [status, blockNumber ?? null, confirmedAt?.toISOString() ?? null, txHash],
    );
  }

  async findTransactionByHash(hash: string): Promise<TransactionRecord | null> {
    const pool = resolvePool();
    const result = await pool.query('SELECT * FROM transactions WHERE tx_hash = $1', [hash]);
    const row = result.rows[0] as Row | undefined;
    return row ? rowToTransaction(row) : null;
  }

  async findTransactionsByBusiness(businessId: string, page = 1, limit = 20): Promise<TransactionRecord[]> {
    const pool = resolvePool();
    const offset = (page - 1) * limit;
    const result = await pool.query(
      `SELECT t.* FROM transactions t
       JOIN payment_requests pr ON pr.id = t.payment_request_id
       WHERE pr.business_id = $1
       ORDER BY t.created_at DESC
       LIMIT $2 OFFSET $3`,
      [businessId, limit, offset],
    );
    return (result.rows as Row[]).map(rowToTransaction);
  }

  // ── Idempotency ───────────────────────────────────────────────────────────

  async findIdempotencyKey(key: string): Promise<{ paymentRequestId: string; responseBody: unknown } | null> {
    const pool = resolvePool();
    const result = await pool.query('SELECT * FROM idempotency_keys WHERE key = $1', [key]);
    const row = result.rows[0] as Row | undefined;
    if (!row) return null;
    return {
      paymentRequestId: String(row['payment_request_id']),
      responseBody: row['response_body'],
    };
  }

  async storeIdempotencyKey(
    key: string,
    paymentRequestId: string,
    responseBody: unknown,
  ): Promise<void> {
    const pool = resolvePool();
    await pool.query(
      `INSERT INTO idempotency_keys (key, payment_request_id, response_body)
       VALUES ($1, $2, $3)
       ON CONFLICT (key) DO NOTHING`,
      [key, paymentRequestId, JSON.stringify(responseBody)],
    );
  }
}
