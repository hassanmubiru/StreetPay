import { Controller, Get, Post, Delete, ApiOperation, container } from 'streetjs';
import type { StreetContext } from 'streetjs';
import { SupplierService } from '../services/supplier.service.js';
import { SupplierRepository } from '../repositories/supplier.repository.js';
import { BusinessRepository } from '../repositories/business.repository.js';
import { AuditService } from '../services/audit.service.js';
import { handleZodError } from '../middleware/error-handler.js';

@Controller('/api/suppliers')
export class SupplierController {
  private get service(): SupplierService {
    return new SupplierService(
      container.resolve(SupplierRepository),
      container.resolve(BusinessRepository),
      container.resolve(AuditService),
    );
  }

  @Post('/')
  @ApiOperation({ summary: 'Create a supplier', tags: ['suppliers'] })
  async create(ctx: StreetContext): Promise<void> {
    try {
      const input = this.service.validate(ctx.body);
      const supplier = await this.service.create(input);
      ctx.json(supplier, 201);
    } catch (err) {
      handleZodError(ctx, err);
    }
  }

  @Get('/')
  @ApiOperation({ summary: 'List suppliers for a business', tags: ['suppliers'] })
  async list(ctx: StreetContext): Promise<void> {
    const businessId = ctx.query['businessId'];
    if (!businessId) {
      ctx.json({ error: { code: 'MISSING_PARAM', message: 'businessId query param required' } }, 400);
      return;
    }
    const suppliers = await this.service.findByBusiness(businessId);
    ctx.json({ suppliers });
  }

  @Delete('/:id')
  @ApiOperation({ summary: 'Deauthorize a supplier', tags: ['suppliers'] })
  async deauthorize(ctx: StreetContext): Promise<void> {
    const id = ctx.params['id'] ?? '';
    await this.service.deauthorize(id);
    ctx.send(204);
  }
}
