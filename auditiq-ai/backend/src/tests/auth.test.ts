import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../app';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { User, Organization, Invitation } from '../models';
import { clearTestOutbox, getLastEmailForTest } from '../services/email.service';
import { setGoogleTokenVerifierForTest } from '../modules/auth.routes';
import mongoose from 'mongoose';

const app = createApp();

let orgAAdminToken = '';
let orgAAdminId = '';
let orgAId = '';
let orgAAuditId = '';

before(async () => {
  await connectDatabase();
  await mongoose.connection.db?.dropDatabase();
  clearTestOutbox();
});

after(async () => {
  setGoogleTokenVerifierForTest(null);
  await disconnectDatabase();
});

test('Scenario 4, 5, 6, 1 & Organization Onboarding: Signup -> Duplicate check -> Email Verification -> Create Org -> Login', async () => {
  // 4. New user signs up
  const signupRes = await request(app).post('/api/v1/auth/signup').send({
    fullName: 'Alice Mercer',
    email: 'alice@mercersec.io',
    organizationName: 'Mercer Security Inc.',
    password: 'Strong#Password1',
    confirmPassword: 'Strong#Password1',
    acceptTerms: true,
  });
  assert.equal(signupRes.status, 201);
  assert.equal(signupRes.body.requiresEmailVerification, true);

  // Verify user exists in MongoDB as unverified non-admin
  const createdUser = await User.findOne({ email: 'alice@mercersec.io' });
  assert.ok(createdUser);
  assert.equal(createdUser.emailVerified, false);
  assert.equal(createdUser.status, 'Pending Verification');
  assert.equal(createdUser.role, 'Control Owner'); // Never auto-Super Admin on public signup

  // Cannot log in before verifying email
  const unverifiedLogin = await request(app).post('/api/v1/auth/login').send({
    email: 'alice@mercersec.io',
    password: 'Strong#Password1',
  });
  assert.equal(unverifiedLogin.status, 403);

  // 5. Duplicate email registration is prevented
  const dupRes = await request(app).post('/api/v1/auth/signup').send({
    fullName: 'Alice Duplicate',
    email: 'alice@mercersec.io',
    organizationName: 'Other Org',
    password: 'Strong#Password1',
    confirmPassword: 'Strong#Password1',
    acceptTerms: true,
  });
  assert.equal(dupRes.status, 409);

  // 6. Email verification works
  const sentEmail = getLastEmailForTest('alice@mercersec.io');
  assert.ok(sentEmail?.token);

  const verifyRes = await request(app).post('/api/v1/auth/verify-email').send({
    email: 'alice@mercersec.io',
    token: sentEmail.token,
  });
  assert.equal(verifyRes.status, 200);
  assert.equal(verifyRes.body.user.emailVerified, true);
  assert.equal(verifyRes.body.user.onboardingStatus, 'Pending Organization');

  // Cannot access workspace resources before onboarding
  const blockedDash = await request(app)
    .get('/api/v1/dashboard')
    .set('Authorization', `Bearer ${verifyRes.body.accessToken}`);
  assert.equal(blockedDash.status, 403);
  assert.equal(blockedDash.body.code, 'ONBOARDING_REQUIRED');

  // Complete new organization onboarding (first user becomes initial owner of brand-new org)
  const onboardRes = await request(app)
    .post('/api/v1/auth/onboarding/create-organization')
    .set('Authorization', `Bearer ${verifyRes.body.accessToken}`)
    .send({
      organizationName: 'Mercer Security Inc.',
      industry: 'Cybersecurity',
      headquarters: 'Boston, MA',
    });
  assert.equal(onboardRes.status, 201);
  assert.equal(onboardRes.body.user.role, 'Super Admin');
  assert.equal(onboardRes.body.user.onboardingStatus, 'Completed');
  orgAId = String(onboardRes.body.user.organizationId);
  orgAAdminId = String(onboardRes.body.user.id);

  // 1. Existing registered user logs in successfully
  const loginRes = await request(app).post('/api/v1/auth/login').send({
    email: 'alice@mercersec.io',
    password: 'Strong#Password1',
    rememberMe: true,
  });
  assert.equal(loginRes.status, 200);
  assert.ok(loginRes.body.accessToken);
  assert.ok(loginRes.body.refreshToken);
  orgAAdminToken = loginRes.body.accessToken;

  // Create an audit in Org A for isolation test
  const auditRes = await request(app)
    .post('/api/v1/audits')
    .set('Authorization', `Bearer ${orgAAdminToken}`)
    .send({
      title: 'Org A Confidential SOC 2 Audit',
      objectives: 'Confidential objectives',
      scope: 'Org A production',
      startDate: new Date().toISOString(),
      targetEndDate: new Date(Date.now() + 30 * 86400000).toISOString(),
    });
  assert.equal(auditRes.status, 201);
  orgAAuditId = auditRes.body.audit._id;
});

test('Scenario 2 & 3: Incorrect password and unregistered email cannot log in', async () => {
  const wrongPwd = await request(app).post('/api/v1/auth/login').send({
    email: 'alice@mercersec.io',
    password: 'WrongPassword!1',
  });
  assert.equal(wrongPwd.status, 401);

  const unknownEmail = await request(app).post('/api/v1/auth/login').send({
    email: 'nonexistent@unknown.io',
    password: 'Strong#Password1',
  });
  assert.equal(unknownEmail.status, 401);
});

test('Scenario 7, 8, 9: Google OAuth login, new Google user onboarding, and existing Google account linking', async () => {
  // 8. New Google user registration
  setGoogleTokenVerifierForTest(async () => ({
    googleId: 'google-sub-new-user-101',
    email: 'bob.google@external.io',
    name: 'Bob Google',
    emailVerified: true,
  }));

  const newGoogleRes = await request(app)
    .post('/api/v1/auth/google')
    .send({ credential: 'verified-google-token-bob' });
  assert.equal(newGoogleRes.status, 200);
  assert.equal(newGoogleRes.body.isNewUser, true);
  assert.equal(newGoogleRes.body.user.role, 'Control Owner'); // Never auto-admin
  assert.equal(newGoogleRes.body.user.onboardingStatus, 'Pending Organization');

  // Public user cannot steal existing Org A via onboarding create-organization
  const stealAttempt = await request(app)
    .post('/api/v1/auth/onboarding/create-organization')
    .set('Authorization', `Bearer ${newGoogleRes.body.accessToken}`)
    .send({ organizationName: 'Mercer Security Inc.' });
  assert.equal(stealAttempt.status, 409);

  // 9. Existing account Google login preserves existing role and organization permissions
  setGoogleTokenVerifierForTest(async () => ({
    googleId: 'google-sub-alice-999',
    email: 'alice@mercersec.io',
    name: 'Alice Mercer',
    emailVerified: true,
  }));

  const existingGoogleRes = await request(app)
    .post('/api/v1/auth/google')
    .send({ credential: 'verified-google-token-alice' });
  assert.equal(existingGoogleRes.status, 200);
  assert.equal(existingGoogleRes.body.isNewUser, false);
  assert.equal(existingGoogleRes.body.user.role, 'Super Admin');
  assert.equal(String(existingGoogleRes.body.user.organizationId), orgAId);
});

test('Scenario 10 & 11: Forgot password (generic response) and single-use password reset', async () => {
  // Unknown email returns same generic 200 response
  const unknownForgot = await request(app)
    .post('/api/v1/auth/forgot-password')
    .send({ email: 'nobody@mercersec.io' });
  assert.equal(unknownForgot.status, 200);
  assert.equal(unknownForgot.body.demoResetToken, undefined);

  // Registered email receives single-use token via email service
  const forgotRes = await request(app)
    .post('/api/v1/auth/forgot-password')
    .send({ email: 'alice@mercersec.io' });
  assert.equal(forgotRes.status, 200);
  assert.equal(forgotRes.body.demoResetToken, undefined);

  const resetEmail = getLastEmailForTest('alice@mercersec.io');
  assert.ok(resetEmail?.token);

  const resetRes = await request(app).post('/api/v1/auth/reset-password').send({
    email: 'alice@mercersec.io',
    token: resetEmail.token,
    newPassword: 'Updated#Password2',
  });
  assert.equal(resetRes.status, 200);

  // Token cannot be reused
  const reuseRes = await request(app).post('/api/v1/auth/reset-password').send({
    email: 'alice@mercersec.io',
    token: resetEmail.token,
    newPassword: 'Updated#Password3',
  });
  assert.equal(reuseRes.status, 400);

  // Login works with new password
  const loginNew = await request(app).post('/api/v1/auth/login').send({
    email: 'alice@mercersec.io',
    password: 'Updated#Password2',
  });
  assert.equal(loginNew.status, 200);
  orgAAdminToken = loginNew.body.accessToken;
});

test('Scenario 12, 13, 14: Role protection, Org isolation, Invitation onboarding, and Logout invalidation', async () => {
  // Admin cannot modify their own role
  const selfRoleAttempt = await request(app)
    .patch(`/api/v1/users/${orgAAdminId}`)
    .set('Authorization', `Bearer ${orgAAdminToken}`)
    .send({ role: 'Auditor' });
  assert.equal(selfRoleAttempt.status, 403);

  // Invite Bob as Auditor to Org A
  const inviteRes = await request(app)
    .post('/api/v1/users/invite')
    .set('Authorization', `Bearer ${orgAAdminToken}`)
    .send({ email: 'bob.google@external.io', role: 'Auditor' });
  assert.equal(inviteRes.status, 201);
  const inviteEmail = getLastEmailForTest('bob.google@external.io');
  assert.ok(inviteEmail?.token);

  // Bob logs in and accepts invitation
  setGoogleTokenVerifierForTest(async () => ({
    googleId: 'google-sub-new-user-101',
    email: 'bob.google@external.io',
    name: 'Bob Google',
    emailVerified: true,
  }));
  const bobLogin = await request(app)
    .post('/api/v1/auth/google')
    .send({ credential: 'verified-google-token-bob' });
  const acceptRes = await request(app)
    .post('/api/v1/auth/onboarding/accept-invitation')
    .set('Authorization', `Bearer ${bobLogin.body.accessToken}`)
    .send({ token: inviteEmail.token });
  assert.equal(acceptRes.status, 200);
  assert.equal(acceptRes.body.user.role, 'Auditor');
  assert.equal(String(acceptRes.body.user.organizationId), orgAId);

  // 12. Bob (Auditor) cannot invite users or modify roles
  const bobInviteAttempt = await request(app)
    .post('/api/v1/users/invite')
    .set('Authorization', `Bearer ${acceptRes.body.accessToken}`)
    .send({ email: 'hacker@external.io', role: 'Super Admin' });
  assert.equal(bobInviteAttempt.status, 403);

  // 13. Create separate Org B user and verify strict tenant isolation
  const signupB = await request(app).post('/api/v1/auth/signup').send({
    fullName: 'Clara OrgB',
    email: 'clara@orgb.io',
    organizationName: 'Org B Corp',
    password: 'Strong#Password1',
    confirmPassword: 'Strong#Password1',
    acceptTerms: true,
  });
  assert.equal(signupB.status, 201);
  const verifyEmailB = getLastEmailForTest('clara@orgb.io');
  const verB = await request(app).post('/api/v1/auth/verify-email').send({
    email: 'clara@orgb.io',
    token: verifyEmailB?.token,
  });
  const onbB = await request(app)
    .post('/api/v1/auth/onboarding/create-organization')
    .set('Authorization', `Bearer ${verB.body.accessToken}`)
    .send({ organizationName: 'Org B Corp' });
  assert.equal(onbB.status, 201);

  const crossTenantAuditRead = await request(app)
    .get(`/api/v1/audits/${orgAAuditId}`)
    .set('Authorization', `Bearer ${onbB.body.accessToken}`);
  assert.equal(crossTenantAuditRead.status, 404);

  // 14. Logout invalidates refresh session
  const logoutRes = await request(app)
    .post('/api/v1/auth/logout')
    .set('Authorization', `Bearer ${onbB.body.accessToken}`);
  assert.equal(logoutRes.status, 200);

  const refreshAfterLogout = await request(app)
    .post('/api/v1/auth/refresh')
    .send({ refreshToken: onbB.body.refreshToken });
  assert.equal(refreshAfterLogout.status, 401);
});
