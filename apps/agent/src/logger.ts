import type { AgentDecision, RejectionReason } from '@streetpay/shared';

export interface LogEntry {
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  event: string;
  requestId?: string;
  reference?: string;
  amount?: string;
  decision?: AgentDecision;
  reason?: RejectionReason;
  txHash?: string;
  explorerUrl?: string;
  details?: string;
}

export class AgentLogger {
  private log(entry: LogEntry): void {
    // Structured JSON — never logs private keys, full policy details, or secrets
    console.log(JSON.stringify(entry));
  }

  requestReceived(requestId: string, reference: string, amount: string): void {
    this.log({ timestamp: now(), level: 'info', event: 'request_received', requestId, reference, amount });
  }

  requestApproved(requestId: string, reference: string): void {
    this.log({ timestamp: now(), level: 'info', event: 'evaluation_approved', requestId, reference, decision: 'APPROVED' as AgentDecision });
  }

  requestRejected(requestId: string, reference: string, reason: RejectionReason, details?: string): void {
    this.log({ timestamp: now(), level: 'warn', event: 'evaluation_rejected', requestId, reference, decision: 'REJECTED' as AgentDecision, reason, details });
  }

  paymentSubmitted(requestId: string, txHash: string, explorerUrl: string): void {
    this.log({ timestamp: now(), level: 'info', event: 'payment_submitted', requestId, txHash, explorerUrl });
  }

  paymentConfirmed(requestId: string, txHash: string): void {
    this.log({ timestamp: now(), level: 'info', event: 'payment_confirmed', requestId, txHash });
  }

  paymentFailed(requestId: string, details: string): void {
    this.log({ timestamp: now(), level: 'error', event: 'payment_failed', requestId, details });
  }

  policyEvalError(requestId: string, details: string): void {
    this.log({ timestamp: now(), level: 'error', event: 'evaluation_error', requestId, details });
  }

  cycleStart(pendingCount: number): void {
    this.log({ timestamp: now(), level: 'info', event: 'cycle_start', details: `${pendingCount} pending requests` });
  }
}

function now(): string {
  return new Date().toISOString();
}
