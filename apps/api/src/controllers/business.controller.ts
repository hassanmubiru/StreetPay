import { Controller, Get, Post, ApiOperation, container } from 'streetjs';
import type { StreetContext } from 'streetjs';
import { BusinessService } from '../services/business.service.js';
import { BusinessRepository } from '../repositories/business.repository.js';
import { AuditService } from '../services/audit.service.js';
import { handleZodError } from '../middleware/error-handler.js';

@Controller('/api/businesses')
export class BusinessController {
  private get service(): BusinessService {
    return new BusinessService(
      container.resolve(BusinessRepository),
      container.resolve(AuditService),
    );
  }

  @Post('/')
  @ApiOperation({ summary: 'Register a business', tags: ['businesses'] })
  async create(ctx: StreetContext): Promise<void> {
    try {
      const input = this.service.validate(ctx.body);
      const business = await this.service.create(input);
      ctx.json(business, 201);
    } catch (err) {
      handleZodError(ctx, err);
    }
  }

  @Get('/:id')
  @ApiOperation({ summary: 'Get business by ID', tags: ['businesses'] })
  async findById(ctx: StreetContext): Promise<void> {
    const id = ctx.params['id'] ?? '';
    const business = await this.service.findById(id);
    ctx.json(business);
  }
}
