import { Controller, Get, ApiOperation, container } from 'streetjs';
import type { StreetContext } from 'streetjs';
import { PgPool } from 'streetjs';

@Controller('/health')
export class HealthController {
  @Get('/')
  @ApiOperation({ summary: 'Health check', tags: ['system'] })
  async check(ctx: StreetContext): Promise<void> {
    ctx.json({
      status: 'ok',
      service: 'streetpay-api',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    });
  }

  @Get('/ready')
  @ApiOperation({ summary: 'Readiness check — verifies DB connection', tags: ['system'] })
  async ready(ctx: StreetContext): Promise<void> {
    try {
      const pool = container.resolve(PgPool);
      await pool.query('SELECT 1');
      ctx.json({ status: 'ready', database: 'connected' });
    } catch (err) {
      ctx.json({ status: 'not ready', database: 'disconnected', error: String(err) }, 503);
    }
  }
}
