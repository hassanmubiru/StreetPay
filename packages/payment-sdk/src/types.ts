export interface StreetPayConfig {
  /** RPC URL for Aevum network. Default: https://rpc-test.qday.info */
  rpcUrl?: string;
  /** Deployed AgentPaymentVault contract address (0x...). */
  contractAddress: string;
  /** StreetPay API base URL. Default: http://localhost:3000 */
  apiUrl?: string;
}

export interface BalanceResult {
  raw: bigint;
  formatted: string;
}

export interface PolicyCreateParams {
  businessId: string;
  agentAddress: string;
  maxPaymentAmount: string;
  totalBudget: string;
  expiryHours: number;
  name?: string;
}

export interface PaymentRequestParams {
  businessId: string;
  policyId: string;
  supplierId: string;
  amount: string;
  reference: string;
  description?: string;
}

export interface ExecutionResult {
  paymentRequestId: string;
  txHash: string;
  explorerUrl: string;
  status: string;
  agentDecision: string;
  rejectionReason?: string;
}

export interface TxVerification {
  confirmed: boolean;
  blockNumber: number | null;
  status: string;
  explorerUrl: string;
}
