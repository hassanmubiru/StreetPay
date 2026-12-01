import { Injectable, ConflictException, NotFoundException } from 'streetjs';
import type { Business } from '@streetpay/shared';
import { CreateBusinessSchema } from '@streetpay/shared';
import type { CreateBusinessInput } from '@streetpay/shared';
import { BusinessRepository } from '../repositories/business.repository.js';
import { AuditService } from './audit.service.js';

@Injectable()
export class BusinessService {
  constructor(
    private readonly repo: BusinessRepository,
    private readonly audit: AuditService,
  ) {}

  async create(input: CreateBusinessInput): Promise<Business> {
    // Check wallet not already registered
    const existing = await this.repo.findByWallet(input.walletAddress);
    if (existing) {
      throw new ConflictException(`Wallet address already registered: ${input.walletAddress}`);
    }

    const business: Business = {
      id: crypto.randomUUID(),
      walletAddress: input.walletAddress.toLowerCase(),
      name: input.name,
      createdAt: new Date(),
    };

    await this.repo.create(business);
    await this.audit.log({
      entityType: 'business',
      entityId: business.id,
      action: 'created',
      actor: business.walletAddress,
      metadata: { name: business.name },
    });

    return business;
  }

  async findById(id: string): Promise<Business> {
    const business = await this.repo.findById(id);
    if (!business) throw new NotFoundException(`Business not found: ${id}`);
    return business;
  }

  async findByWallet(walletAddress: string): Promise<Business | null> {
    return this.repo.findByWallet(walletAddress);
  }

  validate(input: unknown): CreateBusinessInput {
    return CreateBusinessSchema.parse(input);
  }
}
