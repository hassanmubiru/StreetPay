import { PaymentStatus, PolicyStatus, AgentDecision, RejectionReason } from './enums.js';

// ── Database entity types (match PostgreSQL schema) ──────────────────────────

export interface Business {
  id: string;
  walletAddress: string;
  name: string;
  createdAt: Date;
}

export interface Agent {
  id: string;
  businessId: string;
  name: string;
  walletAddress: string;
  contractPolicyId: bigint | null;
  status: 'ACTIVE' | 'REVOKED';
  createdAt: Date;
}

export interface Policy {
  id: string;
  businessId: string;
  agentWalletAddress: string;
  contractPolicyId: bigint | null;
  name: string | null;
  maxPaymentAmount: string; // human-readable tUSD8 string
  totalBudget: string;
  fundedAmount: string;
  totalSpent: string;
  expiryAt: Date;
  status: PolicyStatus;
  createdAt: Date;
}

export interface Supplier {
  id: string;
  businessId: string;
  name: string;
  walletAddress: string;
  authorized: boolean;
  createdAt: Date;
}

export interface PaymentRequest {
  id: string;
  businessId: string;
  policyId: string;
  supplierId: string;
  amount: string; // human-readable tUSD8
  reference: string;
  description: string | null;
  status: PaymentStatus;
  agentDecision: AgentDecision | null;
  rejectionReason: RejectionReason | null;
  createdAt: Date;
  // Joined fields
  supplierName?: string;
  supplierAddress?: string;
  policyName?: string | null;
}

export interface TransactionRecord {
  id: string;
  paymentRequestId: string;
  txHash: string;
  status: PaymentStatus;
  blockNumber: number | null;
  confirmedAt: Date | null;
  explorerUrl: string;
  createdAt: Date;
}

export interface AuditEntry {
  id: string;
  entityType: string;
  entityId: string | null;
  action: string;
  actor: string;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
}

// ── API request/response types ───────────────────────────────────────────────

export interface ExecutionResult {
  paymentRequestId: string;
  txHash: string;
  explorerUrl: string;
  status: PaymentStatus;
  agentDecision: AgentDecision;
  rejectionReason?: RejectionReason;
}

export interface OnChainPolicy {
  policyId: number;
  owner: string;
  agent: string;
  token: string;
  maxPayment: bigint;
  totalBudget: bigint;
  totalSpent: bigint;
  fundedBalance: bigint;
  expiry: number; // unix seconds
  active: boolean;
}

export interface VerifyTransactionResponse {
  confirmed: boolean;
  blockNumber: number | null;
  timestamp: number | null;
  status: PaymentStatus;
  explorerUrl: string;
}

export interface WalletBalanceResponse {
  address: string;
  network: string;
  chainId: number;
  tusd8Balance: { raw: string; formatted: string };
  nativeBalance: { raw: string; formatted: string };
}

// ── Agent evaluation types ────────────────────────────────────────────────────

export interface EvaluationResult {
  approved: boolean;
  reason?: RejectionReason;
  details?: string;
}

// ── Error envelope ───────────────────────────────────────────────────────────

export interface ApiError {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}
