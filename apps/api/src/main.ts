// apps/api/src/main.ts
// StreetPay Agent — StreetJS API entry point.
import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  streetApp,
  container,
  securityHeaders,
  corsMiddleware,
  xssMiddleware,
  telemetryMiddleware,
  TelemetryTracker,
  RateLimiter,
  PgPool,
  JwtService,
  SessionManager,
  HealthCheckRegistry,
  registerHealthRoutes,
  MetricsRegistry,
  registerMetricsRoute,
} from 'streetjs';

// ── Minimal .env loader (no dependency) ─────────────────────────────────────
// Loads KEY=VALUE lines; does not override existing env vars.
function loadEnvFile(path: string): void {
  if (!existsSync(path)) return;
  const content = readFileSync(path, 'utf-8');
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    if (key && !(key in process.env)) {
      process.env[key] = value;
    }
  }
}
loadEnvFile(resolve(process.cwd(), '.env'));

import { createAevumProvider } from '@streetpay/blockchain';
import { Tusd8Token } from '@streetpay/blockchain';
import { PaymentVaultClient } from '@streetpay/blockchain';
import { TransactionMonitor } from '@streetpay/blockchain';
import { loadAgentWallet } from '@streetpay/blockchain';

// Controllers
import { HealthController } from './controllers/health.controller.js';
import { WalletController } from './controllers/wallet.controller.js';
import { BusinessController } from './controllers/business.controller.js';
import { SupplierController } from './controllers/supplier.controller.js';
import { PolicyController } from './controllers/policy.controller.js';
import { PaymentController } from './controllers/payment.controller.js';
import { TransactionController } from './controllers/transaction.controller.js';

// Services (registered in DI)
import { AuditService } from './services/audit.service.js';
import { BlockchainService } from './services/blockchain.service.js';

async function bootstrap(): Promise<void> {
  // ── Configuration ─────────────────────────────────────────────────────────
  const port = parseInt(process.env['PORT'] ?? '3000', 10);
  const host = process.env['HOST'] ?? '0.0.0.0';
  const isProd = (process.env['NODE_ENV'] ?? 'development') === 'production';

  // ── Secrets ───────────────────────────────────────────────────────────────
  const resolveSecret = (name: string, bytes: number): string => {
    const provided = process.env[name];
    if (provided && provided.length > 0) return provided;
    if (isProd) {
      throw new Error(`${name} must be set in production.`);
    }
    console.warn(`[streetpay] ${name} not set — generating ephemeral dev key`);
    return randomBytes(bytes).toString('hex');
  };

  const jwtSecret = resolveSecret('JWT_SECRET', 24);
  const sessionKey = resolveSecret('SESSION_KEY', 32);

  // ── CORS ──────────────────────────────────────────────────────────────────
  const corsOrigins = (process.env['CORS_ORIGINS'] ?? '')
    .split(',').map(o => o.trim()).filter(o => o.length > 0);
  if (corsOrigins.length === 0) {
    if (isProd) throw new Error('CORS_ORIGINS must be set in production.');
    console.warn('[streetpay] CORS_ORIGINS not set — allowing all origins (dev only)');
    corsOrigins.push('*');
  }

  // ── Database ──────────────────────────────────────────────────────────────
  const databaseUrl = process.env['DATABASE_URL'];
  if (!databaseUrl) {
    if (isProd) throw new Error('DATABASE_URL must be set in production.');
    console.warn('[streetpay] DATABASE_URL not set — API will start but DB operations will fail');
  }

  let pool: PgPool | null = null;
  if (databaseUrl) {
    // Parse postgres://user:password@host:port/database
    const url = new URL(databaseUrl);
    pool = new PgPool({
      host: url.hostname,
      port: url.port ? parseInt(url.port, 10) : 5432,
      user: url.username,
      password: url.password,
      database: url.pathname.slice(1),
      maxConnections: 10,
    });
    container.register(PgPool, pool);
    console.log('[streetpay] Database pool created');
  }

  // ── Blockchain ────────────────────────────────────────────────────────────
  const rpcUrl = process.env['AEVUM_RPC_URL'];
  const provider = createAevumProvider(rpcUrl);
  const tusd8 = new Tusd8Token(provider);
  const monitor = new TransactionMonitor();

  container.register(TransactionMonitor, monitor);
  container.register(Tusd8Token, tusd8);

  const contractAddress = process.env['VAULT_CONTRACT_ADDRESS'];
  if (contractAddress) {
    // If agent key is provided, create a signer-based vault client
    const agentKey = process.env['AGENT_PRIVATE_KEY'];
    if (agentKey) {
      const agentWallet = loadAgentWallet(agentKey, provider);
      const vaultClient = new PaymentVaultClient(contractAddress, agentWallet);
      container.register(PaymentVaultClient, vaultClient);
      console.log('[streetpay] PaymentVaultClient registered with agent signer');
    } else {
      // Read-only vault client
      const vaultClient = new PaymentVaultClient(contractAddress, provider);
      container.register(PaymentVaultClient, vaultClient);
      console.warn('[streetpay] AGENT_PRIVATE_KEY not set — vault client is read-only');
    }
  } else {
    console.warn('[streetpay] VAULT_CONTRACT_ADDRESS not set — contract calls will fail');
  }

  // ── Services ──────────────────────────────────────────────────────────────
  const telemetry = new TelemetryTracker(60_000);
  container.register(TelemetryTracker, telemetry);
  container.register(JwtService, new JwtService(jwtSecret));
  container.register(SessionManager, new SessionManager(sessionKey));

  // Register domain services
  const auditService = new AuditService();
  container.register(AuditService, auditService);
  const blockchainService = new BlockchainService();
  container.register(BlockchainService, blockchainService);

  // ── HTTP Server ───────────────────────────────────────────────────────────
  const rateLimiter = new RateLimiter({ windowMs: 60_000, maxRequests: 300 });

  const app = streetApp({
    port,
    host,
    uploadsDir: process.env['UPLOADS_DIR'] ?? './uploads',
    requestTimeoutMs: 30_000,
    maxBodyBytes: 2_097_152, // 2MB
  });

  // ── Health + Metrics ──────────────────────────────────────────────────────
  const healthRegistry = new HealthCheckRegistry();
  if (pool) {
    healthRegistry.addCheck(
      'postgres',
      async () => {
        try {
          await pool!.query('SELECT 1');
          return { status: 'up' as const };
        } catch (err) {
          return { status: 'down' as const, details: { reason: String(err) } };
        }
      },
      { type: 'readiness' },
    );
  }
  registerHealthRoutes(app, healthRegistry);

  const metricsRegistry = new MetricsRegistry();
  registerMetricsRoute(app, metricsRegistry);

  // ── Middleware ────────────────────────────────────────────────────────────
  app.use(securityHeaders);
  app.use(corsMiddleware(corsOrigins));
  app.use(xssMiddleware);
  app.use(telemetryMiddleware(telemetry));
  app.use(rateLimiter.middleware());

  // ── Controllers ───────────────────────────────────────────────────────────
  app.registerController(HealthController);
  app.registerController(WalletController);
  app.registerController(BusinessController);
  app.registerController(SupplierController);
  app.registerController(PolicyController);
  app.registerController(PaymentController);
  app.registerController(TransactionController);

  // ── OpenAPI ───────────────────────────────────────────────────────────────
  const openApiSpec = app.openApiSpec();
  app.use(async (ctx, next) => {
    if (ctx.path === '/openapi.json' && ctx.method === 'GET') {
      ctx.json(openApiSpec);
      return;
    }
    await next();
  });

  // ── Start ─────────────────────────────────────────────────────────────────
  await app.listen(port, host);
  console.log(`[streetpay] StreetPay API running on http://${host}:${port}`);

  // ── Graceful Shutdown ─────────────────────────────────────────────────────
  const shutdown = async (signal: string): Promise<void> => {
    console.log(`[streetpay] ${signal} received — shutting down`);
    try {
      await app.close();
      if (pool) await pool.close();
      telemetry.destroy();
      rateLimiter.destroy();
    } catch (err) {
      console.error('[streetpay] Shutdown error:', err);
    }
    process.exit(0);
  };

  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  console.error('[streetpay] Fatal startup error:', err);
  process.exit(1);
});
