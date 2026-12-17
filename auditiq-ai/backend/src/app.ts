import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env';
import { errorHandler } from './middleware/errorHandler';
import { authenticate, requireOrganization } from './middleware/auth';

import authRoutes from './modules/auth.routes';
import orgAndUsersRoutes from './modules/orgAndUsers.routes';
import dashboardRoutes from './modules/dashboard.routes';
import auditsRoutes from './modules/audits.routes';
import risksRoutes from './modules/risks.routes';
import frameworksRoutes from './modules/frameworks.routes';
import controlsRoutes from './modules/controls.routes';
import evidenceRoutes from './modules/evidence.routes';
import findingsAndRemediationRoutes from './modules/findingsAndRemediation.routes';
import regulatoryRoutes from './modules/regulatory.routes';
import readinessRoutes from './modules/readiness.routes';
import aiRoutes from './modules/ai.routes';
import notificationsRoutes from './modules/notifications.routes';
import reportsRoutes from './modules/reports.routes';
import governanceRoutes from './modules/governance.routes';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: [env.frontendUrl, 'http://localhost:5173', 'http://127.0.0.1:5173'],
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.get('/health', (_req, res) => {
    res.json({
      service: 'AUDITIQ AI Backend',
      status: 'healthy',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/v1/auth', authRoutes);

  // All GRC workspace APIs strictly require an authenticated, verified, onboarded organization context
  app.use('/api/v1', authenticate, requireOrganization, orgAndUsersRoutes);
  app.use('/api/v1/dashboard', authenticate, requireOrganization, dashboardRoutes);
  app.use('/api/v1/audits', authenticate, requireOrganization, auditsRoutes);
  app.use('/api/v1/risks', authenticate, requireOrganization, risksRoutes);
  app.use('/api/v1/frameworks', authenticate, requireOrganization, frameworksRoutes);
  app.use('/api/v1/controls', authenticate, requireOrganization, controlsRoutes);
  app.use('/api/v1/evidence', authenticate, requireOrganization, evidenceRoutes);
  app.use('/api/v1', authenticate, requireOrganization, findingsAndRemediationRoutes);
  app.use('/api/v1/regulatory', authenticate, requireOrganization, regulatoryRoutes);
  app.use('/api/v1/readiness', authenticate, requireOrganization, readinessRoutes);
  app.use('/api/v1/ai', authenticate, requireOrganization, aiRoutes);
  app.use('/api/v1/notifications', authenticate, requireOrganization, notificationsRoutes);
  app.use('/api/v1/reports', authenticate, requireOrganization, reportsRoutes);
  app.use('/api/v1/governance', authenticate, requireOrganization, governanceRoutes);

  app.use(errorHandler);
  return app;
}
