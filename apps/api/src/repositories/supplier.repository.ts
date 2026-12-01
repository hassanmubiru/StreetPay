import { Injectable } from 'streetjs';
import type { Supplier } from '@streetpay/shared';
import { resolvePool, toCamel, type Row } from './base.repository.js';

function rowToSupplier(row: Row): Supplier {
  const c = toCamel(row);
  return {
    id: String(c['id']),
    businessId: String(c['businessId']),
    name: String(c['name']),
    walletAddress: String(c['walletAddress']),
    authorized: Boolean(c['authorized']),
    createdAt: new Date(String(c['createdAt'])),
  };
}

@Injectable()
export class SupplierRepository {
  async create(supplier: Supplier): Promise<void> {
    const pool = resolvePool();
    await pool.query(
      `INSERT INTO suppliers (id, business_id, name, wallet_address, authorized, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [supplier.id, supplier.businessId, supplier.name, supplier.walletAddress, supplier.authorized, supplier.createdAt.toISOString()],
    );
  }

  async findById(id: string): Promise<Supplier | null> {
    const pool = resolvePool();
    const result = await pool.query('SELECT * FROM suppliers WHERE id = $1', [id]);
    const row = result.rows[0] as Row | undefined;
    return row ? rowToSupplier(row) : null;
  }

  async findByBusiness(businessId: string): Promise<Supplier[]> {
    const pool = resolvePool();
    const result = await pool.query(
      'SELECT * FROM suppliers WHERE business_id = $1 ORDER BY created_at DESC',
      [businessId],
    );
    return (result.rows as Row[]).map(rowToSupplier);
  }

  async findAuthorizedByBusiness(businessId: string): Promise<Supplier[]> {
    const pool = resolvePool();
    const result = await pool.query(
      'SELECT * FROM suppliers WHERE business_id = $1 AND authorized = TRUE ORDER BY created_at DESC',
      [businessId],
    );
    return (result.rows as Row[]).map(rowToSupplier);
  }

  async deauthorize(id: string): Promise<void> {
    const pool = resolvePool();
    await pool.query('UPDATE suppliers SET authorized = FALSE WHERE id = $1', [id]);
  }

  async findByWallet(businessId: string, walletAddress: string): Promise<Supplier | null> {
    const pool = resolvePool();
    const result = await pool.query(
      'SELECT * FROM suppliers WHERE business_id = $1 AND LOWER(wallet_address) = LOWER($2)',
      [businessId, walletAddress],
    );
    const row = result.rows[0] as Row | undefined;
    return row ? rowToSupplier(row) : null;
  }
}
