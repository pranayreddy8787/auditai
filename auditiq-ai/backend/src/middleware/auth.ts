import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env';
import { User, OnboardingStatus } from '../models/User';
import { Role } from '../models/Role';
import { Permission, ROLE_PERMISSION_MATRIX, UserRoleName } from '../types/enums';

export interface AuthenticatedUser {
  userId: string;
  organizationId: string;
  email: string;
  name: string;
  role: UserRoleName;
  emailVerified: boolean;
  onboardingStatus: OnboardingStatus;
  permissions: string[];
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
}

export async function authenticate(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required. Bearer token missing.' });
      return;
    }

    const token = authHeader.slice(7);
    const decoded = jwt.verify(token, env.jwtAccessSecret) as {
      sub: string;
      orgId?: string | null;
      role: UserRoleName;
    };

    const user = await User.findById(decoded.sub);
    if (!user) {
      res.status(401).json({ error: 'User account no longer exists.' });
      return;
    }
    if (user.status !== 'Active') {
      res.status(401).json({ error: `Account status is '${user.status}'. Access denied.` });
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({ error: 'Email verification required before accessing workspace.' });
      return;
    }

    const userOrgId = user.organizationId ? String(user.organizationId) : '';
    const tokenOrgId = decoded.orgId ? String(decoded.orgId) : '';
    if (userOrgId && tokenOrgId && userOrgId !== tokenOrgId) {
      res.status(403).json({ error: 'Organization tenant mismatch.' });
      return;
    }

    let permissions: string[] = [];
    if (userOrgId) {
      permissions = ROLE_PERMISSION_MATRIX[user.role] || [];
      if (user.roleId) {
        const roleDoc = await Role.findOne({ _id: user.roleId, organizationId: user.organizationId });
        if (roleDoc && roleDoc.permissions?.length) {
          permissions = roleDoc.permissions;
        }
      }
    }

    req.user = {
      userId: String(user._id),
      organizationId: userOrgId,
      email: user.email,
      name: user.name,
      role: user.role,
      emailVerified: user.emailVerified,
      onboardingStatus: user.onboardingStatus,
      permissions,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired access token.' });
  }
}

export function requireOrganization(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!req.user.organizationId || req.user.onboardingStatus !== 'Completed') {
    res.status(403).json({
      error: 'Organization onboarding must be completed before accessing workspace resources.',
      code: 'ONBOARDING_REQUIRED',
    });
    return;
  }
  next();
}

export function requirePermission(permission: Permission) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.organizationId || req.user.onboardingStatus !== 'Completed') {
      res.status(403).json({
        error: 'Organization onboarding must be completed before accessing workspace resources.',
        code: 'ONBOARDING_REQUIRED',
      });
      return;
    }
    if (req.user.role === 'Super Admin' || req.user.permissions.includes(permission)) {
      next();
      return;
    }
    res.status(403).json({
      error: `Access denied. Required permission '${permission}' is not granted to role '${req.user.role}'.`,
    });
  };
}

export function requireAnyRole(roles: UserRoleName[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (roles.includes(req.user.role)) {
      next();
      return;
    }
    res.status(403).json({ error: `Access denied for role '${req.user.role}'.` });
  };
}

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.nodeEnv === 'test' ? 500 : 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again later.' },
});

export const aiRateLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 80,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'AI rate limit exceeded. Please wait before issuing more AI requests.' },
});
