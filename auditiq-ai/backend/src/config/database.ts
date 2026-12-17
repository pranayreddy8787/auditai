import mongoose from 'mongoose';
import path from 'path';
import fs from 'fs';
import { env } from './env';

let memoryServer: { stop: () => Promise<boolean | void>; getUri: () => string } | null = null;

export async function connectDatabase(): Promise<{ mode: 'atlas_or_local' | 'in_memory'; uri: string }> {
  if (env.mongodbUri && !env.useInMemoryDb) {
    await mongoose.connect(env.mongodbUri);
    return { mode: 'atlas_or_local', uri: env.mongodbUri };
  }

  try {
    if (env.mongodbUri) {
      await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 2500 });
      return { mode: 'atlas_or_local', uri: env.mongodbUri };
    }
  } catch {
    // Fall through to embedded MongoDB server for zero-config local development
  }

  const { MongoMemoryServer } = await import('mongodb-memory-server');
  if (env.nodeEnv === 'test') {
    const srv = await MongoMemoryServer.create();
    memoryServer = srv;
    const uri = srv.getUri();
    await mongoose.connect(uri);
    return { mode: 'in_memory', uri };
  }

  const dbPath = path.resolve(process.cwd(), '.auditiq-local-db');
  if (!fs.existsSync(dbPath)) {
    fs.mkdirSync(dbPath, { recursive: true });
  }

  const srv = await MongoMemoryServer.create({
    instance: {
      dbPath,
      storageEngine: 'wiredTiger',
    },
  });
  memoryServer = srv;
  const uri = srv.getUri();
  await mongoose.connect(uri);
  return { mode: 'in_memory', uri };
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
