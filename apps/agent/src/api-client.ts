/**
 * Minimal HTTP client for the StreetPay API.
 * No dependencies — uses Node.js built-in fetch (available since v18).
 */
import type { PaymentRequest, ExecutionResult } from '@streetpay/shared';
import { PaymentStatus } from '@streetpay/shared';
import { randomUUID } from 'node:crypto';

export class ApiClient {
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  async fetchPendingRequests(businessId: string): Promise<PaymentRequest[]> {
    const url = `${this.baseUrl}/api/payments?businessId=${businessId}&status=${PaymentStatus.PENDING}&limit=50`;
    const res = await this.get<{ requests: PaymentRequest[] }>(url);
    return res.requests ?? [];
  }

  async fetchRequest(id: string): Promise<PaymentRequest> {
    return this.get<PaymentRequest>(`${this.baseUrl}/api/payments/${id}`);
  }

  async executePayment(requestId: string): Promise<ExecutionResult> {
    const idempotencyKey = randomUUID();
    const res = await fetch(`${this.baseUrl}/api/payments/${requestId}/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Execute payment failed: ${res.status} ${body}`);
    }
    return res.json() as Promise<ExecutionResult>;
  }

  private async get<T>(url: string): Promise<T> {
    const res = await fetch(url);
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`GET ${url} failed: ${res.status} ${body}`);
    }
    return res.json() as Promise<T>;
  }
}
