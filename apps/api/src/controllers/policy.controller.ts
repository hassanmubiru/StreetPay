import { Controller, Get, Post, ApiOperation, container } from 'streetjs';
import type { StreetContext } from 'streetjs';
import { PolicyService, serializePolicy } from '../services/policy.service.js';
import { PolicyRepository } from '../repositories/policy.repository.js';
import { SupplierRepository } from '../repositories/supplier.repository.js';
import { BlockchainService } from '../services/blockchain.service.js';
import { AuditService } from '../services/audit.service.js';
import { handleZodError } from '../middleware/error-handler.js';
import { AddSupplierToPolicySchema } from '@streetpay/shared';

@Controller('/api/policies')
export class PolicyController {
  private get service(): PolicyService {
    return new PolicyService(
      container.resolve(PolicyRepository),
      container.resolve(BlockchainService),
      container.resolve(AuditService),
    );
  }

  @Post('/')
  @ApiOperation({ summary: 'Create a spending policy', tags: ['policies'] })
  async create(ctx: StreetContext): Promise<void> {
    try {
      const input = this.service.validateCreate(ctx.body);
      const policy = await this.service.create(input);
      ctx.json(policy, 201);
    } catch (err) {
      handleZodError(ctx, err);
    }
  }

  @Get('/')
  @ApiOperation({ summary: 'List policies for a business', tags: ['policies'] })
  async list(ctx: StreetContext): Promise<void> {
    const businessId = ctx.query['businessId'];
    if (!businessId) {
      ctx.json({ error: { code: 'MISSING_PARAM', message: 'businessId query param required' } }, 400);
      return;
    }
    const policies = await this.service.findByBusiness(businessId);
    ctx.json({ policies: policies.map(serializePolicy) });
  }

  @Get('/:id')
  @ApiOperation({ summary: 'Get policy by ID', tags: ['policies'] })
  async findById(ctx: StreetContext): Promise<void> {
    const id = ctx.params['id'] ?? '';
    const policy = await this.service.findById(id);
    ctx.json(serializePolicy(policy));
  }

  @Post('/:id/fund')
  @ApiOperation({ summary: 'Fund a policy', tags: ['policies'] })
  async fund(ctx: StreetContext): Promise<void> {
    try {
      const id = ctx.params['id'] ?? '';
      const input = this.service.validateFund(ctx.body);
      const result = await this.service.fund(id, input);
      ctx.json(result);
    } catch (err) {
      handleZodError(ctx, err);
    }
  }

  @Post('/:id/revoke')
  @ApiOperation({ summary: 'Revoke a policy', tags: ['policies'] })
  async revoke(ctx: StreetContext): Promise<void> {
    const id = ctx.params['id'] ?? '';
    const policy = await this.service.revoke(id);
    ctx.json(policy);
  }

  @Post('/:id/suppliers')
  @ApiOperation({ summary: 'Add supplier to policy on-chain', tags: ['policies'] })
  async addSupplier(ctx: StreetContext): Promise<void> {
    try {
      const id = ctx.params['id'] ?? '';
      const data = ctx.body as Record<string, unknown> | null;
      const parsed = AddSupplierToPolicySchema.parse(data);

      // Load supplier wallet
      const supplierRepo = container.resolve(SupplierRepository);
      const supplier = await supplierRepo.findById(parsed.supplierId);
      if (!supplier) {
        ctx.json({ error: { code: 'NOT_FOUND', message: 'Supplier not found' } }, 404);
        return;
      }

      const result = await this.service.addSupplierToPolicy(id, supplier.walletAddress);
      ctx.json(result);
    } catch (err) {
      handleZodError(ctx, err);
    }
  }
}
