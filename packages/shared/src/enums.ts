export enum PaymentStatus {
  PENDING = 'PENDING',
  SUBMITTED = 'SUBMITTED',
  CONFIRMED = 'CONFIRMED',
  FAILED = 'FAILED',
}

export enum PolicyStatus {
  PENDING_FUNDING = 'PENDING_FUNDING',
  ACTIVE = 'ACTIVE',
  REVOKED = 'REVOKED',
  EXPIRED = 'EXPIRED',
}

export enum AgentDecision {
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

export enum RejectionReason {
  POLICY_EXPIRED = 'POLICY_EXPIRED',
  POLICY_REVOKED = 'POLICY_REVOKED',
  POLICY_INACTIVE = 'POLICY_INACTIVE',
  UNAUTHORIZED_RECIPIENT = 'UNAUTHORIZED_RECIPIENT',
  EXCEEDS_TRANSACTION_LIMIT = 'EXCEEDS_TRANSACTION_LIMIT',
  EXCEEDS_TOTAL_BUDGET = 'EXCEEDS_TOTAL_BUDGET',
  INSUFFICIENT_FUNDS = 'INSUFFICIENT_FUNDS',
  DUPLICATE_REFERENCE = 'DUPLICATE_REFERENCE',
  ZERO_AMOUNT = 'ZERO_AMOUNT',
  INTERNAL_ERROR = 'INTERNAL_ERROR',
}

export const REJECTION_REASON_LABELS: Record<RejectionReason, string> = {
  [RejectionReason.POLICY_EXPIRED]: 'Policy has expired',
  [RejectionReason.POLICY_REVOKED]: 'Policy has been revoked',
  [RejectionReason.POLICY_INACTIVE]: 'Policy is not active',
  [RejectionReason.UNAUTHORIZED_RECIPIENT]: 'Supplier not authorized',
  [RejectionReason.EXCEEDS_TRANSACTION_LIMIT]: 'Exceeds per-transaction limit',
  [RejectionReason.EXCEEDS_TOTAL_BUDGET]: 'Exceeds total spending budget',
  [RejectionReason.INSUFFICIENT_FUNDS]: 'Insufficient funded balance',
  [RejectionReason.DUPLICATE_REFERENCE]: 'Payment reference already used',
  [RejectionReason.ZERO_AMOUNT]: 'Amount must be greater than zero',
  [RejectionReason.INTERNAL_ERROR]: 'Internal agent error',
};
