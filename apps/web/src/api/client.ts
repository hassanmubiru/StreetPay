import { apiBase } from '../state/app.state.js';
import type {
  Business, Policy, Supplier, PaymentRequest, TransactionRecord,
  CreateBusinessInput, CreatePolicyInput, CreateSupplierInput, CreatePaymentRequestInput,
} from '@streetpay/shared';

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const url = `${apiBase.value}${path}`;
  const resp = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({ message: resp.statusText })) as { message: string };
    throw new Error(err.message ?? `HTTP ${resp.status}`);
  }

  if (resp.status === 204) return undefined as T;
  return resp.json() as Promise<T>;
}

export const api = {
  // Business
  createBusiness: (data: CreateBusinessInput) => request<Business>('POST', '/api/businesses', data),
  getBusiness: (id: string) => request<Business>('GET', `/api/businesses/${id}`),

  // Suppliers
  createSupplier: (data: CreateSupplierInput) => request<Supplier>('POST', '/api/suppliers', data),
  getSuppliers: (businessId: string) => request<{ suppliers: Supplier[] }>('GET', `/api/suppliers?businessId=${businessId}`),
  deleteSupplier: (id: string) => request<void>('DELETE', `/api/suppliers/${id}`),

  // Policies
  createPolicy: (data: CreatePolicyInput) => request<Policy>('POST', '/api/policies', data),
  getPolicies: (businessId: string) => request<{ policies: Policy[] }>('GET', `/api/policies?businessId=${businessId}`),
  getPolicy: (id: string) => request<Policy>('GET', `/api/policies/${id}`),
  fundPolicy: (id: string, amount: string) => request<{ txHash: string; explorerUrl: string; policy: Policy }>('POST', `/api/policies/${id}/fund`, { amount }),
  revokePolicy: (id: string) => request<Policy>('POST', `/api/policies/${id}/revoke`),
  addSupplierToPolicy: (policyId: string, supplierId: string) =>
    request<{ txHash: string }>('POST', `/api/policies/${policyId}/suppliers`, { supplierId }),

  // Payments
  createPaymentRequest: (data: CreatePaymentRequestInput) =>
    request<PaymentRequest>('POST', '/api/payments/requests', data),
  getPayments: (businessId: string, status?: string) =>
    request<{ requests: PaymentRequest[]; total: number }>('GET', `/api/payments?businessId=${businessId}${status ? `&status=${status}` : ''}`),
  getPayment: (id: string) => request<PaymentRequest>('GET', `/api/payments/${id}`),
  executePayment: (id: string) => {
    const iKey = crypto.randomUUID();
    return fetch(`${apiBase.value}/api/payments/${id}/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': iKey },
    }).then(r => r.json());
  },

  // Transactions
  getTransactions: (businessId: string) =>
    request<{ transactions: TransactionRecord[] }>('GET', `/api/transactions?businessId=${businessId}`),
  verifyTransaction: (hash: string) =>
    request<{ confirmed: boolean; blockNumber: number | null; status: string; explorerUrl: string }>('GET', `/api/transactions/${hash}/verify`),

  // Wallet
  getWalletBalance: (address: string) => request<{
    tusd8Balance: { raw: string; formatted: string };
    nativeBalance: { raw: string; formatted: string };
  }>('GET', `/api/wallet/${address}/balance`),
};
