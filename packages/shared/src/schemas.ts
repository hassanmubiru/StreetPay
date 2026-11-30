import { z } from 'zod';

// Ethereum address validation
const EthAddress = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/, 'Must be a valid Ethereum address (0x + 40 hex chars)');

// tUSD8 amount: positive decimal string with up to 6 decimal places
const Tusd8Amount = z
  .string()
  .regex(/^\d+(\.\d{1,6})?$/, 'Must be a positive number with up to 6 decimal places')
  .refine((val) => parseFloat(val) > 0, 'Amount must be greater than zero');

export const CreateBusinessSchema = z.object({
  walletAddress: EthAddress,
  name: z.string().min(1, 'Name is required').max(100, 'Name too long'),
});

export const CreatePolicySchema = z
  .object({
    businessId: z.string().uuid('Must be a valid UUID'),
    agentAddress: EthAddress,
    maxPaymentAmount: Tusd8Amount,
    totalBudget: Tusd8Amount,
    expiryHours: z
      .number()
      .int('Must be a whole number')
      .min(1, 'Minimum 1 hour')
      .max(8760, 'Maximum 1 year'),
    name: z.string().min(1).max(100).optional(),
  })
  .refine(
    (data) => parseFloat(data.totalBudget) >= parseFloat(data.maxPaymentAmount),
    {
      message: 'Total budget must be greater than or equal to max payment amount',
      path: ['totalBudget'],
    }
  );

export const CreateSupplierSchema = z.object({
  businessId: z.string().uuid('Must be a valid UUID'),
  name: z.string().min(1, 'Name is required').max(100, 'Name too long'),
  walletAddress: EthAddress,
});

export const CreatePaymentRequestSchema = z.object({
  businessId: z.string().uuid('Must be a valid UUID'),
  policyId: z.string().uuid('Must be a valid UUID'),
  supplierId: z.string().uuid('Must be a valid UUID'),
  amount: Tusd8Amount,
  reference: z
    .string()
    .min(1, 'Reference is required')
    .max(100, 'Reference too long')
    .regex(/^[A-Z0-9\-_]+$/i, 'Reference must be alphanumeric with hyphens/underscores only'),
  description: z.string().max(500, 'Description too long').optional(),
});

export const FundPolicySchema = z.object({
  amount: Tusd8Amount,
});

export const AddSupplierToPolicySchema = z.object({
  supplierId: z.string().uuid('Must be a valid UUID'),
});

export const ExecutePaymentSchema = z.object({
  idempotencyKey: z.string().uuid('idempotencyKey must be a valid UUID'),
});

// Type exports
export type CreateBusinessInput = z.infer<typeof CreateBusinessSchema>;
export type CreatePolicyInput = z.infer<typeof CreatePolicySchema>;
export type CreateSupplierInput = z.infer<typeof CreateSupplierSchema>;
export type CreatePaymentRequestInput = z.infer<typeof CreatePaymentRequestSchema>;
export type FundPolicyInput = z.infer<typeof FundPolicySchema>;
export type ExecutePaymentInput = z.infer<typeof ExecutePaymentSchema>;
