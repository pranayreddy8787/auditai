import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 5000),
  mongodbUri: process.env.MONGODB_URI || '',
  useInMemoryDb: process.env.USE_IN_MEMORY_DB === 'true' || !process.env.MONGODB_URI,
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  jwtAccessSecret:
    process.env.JWT_ACCESS_SECRET || 'auditiq-dev-access-secret-change-in-production-32chars',
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET || 'auditiq-dev-refresh-secret-change-in-production-32chars',
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  jwtRefreshRememberExpiresIn: process.env.JWT_REFRESH_REMEMBER_EXPIRES_IN || '30d',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  googleRedirectUri:
    process.env.GOOGLE_REDIRECT_URI || 'http://localhost:5000/api/v1/auth/google/callback',
  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpSecure: process.env.SMTP_SECURE === 'true',
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  smtpFrom: process.env.SMTP_FROM || 'AUDITIQ AI <no-reply@auditiq.ai>',
  aiEngineUrl: (() => {
    const raw = process.env.AI_ENGINE_URL || 'http://127.0.0.1:8000';
    return raw.startsWith('http://') || raw.startsWith('https://') ? raw : `http://${raw}`;
  })(),
  aiEngineSharedSecret:
    process.env.AI_ENGINE_SHARED_SECRET || 'auditiq-internal-ai-bridge-secret',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  maxUploadSizeMb: Number(process.env.MAX_UPLOAD_SIZE_MB || 25),
  uploadDir: path.resolve(process.cwd(), process.env.UPLOAD_DIR || './uploads'),
};
