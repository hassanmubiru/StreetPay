import { Controller, Get, ApiOperation, container } from 'streetjs';
import type { StreetContext } from 'streetjs';
import { PaymentService } from '../services/payment.service.js';
import { PaymentRepository } from '../repositories/payment.repository.js';
import { PolicyRepository } from '../repositories/policy.repository.js';
import { SupplierRepository } from '../repositories/supplier.repository.js';
import { BlockchainService } from '../services/blockchain.service.js';
import { AuditService } from '../services/audit.service.js';
import { handleZodError } from '../middleware/error-handler.js';

@Controller('/api/transactions')
export class TransactionController {
  private get service(): PaymentService {
    return new PaymentService(
      container.resolve(PaymentRepository),
      container.resolve(PolicyRepository),
      container.resolve(SupplierRepository),
      container.resolve(BlockchainService),
      container.resolve(AuditService),
    );
  }

  private get blockchain(): BlockchainService {
    return container.resolve(BlockchainService);
  }

  @Get('/')
  @ApiOperation({ summary: 'List transactions for a business', tags: ['transactions'] })
  async list(ctx: StreetContext): Promise<void> {
    const businessId = ctx.query['businessId'];
    if (!businessId) {
      ctx.json({ error: { code: 'MISSING_PARAM', message: 'businessId query param required' } }, 400);
      return;
    }
    const transactions = await this.service.findTransactionsByBusiness(businessId);
    ctx.json({ transactions });
  }

  @Get('/:hash')
  @ApiOperation({ summary: 'Get transaction by hash', tags: ['transactions'] })
  async findByHash(ctx: StreetContext): Promise<void> {
    const hash = ctx.params['hash'] ?? '';
    if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) {
      ctx.json({ error: { code: 'INVALID_HASH', message: 'Invalid transaction hash' } }, 400);
      return;
    }
    const tx = await this.service.findTransactionByHash(hash);
    if (!tx) {
      ctx.json({ error: { code: 'NOT_FOUND', message: 'Transaction not found' } }, 404);
      return;
    }
    ctx.json(tx);
  }

  @Get('/:hash/verify')
  @ApiOperation({
    summary: 'Verify a transaction on-chain (authoritative source)',
    tags: ['transactions'],
  })
  async verify(ctx: StreetContext): Promise<void> {
    const hash = ctx.params['hash'] ?? '';
    if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) {
      ctx.json({ error: { code: 'INVALID_HASH', message: 'Invalid transaction hash' } }, 400);
      return;
    }

    // ALWAYS read from chain — never trust DB
    try {
      const verification = await this.blockchain.verifyTransaction(hash);
      ctx.json(verification);
    } catch (err) {
      ctx.json({
        error: {
          code: 'VERIFICATION_ERROR',
          message: 'Failed to verify transaction on-chain',
          details: { reason: String(err) },
        },
      }, 502);
    }
  }
}
