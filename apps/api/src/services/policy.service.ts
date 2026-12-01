import { Injectable, NotFoundException, InternalException, UnprocessableException } from 'streetjs';
import type { Policy } from '@streetpay/shared';
import { PolicyStatus, CreatePolicySchema, FundPolicySchema } from '@streetpay/shared';
import type { CreatePolicyInput, FundPolicyInput } from '@streetpay/shared';
import { PolicyRepository } from '../repositories/policy.repository.js';
import { SupplierRepository } from '../repositories/supplier.repository.js';
import { BlockchainService } from './blockchain.service.js';
import { AuditService } from './audit.service.js';

@Injectable()
export class PolicyService {
  constructor(
    private readonly repo: PolicyRepository,
    private readonly supplierRepo: SupplierRepository,
    private readonly blockchain: BlockchainService,
    private readonly audit: AuditService,
  ) {}

  async create(input: CreatePolicyInput): Promise<Policy> {
    const expiry = new Date(Date.now() + input.expiryHours * 60 * 60 * 1000);
    const tusd8 = this.blockchain.tusd8;

    const policy: Policy = {
      id: crypto.randomUUID(),
      businessId: input.businessId,
      agentWalletAddress: input.agentAddress.toLowerCase(),
      contractPolicyId: null,
      name: input.name ?? null,
      maxPaymentAmount: input.maxPaymentAmount,
      totalBudget: input.totalBudget,
      fundedAmount: '0',
      totalSpent: '0',
      expiryAt: expiry,
      status: PolicyStatus.PENDING_FUNDING,
      createdAt: new Date(),
    };

    // Persist to DB first (before on-chain call)
    await this.repo.create(policy);

    // Deploy on-chain
    const vault = this.blockchain.vault;
    if (vault) {
      try {
        const maxPaymentRaw = tusd8.parseAmount(input.maxPaymentAmount);
        const totalBudgetRaw = tusd8.parseAmount(input.totalBudget);
        const expiryTimestamp = Math.floor(expiry.getTime() / 1000);

        const result = await vault.createPolicy({
          agent: input.agentAddress,
          token: tusd8.address,
          maxPayment: maxPaymentRaw,
          totalBudget: totalBudgetRaw,
          expiryTimestamp,
        });

        // Update DB with contract policy ID
        await this.repo.updateContractPolicyId(policy.id, result.policyId);
        policy.contractPolicyId = result.policyId;

        await this.audit.log({
          entityType: 'policy',
          entityId: policy.id,
          action: 'created_on_chain',
          metadata: { contractPolicyId: result.policyId.toString(), txHash: result.txHash },
        });
      } catch (err) {
        // On-chain creation failed — mark policy as failed
        await this.repo.updateStatus(policy.id, PolicyStatus.REVOKED);
        throw new InternalException(`Failed to create on-chain policy: ${String(err)}`);
      }
    } else {
      console.warn('[policy] No vault client — policy created in DB only (no contract)');
    }

    await this.audit.log({
      entityType: 'policy',
      entityId: policy.id,
      action: 'created',
      metadata: { agentAddress: policy.agentWalletAddress, budget: policy.totalBudget },
    });

    return policy;
  }

  async fund(id: string, input: FundPolicyInput): Promise<{ txHash: string; explorerUrl: string; policy: Policy }> {
    const policy = await this.findById(id);
    if (!policy.contractPolicyId) {
      throw new UnprocessableException('Policy has no on-chain ID — cannot fund');
    }
    if (policy.status === PolicyStatus.REVOKED || policy.status === PolicyStatus.EXPIRED) {
      throw new UnprocessableException('Cannot fund a revoked or expired policy');
    }

    const vault = this.blockchain.vault;
    const tusd8 = this.blockchain.tusd8;
    if (!vault) throw new InternalException('No vault client configured');

    const amountRaw = tusd8.parseAmount(input.amount);

    // 1. Approve vault to spend tUSD8 (uses business owner's signer if available, else skip)
    // Note: The approval is done by the business owner via their wallet (MetaMask in UI).
    // The API does not hold the owner's private key — the UI handles approve() directly.
    // Here we just call fundPolicy() which requires prior approval by the caller.

    // 2. Fund the policy
    const receipt = await vault.fundPolicy(policy.contractPolicyId, amountRaw);
    const txHash = receipt.hash;
    const { explorerTxUrl } = await import('@streetpay/blockchain');
    const explorerUrl = explorerTxUrl(txHash);

    // 3. Update DB
    const newFunded = (parseFloat(policy.fundedAmount) + parseFloat(input.amount)).toFixed(6);
    await this.repo.updateFundedAmount(id, newFunded);

    // Re-load from DB
    const updated = await this.findById(id);

    await this.audit.log({
      entityType: 'policy',
      entityId: id,
      action: 'funded',
      metadata: { amount: input.amount, txHash, funded: newFunded },
    });

    return { txHash, explorerUrl, policy: updated };
  }

  async revoke(id: string): Promise<Policy> {
    const policy = await this.findById(id);
    if (policy.status === PolicyStatus.REVOKED) {
      throw new UnprocessableException('Policy is already revoked');
    }

    const vault = this.blockchain.vault;
    if (vault && policy.contractPolicyId) {
      await vault.revokePolicy(policy.contractPolicyId);
    }

    await this.repo.updateStatus(id, PolicyStatus.REVOKED);

    await this.audit.log({
      entityType: 'policy',
      entityId: id,
      action: 'revoked',
    });

    return this.findById(id);
  }

  async addSupplierToPolicy(policyId: string, supplierWalletAddress: string): Promise<{ txHash: string }> {
    const policy = await this.findById(policyId);
    if (!policy.contractPolicyId) {
      throw new UnprocessableException('Policy not deployed on-chain');
    }

    const vault = this.blockchain.vault;
    if (!vault) throw new InternalException('No vault client');

    const receipt = await vault.addSupplier(policy.contractPolicyId, supplierWalletAddress);

    await this.audit.log({
      entityType: 'policy',
      entityId: policyId,
      action: 'supplier_added',
      metadata: { supplier: supplierWalletAddress },
    });

    return { txHash: receipt.hash };
  }

  async findById(id: string): Promise<Policy> {
    const policy = await this.repo.findById(id);
    if (!policy) throw new NotFoundException(`Policy not found: ${id}`);
    return policy;
  }

  async findByBusiness(businessId: string): Promise<Policy[]> {
    return this.repo.findByBusiness(businessId);
  }

  validateCreate(input: unknown): CreatePolicyInput {
    return CreatePolicySchema.parse(input);
  }

  validateFund(input: unknown): FundPolicyInput {
    return FundPolicySchema.parse(input);
  }
}
