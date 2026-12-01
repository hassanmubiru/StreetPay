import { Injectable, NotFoundException, ConflictException } from 'streetjs';
import type { Supplier } from '@streetpay/shared';
import { CreateSupplierSchema } from '@streetpay/shared';
import type { CreateSupplierInput } from '@streetpay/shared';
import { SupplierRepository } from '../repositories/supplier.repository.js';
import { BusinessRepository } from '../repositories/business.repository.js';
import { AuditService } from './audit.service.js';

@Injectable()
export class SupplierService {
  constructor(
    private readonly repo: SupplierRepository,
    private readonly businessRepo: BusinessRepository,
    private readonly audit: AuditService,
  ) {}

  async create(input: CreateSupplierInput): Promise<Supplier> {
    // Verify business exists
    const business = await this.businessRepo.findById(input.businessId);
    if (!business) throw new NotFoundException(`Business not found: ${input.businessId}`);

    // Check duplicate wallet
    const existing = await this.repo.findByWallet(input.businessId, input.walletAddress);
    if (existing) {
      throw new ConflictException(`Supplier wallet already registered: ${input.walletAddress}`);
    }

    const supplier: Supplier = {
      id: crypto.randomUUID(),
      businessId: input.businessId,
      name: input.name,
      walletAddress: input.walletAddress.toLowerCase(),
      authorized: true,
      createdAt: new Date(),
    };

    await this.repo.create(supplier);
    await this.audit.log({
      entityType: 'supplier',
      entityId: supplier.id,
      action: 'created',
      actor: business.walletAddress,
      metadata: { name: supplier.name, wallet: supplier.walletAddress },
    });

    return supplier;
  }

  async findByBusiness(businessId: string): Promise<Supplier[]> {
    return this.repo.findByBusiness(businessId);
  }

  async findById(id: string): Promise<Supplier> {
    const supplier = await this.repo.findById(id);
    if (!supplier) throw new NotFoundException(`Supplier not found: ${id}`);
    return supplier;
  }

  async deauthorize(id: string): Promise<void> {
    const supplier = await this.findById(id);
    await this.repo.deauthorize(id);
    await this.audit.log({
      entityType: 'supplier',
      entityId: id,
      action: 'deauthorized',
      actor: 'business_owner',
      metadata: { name: supplier.name },
    });
  }

  validate(input: unknown): CreateSupplierInput {
    return CreateSupplierSchema.parse(input);
  }
}
