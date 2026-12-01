import { Controller, Get, Post, ApiOperation, container } from 'streetjs';
import type { StreetContext } from 'streetjs';
import { PaymentStatus, BadRequestException } from 'streetjs';
import { PaymentService } from '../services/payment.service.js';
import { PaymentRepository } from '../repositories/payment.repository.js';
import { PolicyRepository } from '../repositories/policy.repository.js';
import { SupplierRepository } from '../repositories/supplier.repository.js';
import { BlockchainService } from '../services/blockchain.service.js';
import { AuditService } from '../services/audit.service.js';
import { handleZodError } from '../middleware/error-handler.js';

@Controller('/api/payments')
export class PaymentController {
  private get service(): PaymentService {
    return new PaymentService(
      container.resolve(PaymentRepository),
      container.resolve(PolicyRepository),
      container.resolve(SupplierRepository),
      container.resolve(BlockchainService),
      container.resolve(AuditService),
    );
  }

  @Post('/requests')
  @ApiOperation({ summary: 'Create a payment request', tags: ['payments'] })
  async createRequest(ctx: StreetContext): Promise<void> {
    try {
      const input = this.service.validateCreateRequest(ctx.body);
      const request = await this.service.createRequest(input);
      ctx.json(request, 201);
    } catch (err) {
      handleZodError(ctx, err);
    }
  }

  @Get('/')
  @ApiOperation({ summary: 'List payment requests', tags: ['payments'] })
  async list(ctx: StreetContext): Promise<void> {
    const businessId = ctx.query['businessId'];
    if (!businessId) {
      ctx.json({ error: { code: 'MISSING_PARAM', message: 'businessId query param required' } }, 400);
      return;
    }
    const statusParam = ctx.query['status'] as PaymentStatus | undefined;
    const page = parseInt(ctx.query['page'] ?? '1', 10);
    const limit = parseInt(ctx.query['limit'] ?? '20', 10);

    const result = await this.service.findRequestsByBusiness(businessId, statusParam, page, limit);
    ctx.json(result);
  }

  @Get('/:id')
  @ApiOperation({ summary: 'Get payment request by ID', tags: ['payments'] })
  async findById(ctx: StreetContext): Promise<void> {
    const id = ctx.params['id'] ?? '';
    const request = await this.service.findRequestById(id);
    ctx.json(request);
  }

  @Post('/:id/execute')
  @ApiOperation({ summary: 'Execute a payment (agent triggers this)', tags: ['payments'] })
  async execute(ctx: StreetContext): Promise<void> {
    const id = ctx.params['id'] ?? '';
    const idempotencyKey = ctx.headers['idempotency-key'] as string | undefined;

    if (!idempotencyKey) {
      ctx.json({
        error: { code: 'MISSING_HEADER', message: 'Idempotency-Key header is required' },
      }, 400);
      return;
    }

    const result = await this.service.executePayment(id, idempotencyKey);
    const statusCode = result.status === PaymentStatus.SUBMITTED ? 202 : 200;
    ctx.json(result, statusCode);
  }
}
