import { Injectable } from 'streetjs';
import type { Business } from '@streetpay/shared';
import { resolvePool, toCamel, type Row } from './base.repository.js';

function rowToBusiness(row: Row): Business {
  const c = toCamel(row);
  return {
    id: String(c['id']),
    walletAddress: String(c['walletAddress']),
    name: String(c['name']),
    createdAt: new Date(String(c['createdAt'])),
  };
}

@Injectable()
export class BusinessRepository {
  async create(business: Business): Promise<void> {
    const pool = resolvePool();
    await pool.query(
      `INSERT INTO businesses (id, wallet_address, name, created_at)
       VALUES ($1, $2, $3, $4)`,
      [business.id, business.walletAddress, business.name, business.createdAt.toISOString()],
    );
  }

  async findById(id: string): Promise<Business | null> {
    const pool = resolvePool();
    const result = await pool.query('SELECT * FROM businesses WHERE id = $1', [id]);
    const row = result.rows[0] as Row | undefined;
    return row ? rowToBusiness(row) : null;
  }

  async findByWallet(walletAddress: string): Promise<Business | null> {
    const pool = resolvePool();
    const result = await pool.query(
      'SELECT * FROM businesses WHERE LOWER(wallet_address) = LOWER($1)',
      [walletAddress],
    );
    const row = result.rows[0] as Row | undefined;
    return row ? rowToBusiness(row) : null;
  }
}
