import { Injectable, NotFoundException, InternalException, UnprocessableException } from 'streetjs';
import type { Policy } from '@streetpay/shared';
import { PolicyStatus, CreatePolicySchema, FundPolicySchema } from '@streetpay/shared';
import type { CreatePolicyInput, FundPolicyInput } from '@streetpay/shared';
import { explorerTxUrl } from '@streetpay/blockchain';
import { PolicyRepository } from '../repositories/policy.repository.js';
import { BlockchainService } from './blockchain.service.js';
import { AuditService } from './audit.service.js';

/**
 * JSON-safe policy shape. contractPolicyId (BigInt) is serialized as string.
 */
export interface PolicyResponse {
  id: string;
  businessId: string;
  agentWalletAddress: string;
  contractPolicyId: string | null;
  name: string | null;
  maxPaymentAmount: string;
  totalBudget: string;
  fundedAmount: string;
  totalSpent: string;
  expiryAt: string;
  status: string;
  createdAt: string;
}

export function serializePolicy(p: Policy): PolicyResponse {
  return {
    id: p.id,
    businessId: p.businessId,
    agentWalletAddress: p.agentWalletAddress,
    contractPolicyId: p.contractPolicyId != null ? p.contractPolicyId.toString() : null,
    name: p.name,
    maxPaymentAmount: p.maxPaymentAmount,
    totalBudget: p.totalBudget,
    fundedAmount: p.fundedAmount,
    totalSpent: p.totalSpent,
    expiryAt: p.expiryAt.toISOString(),
    status: p.status,
    createdAt: p.createdAt.toISOString(),
  };
}

@Injectable()
export class PolicyService {
  constructor(
    private readonly repo: PolicyRepository,
    private readonly blockchain: BlockchainService,
    private readonly audit: AuditService,
  ) {}

  async create(input: CreatePolicyInput): Promise<PolicyResponse> {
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

    // Deploy on-chain — signed by the BUSINESS OWNER
    const ownerVault = this.blockchain.ownerVault;
    if (ownerVault) {
      try {
        console.time('[policy] parse-amounts');
        const maxPaymentRaw = tusd8.parseAmount(input.maxPaymentAmount);
        const totalBudgetRaw = tusd8.parseAmount(input.totalBudget);
        const expiryTimestamp = Math.floor(expiry.getTime() / 1000);
        console.timeEnd('[policy] parse-amounts');

        console.time('[policy] createPolicy-onchain');
        const result = await ownerVault.createPolicy({
          agent: input.agentAddress,
          token: tusd8.address,
          maxPayment: maxPaymentRaw,
          totalBudget: totalBudgetRaw,
          expiryTimestamp,
        });
        console.timeEnd('[policy] createPolicy-onchain');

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

    return serializePolicy(policy);
  }

  async fund(id: string, input: FundPolicyInput): Promise<{ txHash: string; explorerUrl: string; policy: PolicyResponse }> {
    const policy = await this.findById(id);
    if (!policy.contractPolicyId) {
      throw new UnprocessableException('Policy has no on-chain ID — cannot fund');
    }
    if (policy.status === PolicyStatus.REVOKED || policy.status === PolicyStatus.EXPIRED) {
      throw new UnprocessableException('Cannot fund a revoked or expired policy');
    }

    const ownerVault = this.blockchain.ownerVault;
    const ownerSigner = this.blockchain.ownerSigner;
    const tusd8 = this.blockchain.tusd8;
    if (!ownerVault || !ownerSigner) {
      throw new InternalException('Owner wallet not configured — set OWNER_PRIVATE_KEY');
    }

    const amountRaw = tusd8.parseAmount(input.amount);
    console.time('[fund] allowance-read');
    const vaultAddress = ownerVault.address;
    const allowance = await tusd8.allowance(ownerSigner.address, vaultAddress);
    console.timeEnd('[fund] allowance-read');
    if (allowance < amountRaw) {
      console.time('[fund] approve-tx');
      await tusd8.approve(ownerSigner, vaultAddress, amountRaw);
      console.timeEnd('[fund] approve-tx');
    }

    // 2. Fund the policy (owner signs; vault pulls approved tUSD8)
    console.time('[fund] fundPolicy-tx');
    const receipt = await ownerVault.fundPolicy(policy.contractPolicyId, amountRaw);
    console.timeEnd('[fund] fundPolicy-tx');
    const txHash = receipt.hash;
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

    return { txHash, explorerUrl, policy: serializePolicy(updated) };
  }

  async revoke(id: string): Promise<PolicyResponse> {
    const policy = await this.findById(id);
    if (policy.status === PolicyStatus.REVOKED) {
      throw new UnprocessableException('Policy is already revoked');
    }

    const ownerVault = this.blockchain.ownerVault;
    if (ownerVault && policy.contractPolicyId) {
      await ownerVault.revokePolicy(policy.contractPolicyId);
    }

    await this.repo.updateStatus(id, PolicyStatus.REVOKED);

    await this.audit.log({
      entityType: 'policy',
      entityId: id,
      action: 'revoked',
    });

    return serializePolicy(await this.findById(id));
  }

  async addSupplierToPolicy(policyId: string, supplierWalletAddress: string): Promise<{ txHash: string }> {
    const policy = await this.findById(policyId);
    if (!policy.contractPolicyId) {
      throw new UnprocessableException('Policy not deployed on-chain');
    }

    const ownerVault = this.blockchain.ownerVault;
    if (!ownerVault) throw new InternalException('Owner wallet not configured');

    const receipt = await ownerVault.addSupplier(policy.contractPolicyId, supplierWalletAddress);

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
