import { Injectable } from 'streetjs';
import type { Policy } from '@streetpay/shared';
import { PolicyStatus } from '@streetpay/shared';
import { resolvePool, toCamel, type Row } from './base.repository.js';

function rowToPolicy(row: Row): Policy {
  const c = toCamel(row);
  return {
    id: String(c['id']),
    businessId: String(c['businessId']),
    agentWalletAddress: String(c['agentWalletAddress']),
    contractPolicyId: c['contractPolicyId'] != null ? BigInt(String(c['contractPolicyId'])) : null,
    name: c['name'] ? String(c['name']) : null,
    maxPaymentAmount: String(c['maxPaymentAmount']),
    totalBudget: String(c['totalBudget']),
    fundedAmount: String(c['fundedAmount']),
    totalSpent: String(c['totalSpent']),
    expiryAt: new Date(String(c['expiryAt'])),
    status: c['status'] as PolicyStatus,
    createdAt: new Date(String(c['createdAt'])),
  };
}

@Injectable()
export class PolicyRepository {
  async create(policy: Omit<Policy, 'contractPolicyId' | 'fundedAmount' | 'totalSpent'> & { contractPolicyId?: bigint | null }): Promise<void> {
    const pool = resolvePool();
    await pool.query(
      `INSERT INTO policies (id, business_id, agent_wallet_address, contract_policy_id, name,
        max_payment_amount, total_budget, funded_amount, total_spent, expiry_at, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 0, 0, $8, $9, $10)`,
      [
        policy.id,
        policy.businessId,
        policy.agentWalletAddress,
        policy.contractPolicyId?.toString() ?? null,
        policy.name ?? null,
        policy.maxPaymentAmount,
        policy.totalBudget,
        policy.expiryAt.toISOString(),
        policy.status,
        policy.createdAt.toISOString(),
      ],
    );
  }

  async findById(id: string): Promise<Policy | null> {
    const pool = resolvePool();
    const result = await pool.query('SELECT * FROM policies WHERE id = $1', [id]);
    const row = result.rows[0] as Row | undefined;
    return row ? rowToPolicy(row) : null;
  }

  async findByBusiness(businessId: string): Promise<Policy[]> {
    const pool = resolvePool();
    const result = await pool.query(
      'SELECT * FROM policies WHERE business_id = $1 ORDER BY created_at DESC',
      [businessId],
    );
    return (result.rows as Row[]).map(rowToPolicy);
  }

  async updateContractPolicyId(id: string, contractPolicyId: bigint): Promise<void> {
    const pool = resolvePool();
    await pool.query(
      'UPDATE policies SET contract_policy_id = $1, status = $2 WHERE id = $3',
      [contractPolicyId.toString(), PolicyStatus.PENDING_FUNDING, id],
    );
  }

  async updateStatus(id: string, status: PolicyStatus): Promise<void> {
    const pool = resolvePool();
    await pool.query('UPDATE policies SET status = $1 WHERE id = $2', [status, id]);
  }

  async updateFundedAmount(id: string, fundedAmount: string): Promise<void> {
    const pool = resolvePool();
    await pool.query(
      'UPDATE policies SET funded_amount = $1, status = $2 WHERE id = $3',
      [fundedAmount, PolicyStatus.ACTIVE, id],
    );
  }

  async updateTotalSpent(id: string, totalSpent: string): Promise<void> {
    const pool = resolvePool();
    await pool.query('UPDATE policies SET total_spent = $1 WHERE id = $2', [totalSpent, id]);
  }

  async findByContractPolicyId(contractPolicyId: bigint): Promise<Policy | null> {
    const pool = resolvePool();
    const result = await pool.query(
      'SELECT * FROM policies WHERE contract_policy_id = $1',
      [contractPolicyId.toString()],
    );
    const row = result.rows[0] as Row | undefined;
    return row ? rowToPolicy(row) : null;
  }
}
