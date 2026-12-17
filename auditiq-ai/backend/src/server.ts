import { createApp } from './app';
import { connectDatabase } from './config/database';
import { env } from './config/env';

async function bootstrap() {
  const dbInfo = await connectDatabase();
  console.log(`[AUDITIQ DB] Connected (${dbInfo.mode})`);

  // Optional dev-only seeding when explicitly requested via AUTO_SEED_DEMO=true
  if (env.nodeEnv !== 'production' && process.env.AUTO_SEED_DEMO === 'true') {
    const { Organization } = await import('./models');
    const { seedVertexDemoData } = await import('./scripts/seed');
    const orgCount = await Organization.countDocuments();
    if (orgCount === 0) {
      console.log('[AUDITIQ SEED] AUTO_SEED_DEMO=true -> Seeding development test dataset...');
      await seedVertexDemoData();
    }
  }

  const app = createApp();
  app.listen(env.port, () => {
    console.log(`[AUDITIQ API] Listening on http://localhost:${env.port}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start AUDITIQ Backend:', err);
  process.exit(1);
});
