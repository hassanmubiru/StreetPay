import {
  Injectable,
  NotFoundException,
  UnprocessableException,
  InternalException,
  BadRequestException,
  ConflictException,
} from 'streetjs';
import { ethers } from 'ethers';
import type { PaymentRequest, ExecutionResult } from '@streetpay/shared';
import {
  PaymentStatus,
  PolicyStatus,
  AgentDecision,
  RejectionReason,
  CreatePaymentRequestSchema,
} from '@streetpay/shared';
import type { CreatePaymentRequestInput } from '@streetpay/shared';
import { PaymentRepository } from '../repositories/payment.repository.js';
import { PolicyRepository } from '../repositories/policy.repository.js';
import { SupplierRepository } from '../repositories/supplier.repository.js';
import { BlockchainService } from './blockchain.service.js';
import { AuditService } from './audit.service.js';
import { explorerTxUrl, truncateHash } from '@streetpay/blockchain';

@Injectable()
export class PaymentService {
  constructor(
    private readonly repo: PaymentRepository,
    private readonly policyRepo: PolicyRepository,
    private readonly supplierRepo: SupplierRepository,
    private readonly blockchain: BlockchainService,
    private readonly audit: AuditService,
  ) {}

  async createRequest(input: CreatePaymentRequestInput): Promise<PaymentRequest> {
    // Validate policy is active
    const policy = await this.policyRepo.findById(input.policyId);
    if (!policy) throw new NotFoundException(`Policy not found: ${input.policyId}`);
    if (policy.status !== PolicyStatus.ACTIVE) {
      throw new UnprocessableException(`Policy is not active (status: ${policy.status})`);
    }
    if (policy.businessId !== input.businessId) {
      throw new UnprocessableException('Policy does not belong to this business');
    }

    // Validate supplier belongs to business
    const supplier = await this.supplierRepo.findById(input.supplierId);
    if (!supplier) throw new NotFoundException(`Supplier not found: ${input.supplierId}`);
    if (supplier.businessId !== input.businessId) {
      throw new UnprocessableException('Supplier does not belong to this business');
    }
    if (!supplier.authorized) {
      throw new UnprocessableException('Supplier is not authorized');
    }

    const request: PaymentRequest = {
      id: crypto.randomUUID(),
      businessId: input.businessId,
      policyId: input.policyId,
      supplierId: input.supplierId,
      amount: input.amount,
      reference: input.reference.toUpperCase(),
      description: input.description ?? null,
      status: PaymentStatus.PENDING,
      agentDecision: null,
      rejectionReason: null,
      createdAt: new Date(),
    };

    try {
      await this.repo.createRequest(request);
    } catch (err) {
      const msg = String(err);
      if (msg.includes('duplicate key') || msg.includes('unique constraint')) {
        throw new ConflictException(`Payment reference "${request.reference}" already exists for this policy`);
      }
      throw err;
    }

    await this.audit.log({
      entityType: 'payment_request',
      entityId: request.id,
      action: 'created',
      metadata: { amount: request.amount, reference: request.reference },
    });

    return request;
  }

  async executePayment(
    requestId: string,
    idempotencyKey: string,
  ): Promise<ExecutionResult> {
    if (!idempotencyKey || !/^[0-9a-f-]{36}$/i.test(idempotencyKey)) {
      throw new BadRequestException('Idempotency-Key header must be a valid UUID');
    }

    // Check idempotency cache
    const cached = await this.repo.findIdempotencyKey(idempotencyKey);
    if (cached) {
      return cached.responseBody as ExecutionResult;
    }

    // Load request
    const request = await this.repo.findRequestById(requestId);
    if (!request) throw new NotFoundException(`Payment request not found: ${requestId}`);
    if (request.status === PaymentStatus.CONFIRMED) {
      throw new UnprocessableException('Payment already confirmed');
    }

    // Load policy
    const policy = await this.policyRepo.findById(request.policyId);
    if (!policy) throw new NotFoundException(`Policy not found: ${request.policyId}`);

    // Load supplier
    const supplier = await this.supplierRepo.findById(request.supplierId);
    if (!supplier) throw new NotFoundException(`Supplier not found: ${request.supplierId}`);

    // ── Application-layer pre-flight checks (mirrors contract logic) ──────────
    const now = new Date();

    if (policy.status === PolicyStatus.REVOKED) {
      return this._reject(requestId, idempotencyKey, request, RejectionReason.POLICY_REVOKED);
    }
    if (policy.status !== PolicyStatus.ACTIVE) {
      return this._reject(requestId, idempotencyKey, request, RejectionReason.POLICY_INACTIVE);
    }
    if (policy.expiryAt <= now) {
      return this._reject(requestId, idempotencyKey, request, RejectionReason.POLICY_EXPIRED);
    }

    const amount = parseFloat(request.amount);
    if (amount <= 0) {
      return this._reject(requestId, idempotencyKey, request, RejectionReason.ZERO_AMOUNT);
    }

    if (!supplier.authorized) {
      return this._reject(requestId, idempotencyKey, request, RejectionReason.UNAUTHORIZED_RECIPIENT);
    }

    if (amount > parseFloat(policy.maxPaymentAmount)) {
      return this._reject(requestId, idempotencyKey, request, RejectionReason.EXCEEDS_TRANSACTION_LIMIT);
    }

    const newSpent = parseFloat(policy.totalSpent) + amount;
    if (newSpent > parseFloat(policy.totalBudget)) {
      return this._reject(requestId, idempotencyKey, request, RejectionReason.EXCEEDS_TOTAL_BUDGET);
    }

    if (parseFloat(policy.fundedAmount) < amount) {
      return this._reject(requestId, idempotencyKey, request, RejectionReason.INSUFFICIENT_FUNDS);
    }

    // Check on-chain supplier authorization if vault available
    if (policy.contractPolicyId != null) {
      const vault = this.blockchain.vault;
      if (vault) {
        const isAuthorized = await vault.isSupplierAuthorized(
          policy.contractPolicyId,
          supplier.walletAddress,
        );
        if (!isAuthorized) {
          return this._reject(requestId, idempotencyKey, request, RejectionReason.UNAUTHORIZED_RECIPIENT);
        }

        // Check on-chain reference reuse
        const refHash = ethers.keccak256(ethers.toUtf8Bytes(request.reference));
        const isUsed = await vault.isReferenceUsed(policy.contractPolicyId, refHash);
        if (isUsed) {
          return this._reject(requestId, idempotencyKey, request, RejectionReason.DUPLICATE_REFERENCE);
        }
      }
    }

    // ── Execute the payment on-chain ─────────────────────────────────────────
    const agentVault = this.blockchain.agentVault;
    if (!agentVault || policy.contractPolicyId == null) {
      throw new InternalException('Agent vault not configured — cannot execute payment');
    }

    const tusd8 = this.blockchain.tusd8;
    const amountRaw = tusd8.parseAmount(request.amount);
    const paymentReference = ethers.keccak256(ethers.toUtf8Bytes(request.reference));

    // Update request to SUBMITTED
    await this.repo.updateRequestStatus(requestId, PaymentStatus.SUBMITTED, AgentDecision.APPROVED);

    let txHash: string;
    try {
      const receipt = await agentVault.executePayment(
        policy.contractPolicyId,
        supplier.walletAddress,
        amountRaw,
        paymentReference,
      );
      txHash = receipt.hash;
    } catch (err) {
      // Contract reverted or other on-chain failure
      await this.repo.updateRequestStatus(requestId, PaymentStatus.FAILED, AgentDecision.REJECTED, RejectionReason.INTERNAL_ERROR);
      throw new UnprocessableException(`On-chain payment execution failed: ${String(err)}`);
    }

    const explorerUrl = explorerTxUrl(txHash);

    // Create transaction record
    await this.repo.createTransaction({
      id: crypto.randomUUID(),
      paymentRequestId: requestId,
      txHash,
      status: PaymentStatus.SUBMITTED,
      blockNumber: null,
      confirmedAt: null,
      explorerUrl,
      createdAt: new Date(),
    });

    // Monitor confirmation asynchronously
    this._monitorConfirmation(txHash, requestId, policy.id, request.amount).catch((err) => {
      console.error(`[payment] Confirmation monitor error for ${truncateHash(txHash)}:`, err);
    });

    const result: ExecutionResult = {
      paymentRequestId: requestId,
      txHash,
      explorerUrl,
      status: PaymentStatus.SUBMITTED,
      agentDecision: AgentDecision.APPROVED,
    };

    // Store idempotency result
    await this.repo.storeIdempotencyKey(idempotencyKey, requestId, result);

    await this.audit.log({
      entityType: 'payment_request',
      entityId: requestId,
      action: 'executed',
      metadata: { txHash, explorerUrl, amount: request.amount },
    });

    return result;
  }

  private async _reject(
    requestId: string,
    idempotencyKey: string,
    request: PaymentRequest,
    reason: RejectionReason,
  ): Promise<ExecutionResult> {
    await this.repo.updateRequestStatus(requestId, PaymentStatus.FAILED, AgentDecision.REJECTED, reason);

    const result: ExecutionResult = {
      paymentRequestId: requestId,
      txHash: '',
      explorerUrl: '',
      status: PaymentStatus.FAILED,
      agentDecision: AgentDecision.REJECTED,
      rejectionReason: reason,
    };

    await this.repo.storeIdempotencyKey(idempotencyKey, requestId, result);

    await this.audit.log({
      entityType: 'payment_request',
      entityId: requestId,
      action: 'rejected',
      metadata: { reason, amount: request.amount },
    });

    return result;
  }

  private async _monitorConfirmation(
    txHash: string,
    requestId: string,
    _policyId: string,
    _amount: string,
  ): Promise<void> {
    const status = await this.blockchain.monitor.waitForConfirmation(
      this.blockchain.provider,
      txHash,
      120_000,
    );

    if (status.status === PaymentStatus.CONFIRMED) {
      await this.repo.updateRequestStatus(requestId, PaymentStatus.CONFIRMED, AgentDecision.APPROVED);
      await this.repo.updateTransactionStatus(txHash, PaymentStatus.CONFIRMED, status.blockNumber, new Date());

      await this.audit.log({
        entityType: 'transaction',
        entityId: requestId,
        action: 'confirmed',
        metadata: { txHash, blockNumber: status.blockNumber },
      });
    } else {
      await this.repo.updateRequestStatus(requestId, PaymentStatus.FAILED, AgentDecision.REJECTED, RejectionReason.INTERNAL_ERROR);
      await this.repo.updateTransactionStatus(txHash, PaymentStatus.FAILED);

      await this.audit.log({
        entityType: 'transaction',
        entityId: requestId,
        action: 'failed',
        metadata: { txHash, reason: status.revertReason ?? 'unknown' },
      });
    }
  }

  async findRequestById(id: string): Promise<PaymentRequest> {
    const r = await this.repo.findRequestById(id);
    if (!r) throw new NotFoundException(`Payment request not found: ${id}`);
    return r;
  }

  async findRequestsByBusiness(
    businessId: string,
    status?: PaymentStatus,
    page = 1,
    limit = 20,
  ): Promise<{ requests: PaymentRequest[]; total: number }> {
    return this.repo.findRequestsByBusiness(businessId, status, page, limit);
  }

  async findTransactionsByBusiness(businessId: string, page = 1, limit = 20) {
    return this.repo.findTransactionsByBusiness(businessId, page, limit);
  }

  async findTransactionByHash(hash: string) {
    return this.repo.findTransactionByHash(hash);
  }

  validateCreateRequest(input: unknown): CreatePaymentRequestInput {
    return CreatePaymentRequestSchema.parse(input);
  }
}
