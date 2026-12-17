import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { z } from 'zod';
import { OAuth2Client } from 'google-auth-library';
import { env } from '../config/env';
import { Invitation, Organization, Role, User } from '../models';
import { IUser } from '../models/User';
import { ROLE_PERMISSION_MATRIX, USER_ROLES } from '../types/enums';
import { authenticate, AuthRequest, authRateLimiter } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { recordActivityLog } from '../utils/auditLogger';
import { sha256String } from '../utils/security';
import {
  sendPasswordResetEmail,
  sendVerificationEmail,
} from '../services/email.service';

const router = Router();

const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long.')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter.')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter.')
  .regex(/[0-9]/, 'Password must contain at least one number.')
  .regex(/[^A-Za-z0-9]/, 'Password must contain at least one special character.');

const loginSchema = z.object({
  email: z.string().email('Please enter a valid work email address.'),
  password: z.string().min(1, 'Password is required.'),
  rememberMe: z.boolean().optional().default(false),
});

const signupSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required.').max(100),
    email: z.string().trim().email('Please enter a valid work email address.'),
    organizationName: z.string().trim().min(2, 'Organization name is required.').max(120),
    password: strongPasswordSchema,
    confirmPassword: z.string(),
    acceptTerms: z.literal(true, {
      errorMap: () => ({ message: 'You must accept the Terms and Privacy Policy.' }),
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export interface VerifiedGoogleProfile {
  googleId: string;
  email: string;
  name: string;
  emailVerified: boolean;
}

type GoogleTokenVerifier = (idToken: string) => Promise<VerifiedGoogleProfile>;

const defaultGoogleVerifier: GoogleTokenVerifier = async (idToken: string) => {
  if (!env.googleClientId) {
    throw new AppError(
      'Google OAuth is not configured on the server. Set GOOGLE_CLIENT_ID in environment settings.',
      503
    );
  }
  const client = new OAuth2Client(env.googleClientId);
  const ticket = await client.verifyIdToken({
    idToken,
    audience: env.googleClientId,
  });
  const payload = ticket.getPayload();
  if (!payload || !payload.email || !payload.sub) {
    throw new AppError('Invalid Google authentication token payload.', 401);
  }
  return {
    googleId: payload.sub,
    email: payload.email.toLowerCase(),
    name: payload.name || payload.email.split('@')[0],
    emailVerified: Boolean(payload.email_verified),
  };
};

let activeGoogleVerifier: GoogleTokenVerifier = defaultGoogleVerifier;

export function setGoogleTokenVerifierForTest(verifier: GoogleTokenVerifier | null): void {
  if (env.nodeEnv !== 'test') {
    throw new Error('Test verifier override is only permitted in NODE_ENV=test.');
  }
  activeGoogleVerifier = verifier || defaultGoogleVerifier;
}

// Short-lived one-time OAuth code store (for redirect callback exchange)
const oauthExchangeCodes = new Map<
  string,
  { userId: string; rememberMe: boolean; expiresAt: number }
>();

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function issueTokens(userId: string, orgId: string | null | undefined, role: string, rememberMe = false) {
  const accessToken = jwt.sign(
    { sub: userId, orgId: orgId || null, role },
    env.jwtAccessSecret,
    { expiresIn: env.jwtAccessExpiresIn as jwt.SignOptions['expiresIn'] }
  );
  const refreshExpiry = rememberMe ? env.jwtRefreshRememberExpiresIn : env.jwtRefreshExpiresIn;
  const refreshToken = jwt.sign(
    { sub: userId, orgId: orgId || null, type: 'refresh', rememberMe },
    env.jwtRefreshSecret,
    { expiresIn: refreshExpiry as jwt.SignOptions['expiresIn'] }
  );
  const refreshTtlMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  return { accessToken, refreshToken, refreshTtlMs };
}

function setAuthCookies(res: Response, refreshToken: string, maxAgeMs: number): string {
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const isProd = env.nodeEnv === 'production';
  const sameSiteMode: 'none' | 'lax' =
    isProd && env.frontendUrl.startsWith('https://') ? 'none' : 'lax';

  res.cookie('auditiq_refresh_token', refreshToken, {
    httpOnly: true,
    sameSite: sameSiteMode,
    secure: isProd,
    maxAge: maxAgeMs,
    path: '/api/v1/auth',
  });
  res.cookie('auditiq_csrf_token', csrfToken, {
    httpOnly: false,
    sameSite: sameSiteMode,
    secure: isProd,
    maxAge: maxAgeMs,
    path: '/',
  });
  return csrfToken;
}

function clearAuthCookies(res: Response): void {
  const isProd = env.nodeEnv === 'production';
  const sameSiteMode: 'none' | 'lax' =
    isProd && env.frontendUrl.startsWith('https://') ? 'none' : 'lax';
  res.clearCookie('auditiq_refresh_token', {
    path: '/api/v1/auth',
    sameSite: sameSiteMode,
    secure: isProd,
  });
  res.clearCookie('auditiq_csrf_token', {
    path: '/',
    sameSite: sameSiteMode,
    secure: isProd,
  });
}

async function buildUserSessionResponse(user: IUser) {
  const org = user.organizationId ? await Organization.findById(user.organizationId) : null;
  let permissions: string[] = [];
  if (user.organizationId) {
    const roleDoc = user.roleId ? await Role.findById(user.roleId) : null;
    permissions = roleDoc?.permissions || ROLE_PERMISSION_MATRIX[user.role] || [];
  }

  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    department: user.department,
    jobTitle: user.jobTitle,
    organizationId: org?._id || null,
    organizationName: org?.name || null,
    requestedOrganizationName: user.requestedOrganizationName || null,
    emailVerified: user.emailVerified,
    onboardingStatus: user.onboardingStatus,
    authProviders: user.authProviders,
    permissions,
  };
}

async function provisionRolesForOrganization(orgId: any) {
  return Promise.all(
    USER_ROLES.map((roleName) =>
      Role.create({
        organizationId: orgId,
        name: roleName,
        description: `${roleName} enterprise role`,
        permissions: ROLE_PERMISSION_MATRIX[roleName],
        isSystemRole: true,
      })
    )
  );
}

async function handleVerifiedGoogleProfile(profile: VerifiedGoogleProfile) {
  if (!profile.emailVerified) {
    throw new AppError('Google account email is not verified.', 403);
  }

  let user = await User.findOne({
    $or: [{ googleId: profile.googleId }, { email: profile.email }],
  }).select('+refreshTokenHash');

  if (user) {
    if (user.status === 'Inactive' || user.status === 'Locked') {
      throw new AppError(`Account status is '${user.status}'. Contact your administrator.`, 403);
    }
    if (user.lockUntil && user.lockUntil > new Date()) {
      throw new AppError('Account is temporarily locked due to repeated failed attempts.', 423);
    }

    // Secure account linking: only bind googleId if verified email matches and not bound to a different Google sub
    if (user.googleId && user.googleId !== profile.googleId) {
      throw new AppError('This email is already linked to a different Google identity.', 409);
    }
    if (!user.googleId) {
      user.googleId = profile.googleId;
    }
    if (!user.authProviders.includes('google')) {
      user.authProviders.push('google');
    }
    if (!user.emailVerified) {
      user.emailVerified = true;
      user.emailVerificationTokenHash = null;
      user.emailVerificationExpires = null;
      if (user.status === 'Pending Verification') {
        user.status = 'Active';
      }
      if (user.onboardingStatus === 'Pending Verification') {
        user.onboardingStatus = user.organizationId ? 'Completed' : 'Pending Organization';
      }
    }
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    await user.save();
    return { user, isNewUser: false };
  }

  // New Google user: check for a valid pending invitation matching this verified email
  const pendingInvite = await Invitation.findOne({
    email: profile.email,
    status: 'Pending',
    expiresAt: { $gt: new Date() },
  });

  if (pendingInvite) {
    const roleDoc = await Role.findOne({
      organizationId: pendingInvite.organizationId,
      name: pendingInvite.role,
    });
    user = await User.create({
      organizationId: pendingInvite.organizationId,
      name: profile.name,
      email: profile.email,
      googleId: profile.googleId,
      authProviders: ['google'],
      emailVerified: true,
      role: pendingInvite.role,
      roleId: roleDoc?._id,
      status: 'Active',
      onboardingStatus: 'Completed',
    });
    pendingInvite.status = 'Accepted';
    pendingInvite.acceptedAt = new Date();
    pendingInvite.acceptedBy = user._id as any;
    await pendingInvite.save();
    return { user, isNewUser: true };
  }

  // Otherwise start organization onboarding with least-privilege default role (never Super Admin)
  user = await User.create({
    organizationId: null,
    name: profile.name,
    email: profile.email,
    googleId: profile.googleId,
    authProviders: ['google'],
    emailVerified: true,
    role: 'Control Owner',
    status: 'Active',
    onboardingStatus: 'Pending Organization',
  });

  return { user, isNewUser: true };
}

// 1. Standard Email/Password Login with Lockout & Email Verification Check
router.post(
  '/login',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const body = loginSchema.parse(req.body);
    const email = body.email.toLowerCase();
    const user = await User.findOne({ email }).select('+passwordHash +refreshTokenHash');

    if (!user) {
      throw new AppError('Invalid email or password.', 401);
    }

    if (user.lockUntil && user.lockUntil > new Date()) {
      const minutesLeft = Math.ceil((user.lockUntil.getTime() - Date.now()) / 60000);
      throw new AppError(
        `Account temporarily locked due to repeated failed login attempts. Try again in ${minutesLeft} minute(s).`,
        423
      );
    }

    if (user.status === 'Inactive' || user.status === 'Locked') {
      throw new AppError(`Account status is '${user.status}'. Contact your organization administrator.`, 403);
    }

    if (!user.passwordHash) {
      throw new AppError(
        'This account uses Google Sign-In. Please choose "Continue with Google" or reset your password.',
        401
      );
    }

    const matches = await bcrypt.compare(body.password, user.passwordHash);
    if (!matches) {
      user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
      if (user.failedLoginAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
        user.lockUntil = new Date(Date.now() + LOCKOUT_DURATION_MS);
        if (user.organizationId) {
          await recordActivityLog({
            organizationId: user.organizationId,
            actorId: user._id,
            actorName: user.name,
            actorRole: user.role,
            action: 'AUTH_ACCOUNT_LOCKED',
            entityType: 'User',
            entityId: String(user._id),
            details: `Account ${user.email} temporarily locked after ${MAX_FAILED_LOGIN_ATTEMPTS} failed login attempts.`,
            ipAddress: req.ip,
          });
        }
      }
      await user.save();
      throw new AppError('Invalid email or password.', 401);
    }

    if (!user.emailVerified || user.status === 'Pending Verification') {
      throw new AppError(
        'Please verify your email address before signing in. Check your inbox or request a new verification link.',
        403
      );
    }

    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    const tokens = issueTokens(
      String(user._id),
      user.organizationId ? String(user.organizationId) : null,
      user.role,
      body.rememberMe
    );
    user.refreshTokenHash = sha256String(tokens.refreshToken);
    user.refreshTokenExpires = new Date(Date.now() + tokens.refreshTtlMs);
    user.lastLoginAt = new Date();
    await user.save();

    const csrfToken = setAuthCookies(res, tokens.refreshToken, tokens.refreshTtlMs);

    if (user.organizationId) {
      await recordActivityLog({
        organizationId: user.organizationId,
        actorId: user._id,
        actorName: user.name,
        actorRole: user.role,
        action: 'AUTH_LOGIN',
        entityType: 'User',
        entityId: String(user._id),
        details: `User ${user.email} signed in.`,
        ipAddress: req.ip,
      });
    }

    const userPayload = await buildUserSessionResponse(user);
    res.json({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      csrfToken,
      user: userPayload,
    });
  })
);

// 2. Public Signup (Hashes password, assigns default non-admin role, sends verification email)
router.post(
  '/signup',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const body = signupSchema.parse(req.body);
    const email = body.email.toLowerCase();

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      throw new AppError('An account with this work email already exists.', 409);
    }

    const passwordHash = await bcrypt.hash(body.password, 12);
    const verificationToken = crypto.randomBytes(32).toString('hex');
    const verificationTokenHash = sha256String(verificationToken);

    // Check if there is a pending invitation for this email
    const pendingInvite = await Invitation.findOne({
      email,
      status: 'Pending',
      expiresAt: { $gt: new Date() },
    });

    let linkedOrgId: any = null;
    let assignedRole: IUser['role'] = 'Control Owner'; // Least-privilege default; never Super Admin on signup
    let roleId: any = undefined;

    if (pendingInvite) {
      linkedOrgId = pendingInvite.organizationId;
      assignedRole = pendingInvite.role;
      const roleDoc = await Role.findOne({
        organizationId: linkedOrgId,
        name: assignedRole,
      });
      roleId = roleDoc?._id;
    }

    const user = await User.create({
      organizationId: linkedOrgId,
      requestedOrganizationName: body.organizationName,
      name: body.fullName,
      email,
      passwordHash,
      authProviders: ['local'],
      emailVerified: false,
      emailVerificationTokenHash: verificationTokenHash,
      emailVerificationExpires: new Date(Date.now() + 24 * 60 * 60 * 1000),
      role: assignedRole,
      roleId,
      status: 'Pending Verification',
      onboardingStatus: 'Pending Verification',
    });

    await sendVerificationEmail({
      to: user.email,
      name: user.name,
      token: verificationToken,
    });

    res.status(201).json({
      message:
        'Account created. Please check your email and verify your address before signing in.',
      requiresEmailVerification: true,
      email: user.email,
    });
  })
);

// 3. Email Verification
async function verifyEmailTokenHandler(req: Request, res: Response) {
  const token = String(req.body?.token || req.query?.token || '').trim();
  const email = String(req.body?.email || req.query?.email || '').trim().toLowerCase();

  if (!token || !email) {
    throw new AppError('Verification token and email are required.', 400);
  }

  const user = await User.findOne({ email }).select(
    '+emailVerificationTokenHash +emailVerificationExpires'
  );

  if (
    !user ||
    !user.emailVerificationTokenHash ||
    !user.emailVerificationExpires ||
    user.emailVerificationExpires < new Date() ||
    user.emailVerificationTokenHash !== sha256String(token)
  ) {
    throw new AppError('Invalid or expired email verification link.', 400);
  }

  user.emailVerified = true;
  user.emailVerificationTokenHash = null;
  user.emailVerificationExpires = null;
  user.status = 'Active';

  // If user had a pending invitation, finalize it now
  const pendingInvite = await Invitation.findOne({
    email: user.email,
    status: 'Pending',
    expiresAt: { $gt: new Date() },
  });
  if (pendingInvite) {
    const roleDoc = await Role.findOne({
      organizationId: pendingInvite.organizationId,
      name: pendingInvite.role,
    });
    user.organizationId = pendingInvite.organizationId;
    user.role = pendingInvite.role;
    user.roleId = roleDoc?._id;
    pendingInvite.status = 'Accepted';
    pendingInvite.acceptedAt = new Date();
    pendingInvite.acceptedBy = user._id as any;
    await pendingInvite.save();
  }

  user.onboardingStatus = user.organizationId ? 'Completed' : 'Pending Organization';

  const tokens = issueTokens(
    String(user._id),
    user.organizationId ? String(user.organizationId) : null,
    user.role,
    false
  );
  user.refreshTokenHash = sha256String(tokens.refreshToken);
  user.refreshTokenExpires = new Date(Date.now() + tokens.refreshTtlMs);
  user.lastLoginAt = new Date();
  await user.save();

  const csrfToken = setAuthCookies(res, tokens.refreshToken, tokens.refreshTtlMs);
  const userPayload = await buildUserSessionResponse(user);

  res.json({
    message: 'Email verified successfully. Your account is now active.',
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    csrfToken,
    user: userPayload,
  });
}

router.post('/verify-email', authRateLimiter, asyncHandler(verifyEmailTokenHandler));
router.get('/verify-email', authRateLimiter, asyncHandler(verifyEmailTokenHandler));

router.post(
  '/resend-verification',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const { email } = z.object({ email: z.string().email() }).parse(req.body);
    const user = await User.findOne({ email: email.toLowerCase() });

    if (user && !user.emailVerified && user.status === 'Pending Verification') {
      const verificationToken = crypto.randomBytes(32).toString('hex');
      user.emailVerificationTokenHash = sha256String(verificationToken);
      user.emailVerificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
      await user.save();

      await sendVerificationEmail({
        to: user.email,
        name: user.name,
        token: verificationToken,
      });
    }

    res.json({
      message:
        'If an unverified account exists for that email, a new verification link has been sent.',
    });
  })
);

// 4. Google OAuth 2.0 Authentication
router.get('/google/config', (_req, res) => {
  res.json({
    enabled: Boolean(env.googleClientId),
    clientId: env.googleClientId || null,
  });
});

router.get(
  '/google/start',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    if (!env.googleClientId || !env.googleClientSecret) {
      throw new AppError(
        'Google OAuth 2.0 is not configured on this server. Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.',
        503
      );
    }
    const rememberMe = req.query.rememberMe === 'true';
    const nonce = crypto.randomBytes(16).toString('hex');
    const state = jwt.sign({ nonce, rememberMe }, env.jwtAccessSecret, { expiresIn: '10m' });

    res.cookie('auditiq_oauth_state', nonce, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.nodeEnv === 'production',
      maxAge: 10 * 60 * 1000,
      path: '/api/v1/auth/google',
    });

    const client = new OAuth2Client(
      env.googleClientId,
      env.googleClientSecret,
      env.googleRedirectUri
    );
    const authorizeUrl = client.generateAuthUrl({
      access_type: 'offline',
      scope: ['openid', 'email', 'profile'],
      prompt: 'select_account',
      state,
    });
    res.redirect(authorizeUrl);
  })
);

router.get(
  '/google/callback',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    if (!env.googleClientId || !env.googleClientSecret) {
      res.redirect(`${env.frontendUrl}/login?error=${encodeURIComponent('Google OAuth not configured.')}`);
      return;
    }

    const code = String(req.query.code || '');
    const state = String(req.query.state || '');
    const stateCookie = req.cookies?.auditiq_oauth_state;

    if (!code || !state || !stateCookie) {
      res.redirect(`${env.frontendUrl}/login?error=${encodeURIComponent('Invalid Google OAuth state.')}`);
      return;
    }

    let decodedState: { nonce: string; rememberMe?: boolean };
    try {
      decodedState = jwt.verify(state, env.jwtAccessSecret) as {
        nonce: string;
        rememberMe?: boolean;
      };
      if (decodedState.nonce !== stateCookie) {
        throw new Error('State mismatch');
      }
    } catch {
      res.redirect(`${env.frontendUrl}/login?error=${encodeURIComponent('Expired or mismatched OAuth state.')}`);
      return;
    }

    res.clearCookie('auditiq_oauth_state', { path: '/api/v1/auth/google' });

    const client = new OAuth2Client(
      env.googleClientId,
      env.googleClientSecret,
      env.googleRedirectUri
    );
    const { tokens: googleTokens } = await client.getToken(code);
    if (!googleTokens.id_token) {
      res.redirect(`${env.frontendUrl}/login?error=${encodeURIComponent('Google did not return an ID token.')}`);
      return;
    }

    const profile = await activeGoogleVerifier(googleTokens.id_token);
    const { user } = await handleVerifiedGoogleProfile(profile);

    const exchangeCode = crypto.randomBytes(24).toString('hex');
    oauthExchangeCodes.set(sha256String(exchangeCode), {
      userId: String(user._id),
      rememberMe: Boolean(decodedState.rememberMe),
      expiresAt: Date.now() + 2 * 60 * 1000,
    });

    res.redirect(`${env.frontendUrl}/auth/google-callback?code=${encodeURIComponent(exchangeCode)}`);
  })
);

router.post(
  '/google/exchange',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const { code } = z.object({ code: z.string().min(10) }).parse(req.body);
    const hash = sha256String(code);
    const entry = oauthExchangeCodes.get(hash);
    oauthExchangeCodes.delete(hash);

    if (!entry || entry.expiresAt < Date.now()) {
      throw new AppError('Invalid or expired Google sign-in exchange code.', 400);
    }

    const user = await User.findById(entry.userId).select('+refreshTokenHash');
    if (!user || user.status !== 'Active') {
      throw new AppError('User account unavailable.', 401);
    }

    const tokens = issueTokens(
      String(user._id),
      user.organizationId ? String(user.organizationId) : null,
      user.role,
      entry.rememberMe
    );
    user.refreshTokenHash = sha256String(tokens.refreshToken);
    user.refreshTokenExpires = new Date(Date.now() + tokens.refreshTtlMs);
    user.lastLoginAt = new Date();
    await user.save();

    const csrfToken = setAuthCookies(res, tokens.refreshToken, tokens.refreshTtlMs);
    const userPayload = await buildUserSessionResponse(user);

    res.json({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      csrfToken,
      user: userPayload,
    });
  })
);

// Direct Google Identity Services ID token verification endpoint
router.post(
  '/google',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const { credential, rememberMe } = z
      .object({
        credential: z.string().min(10),
        rememberMe: z.boolean().optional().default(false),
      })
      .parse(req.body);

    const profile = await activeGoogleVerifier(credential);
    const { user, isNewUser } = await handleVerifiedGoogleProfile(profile);

    const tokens = issueTokens(
      String(user._id),
      user.organizationId ? String(user.organizationId) : null,
      user.role,
      rememberMe
    );
    user.refreshTokenHash = sha256String(tokens.refreshToken);
    user.refreshTokenExpires = new Date(Date.now() + tokens.refreshTtlMs);
    user.lastLoginAt = new Date();
    await user.save();

    const csrfToken = setAuthCookies(res, tokens.refreshToken, tokens.refreshTtlMs);

    if (user.organizationId) {
      await recordActivityLog({
        organizationId: user.organizationId,
        actorId: user._id,
        actorName: user.name,
        actorRole: user.role,
        action: isNewUser ? 'AUTH_GOOGLE_SIGNUP' : 'AUTH_GOOGLE_LOGIN',
        entityType: 'User',
        entityId: String(user._id),
        details: `User ${user.email} authenticated via Google OAuth.`,
        ipAddress: req.ip,
      });
    }

    const userPayload = await buildUserSessionResponse(user);
    res.json({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      csrfToken,
      isNewUser,
      user: userPayload,
    });
  })
);

// 5. Organization Onboarding (Create New Org if eligible OR Join via Invitation)
router.get(
  '/onboarding/status',
  authenticate,
  asyncHandler(async (req: AuthRequest, res) => {
    const user = await User.findById(req.user!.userId);
    if (!user) throw new AppError('User not found', 404);

    const pendingInvitations = await Invitation.find({
      email: user.email,
      status: 'Pending',
      expiresAt: { $gt: new Date() },
    }).populate('organizationId', 'name industry headquarters');

    res.json({
      onboardingStatus: user.onboardingStatus,
      requestedOrganizationName: user.requestedOrganizationName || '',
      pendingInvitations: pendingInvitations.map((inv: any) => ({
        id: inv._id,
        organizationName: inv.organizationId?.name || 'Organization',
        role: inv.role,
        expiresAt: inv.expiresAt,
      })),
    });
  })
);

router.post(
  '/onboarding/create-organization',
  authenticate,
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      organizationName: z.string().trim().min(2).max(120),
      industry: z.string().trim().min(2).max(120).optional(),
      headquarters: z.string().trim().min(2).max(120).optional(),
      timezone: z.string().optional(),
      department: z.string().trim().optional(),
      jobTitle: z.string().trim().optional(),
    });
    const body = schema.parse(req.body);

    const user = await User.findById(req.user!.userId).select('+refreshTokenHash');
    if (!user) throw new AppError('User not found.', 404);
    if (user.organizationId || user.onboardingStatus === 'Completed') {
      throw new AppError('User is already associated with an organization.', 409);
    }

    // Prevent public privilege escalation onto an existing organization
    const existingOrg = await Organization.findOne({
      name: { $regex: `^${escapeRegex(body.organizationName)}$`, $options: 'i' },
    });
    if (existingOrg) {
      throw new AppError(
        `Organization '${existingOrg.name}' already exists. Ask an organization administrator for an invitation to join.`,
        409
      );
    }

    const slugBase = body.organizationName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const slug = `${slugBase}-${crypto.randomBytes(3).toString('hex')}`;

    const org = await Organization.create({
      name: body.organizationName,
      slug,
      industry: body.industry || 'Enterprise Technology',
      headquarters: body.headquarters || 'San Francisco, CA',
      timezone: body.timezone || 'UTC',
      isDemoOrganization: false,
      regulatorySources: [
        {
          name: 'NIST Cybersecurity Framework Portal',
          url: 'https://www.nist.gov/cyberframework',
          jurisdiction: 'United States',
          enabled: true,
        },
        {
          name: 'EUR-Lex Official GDPR Portal',
          url: 'https://eur-lex.europa.eu',
          jurisdiction: 'European Union',
          enabled: true,
        },
      ],
      createdBy: user._id,
    });

    const roleDocs = await provisionRolesForOrganization(org._id);
    const superAdminRole = roleDocs.find((r) => r.name === 'Super Admin');

    // Initial owner of a brand-new organization (0 existing members) receives Super Admin
    user.organizationId = org._id as any;
    user.role = 'Super Admin';
    user.roleId = superAdminRole?._id as any;
    if (body.department) user.department = body.department;
    if (body.jobTitle) user.jobTitle = body.jobTitle;
    user.onboardingStatus = 'Completed';

    const tokens = issueTokens(String(user._id), String(org._id), user.role, false);
    user.refreshTokenHash = sha256String(tokens.refreshToken);
    user.refreshTokenExpires = new Date(Date.now() + tokens.refreshTtlMs);
    await user.save();

    const csrfToken = setAuthCookies(res, tokens.refreshToken, tokens.refreshTtlMs);

    await recordActivityLog({
      organizationId: org._id,
      actorId: user._id,
      actorName: user.name,
      actorRole: user.role,
      action: 'ORG_ONBOARDED',
      entityType: 'Organization',
      entityId: String(org._id),
      details: `Created organization '${org.name}' and completed onboarding for initial owner ${user.email}.`,
      ipAddress: req.ip,
    });

    const userPayload = await buildUserSessionResponse(user);
    res.status(201).json({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      csrfToken,
      user: userPayload,
    });
  })
);

router.post(
  '/onboarding/accept-invitation',
  authenticate,
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      invitationId: z.string().optional(),
      token: z.string().optional(),
      department: z.string().trim().optional(),
      jobTitle: z.string().trim().optional(),
    });
    const body = schema.parse(req.body);
    if (!body.invitationId && !body.token) {
      throw new AppError('Provide either an invitation ID or an invitation token.', 400);
    }

    const user = await User.findById(req.user!.userId).select('+refreshTokenHash');
    if (!user) throw new AppError('User not found.', 404);
    if (user.organizationId || user.onboardingStatus === 'Completed') {
      throw new AppError('User already belongs to an organization.', 409);
    }

    const invite = body.token
      ? await Invitation.findOne({
          tokenHash: sha256String(body.token),
          status: 'Pending',
          expiresAt: { $gt: new Date() },
        })
      : await Invitation.findOne({
          _id: body.invitationId,
          email: user.email,
          status: 'Pending',
          expiresAt: { $gt: new Date() },
        });

    if (!invite) {
      throw new AppError('Invitation not found, expired, or already used.', 400);
    }
    if (invite.email.toLowerCase() !== user.email.toLowerCase()) {
      throw new AppError('This invitation was issued to a different email address.', 403);
    }

    const roleDoc = await Role.findOne({
      organizationId: invite.organizationId,
      name: invite.role,
    });

    user.organizationId = invite.organizationId;
    user.role = invite.role;
    user.roleId = roleDoc?._id as any;
    if (body.department) user.department = body.department;
    if (body.jobTitle) user.jobTitle = body.jobTitle;
    user.onboardingStatus = 'Completed';

    invite.status = 'Accepted';
    invite.acceptedAt = new Date();
    invite.acceptedBy = user._id as any;
    await invite.save();

    const tokens = issueTokens(String(user._id), String(invite.organizationId), user.role, false);
    user.refreshTokenHash = sha256String(tokens.refreshToken);
    user.refreshTokenExpires = new Date(Date.now() + tokens.refreshTtlMs);
    await user.save();

    const csrfToken = setAuthCookies(res, tokens.refreshToken, tokens.refreshTtlMs);

    await recordActivityLog({
      organizationId: invite.organizationId,
      actorId: user._id,
      actorName: user.name,
      actorRole: user.role,
      action: 'ORG_INVITATION_ACCEPTED',
      entityType: 'Invitation',
      entityId: String(invite._id),
      details: `${user.email} joined organization via admin invitation with role '${user.role}'.`,
      ipAddress: req.ip,
    });

    const userPayload = await buildUserSessionResponse(user);
    res.json({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      csrfToken,
      user: userPayload,
    });
  })
);

// 6. Refresh Token Rotation (supports HTTP-only cookie + CSRF validation or body refreshToken)
router.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const cookieToken = req.cookies?.auditiq_refresh_token;
    const bodyToken = req.body?.refreshToken;
    const refreshToken = cookieToken || bodyToken;

    if (!refreshToken || typeof refreshToken !== 'string') {
      throw new AppError('Refresh token missing.', 401);
    }

    // If authenticating via cookie without explicit body token, enforce CSRF double-submit header
    if (cookieToken && !bodyToken) {
      const csrfCookie = req.cookies?.auditiq_csrf_token;
      const csrfHeader = req.headers['x-csrf-token'];
      if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) {
        throw new AppError('CSRF token validation failed.', 403);
      }
    }

    let decoded: { sub: string; orgId?: string | null; type: string; rememberMe?: boolean };
    try {
      decoded = jwt.verify(refreshToken, env.jwtRefreshSecret) as {
        sub: string;
        orgId?: string | null;
        type: string;
        rememberMe?: boolean;
      };
    } catch {
      clearAuthCookies(res);
      throw new AppError('Invalid or expired refresh token.', 401);
    }

    const user = await User.findById(decoded.sub).select('+refreshTokenHash +refreshTokenExpires');
    if (!user || user.status !== 'Active' || !user.emailVerified) {
      clearAuthCookies(res);
      throw new AppError('User account unavailable.', 401);
    }
    if (
      !user.refreshTokenHash ||
      user.refreshTokenHash !== sha256String(refreshToken) ||
      (user.refreshTokenExpires && user.refreshTokenExpires < new Date())
    ) {
      // Possible token reuse: revoke active session
      user.refreshTokenHash = null;
      user.refreshTokenExpires = null;
      await user.save();
      clearAuthCookies(res);
      throw new AppError('Refresh token has been revoked or expired.', 401);
    }

    const tokens = issueTokens(
      String(user._id),
      user.organizationId ? String(user.organizationId) : null,
      user.role,
      Boolean(decoded.rememberMe)
    );
    user.refreshTokenHash = sha256String(tokens.refreshToken);
    user.refreshTokenExpires = new Date(Date.now() + tokens.refreshTtlMs);
    await user.save();

    const csrfToken = setAuthCookies(res, tokens.refreshToken, tokens.refreshTtlMs);

    res.json({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      csrfToken,
    });
  })
);

// 7. Logout (Invalidates server-side refresh token + clears cookies)
router.post(
  '/logout',
  authenticate,
  asyncHandler(async (req: AuthRequest, res) => {
    if (req.user) {
      await User.findByIdAndUpdate(req.user.userId, {
        refreshTokenHash: null,
        refreshTokenExpires: null,
      });
      if (req.user.organizationId) {
        await recordActivityLog({
          organizationId: req.user.organizationId,
          actorId: req.user.userId,
          actorName: req.user.name,
          actorRole: req.user.role,
          action: 'AUTH_LOGOUT',
          entityType: 'User',
          entityId: req.user.userId,
          details: `User ${req.user.email} signed out.`,
          ipAddress: req.ip,
        });
      }
    }
    clearAuthCookies(res);
    res.json({ message: 'Logged out successfully.' });
  })
);

// 8. Forgot Password & Single-Use Reset (Generic response; never leaks account existence)
router.post(
  '/forgot-password',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const { email } = z.object({ email: z.string().email() }).parse(req.body);
    const user = await User.findOne({ email: email.toLowerCase() });

    if (user && user.status === 'Active') {
      const rawToken = crypto.randomBytes(32).toString('hex');
      user.passwordResetTokenHash = sha256String(rawToken);
      user.passwordResetExpires = new Date(Date.now() + 30 * 60 * 1000);
      user.passwordResetUsedAt = null;
      await user.save();

      await sendPasswordResetEmail({
        to: user.email,
        name: user.name,
        token: rawToken,
      });

      if (user.organizationId) {
        await recordActivityLog({
          organizationId: user.organizationId,
          actorId: user._id,
          actorName: user.name,
          actorRole: user.role,
          action: 'AUTH_PASSWORD_RESET_REQUESTED',
          entityType: 'User',
          entityId: String(user._id),
          details: `Password reset link issued for ${user.email}.`,
          ipAddress: req.ip,
        });
      }
    }

    res.json({
      message:
        'If an account exists for that email address, a password reset link has been sent.',
    });
  })
);

router.post(
  '/reset-password',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        email: z.string().email(),
        token: z.string().min(20),
        newPassword: strongPasswordSchema,
      })
      .parse(req.body);

    const user = await User.findOne({ email: body.email.toLowerCase() }).select(
      '+passwordResetTokenHash +passwordResetExpires +passwordResetUsedAt'
    );
    if (
      !user ||
      !user.passwordResetTokenHash ||
      !user.passwordResetExpires ||
      user.passwordResetUsedAt ||
      user.passwordResetExpires < new Date() ||
      user.passwordResetTokenHash !== sha256String(body.token)
    ) {
      throw new AppError('Invalid, used, or expired password reset token.', 400);
    }

    user.passwordHash = await bcrypt.hash(body.newPassword, 12);
    if (!user.authProviders.includes('local')) {
      user.authProviders.push('local');
    }
    user.passwordResetTokenHash = null;
    user.passwordResetExpires = null;
    user.passwordResetUsedAt = new Date();
    user.refreshTokenHash = null;
    user.refreshTokenExpires = null;
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    await user.save();

    if (user.organizationId) {
      await recordActivityLog({
        organizationId: user.organizationId,
        actorId: user._id,
        actorName: user.name,
        actorRole: user.role,
        action: 'AUTH_PASSWORD_RESET_COMPLETED',
        entityType: 'User',
        entityId: String(user._id),
        details: `Password reset completed for ${user.email}.`,
        ipAddress: req.ip,
      });
    }

    res.json({ message: 'Password updated successfully. You may now sign in.' });
  })
);

// 9. Session Identity
router.get(
  '/me',
  authenticate,
  asyncHandler(async (req: AuthRequest, res) => {
    const user = await User.findById(req.user!.userId);
    if (!user) {
      throw new AppError('User not found.', 404);
    }
    const org = user.organizationId ? await Organization.findById(user.organizationId) : null;
    const userPayload = await buildUserSessionResponse(user);
    res.json({
      user: userPayload,
      organization: org,
    });
  })
);

export default router;
