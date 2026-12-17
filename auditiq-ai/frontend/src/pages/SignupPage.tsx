import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Eye, EyeOff, Loader2, MailCheck, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';
import { Button } from '../components/ui/Primitives';
import { GoogleLogo } from './LoginPage';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';

function evaluatePasswordStrength(pwd: string): {
  score: number;
  label: string;
  color: string;
  checks: Array<{ label: string; passed: boolean }>;
} {
  const checks = [
    { label: 'At least 8 characters', passed: pwd.length >= 8 },
    { label: 'Uppercase letter', passed: /[A-Z]/.test(pwd) },
    { label: 'Lowercase letter', passed: /[a-z]/.test(pwd) },
    { label: 'Number', passed: /[0-9]/.test(pwd) },
    { label: 'Special character', passed: /[^A-Za-z0-9]/.test(pwd) },
  ];
  const score = checks.filter((c) => c.passed).length;
  if (score <= 2) return { score, label: 'Weak', color: 'bg-red-500', checks };
  if (score <= 4) return { score, label: 'Moderate', color: 'bg-amber-500', checks };
  return { score, label: 'Strong', color: 'bg-emerald-600', checks };
}

export const SignupPage: React.FC = () => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [verificationSentTo, setVerificationSentTo] = useState('');
  const [resendInfo, setResendInfo] = useState('');
  const [googleConfigured, setGoogleConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    api
      .get('/auth/google/config')
      .then((res) => setGoogleConfigured(Boolean(res.data.enabled)))
      .catch(() => setGoogleConfigured(false));
  }, []);

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid work email address.');
      return;
    }
    if (organizationName.trim().length < 2) {
      setError('Please enter your organization name.');
      return;
    }
    if (strength.score < 5) {
      setError('Please satisfy all password strength requirements.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!acceptTerms) {
      setError('You must accept the Terms and Privacy Policy to continue.');
      return;
    }

    setLoading(true);
    try {
      await api.post('/auth/signup', {
        fullName: fullName.trim(),
        email: email.trim(),
        organizationName: organizationName.trim(),
        password,
        confirmPassword,
        acceptTerms: true,
      });
      setVerificationSentTo(email.trim());
    } catch (err: any) {
      setError(
        err?.response?.data?.details?.[0]?.message ||
          err?.response?.data?.error ||
          'Registration failed.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setResendInfo('');
    try {
      const res = await api.post('/auth/resend-verification', { email: verificationSentTo });
      setResendInfo(res.data.message);
    } catch {
      setResendInfo('Unable to resend verification email right now.');
    }
  };

  const handleGoogleSignup = () => {
    setError('');
    if (googleConfigured === false) {
      setError(
        'Google Sign-In is not configured yet on the server. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.'
      );
      return;
    }
    window.location.href = `${API_BASE_URL}/auth/google/start`;
  };

  if (verificationSentTo) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA] dark:bg-[#0F172A] p-4">
        <div className="enterprise-card w-full max-w-md p-7 sm:p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
            <MailCheck className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-semibold text-[#182230] dark:text-slate-100">
            Verify Your Work Email
          </h1>
          <p className="text-sm text-[#667085] dark:text-slate-400">
            We sent an activation link to <strong>{verificationSentTo}</strong>. Open the verification
            link in your inbox to activate your account and complete organization onboarding.
          </p>
          {resendInfo && (
            <div className="p-2.5 rounded bg-slate-50 dark:bg-slate-800 border border-[var(--color-border)] text-xs">
              {resendInfo}
            </div>
          )}
          <div className="flex flex-col gap-2 pt-2">
            <Button variant="secondary" onClick={handleResend}>
              Resend Verification Email
            </Button>
            <Link to="/verify-email" className="text-xs text-[#243B64] dark:text-blue-400 hover:underline">
              Have a verification token? Verify manually →
            </Link>
            <Link to="/login" className="text-xs text-[#667085] hover:underline">
              Return to Sign In
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA] dark:bg-[#0F172A] p-4">
      <div className="enterprise-card w-full max-w-md p-7 sm:p-8">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-lg bg-[#243B64] text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-lg font-bold tracking-tight text-[#243B64] dark:text-slate-100">
              AUDITIQ AI
            </div>
            <p className="text-xs text-[#667085] dark:text-slate-400">
              Find Compliance Gaps Before Auditors Do.
            </p>
          </div>
        </div>

        <div className="mb-5">
          <h1 className="text-xl font-semibold text-[#182230] dark:text-slate-100">
            Create Your AUDITIQ AI Account
          </h1>
          <p className="text-sm text-[#667085] dark:text-slate-400 mt-1">
            Get started with intelligent compliance and audit management.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-[#182230] dark:text-slate-200 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Jane Doe"
              className="w-full px-3 py-2 text-sm rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#182230] dark:text-slate-200 mb-1">Work Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="jane.doe@company.com"
              className="w-full px-3 py-2 text-sm rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#182230] dark:text-slate-200 mb-1">Organization Name</label>
            <input
              type="text"
              required
              value={organizationName}
              onChange={(e) => setOrganizationName(e.target.value)}
              placeholder="Acme Financial Corp"
              className="w-full px-3 py-2 text-sm rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#182230] dark:text-slate-200 mb-1">Password</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a strong password"
                className="w-full pl-3 pr-10 py-2 text-sm rounded-md"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-white cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {password.length > 0 && (
              <div className="mt-2 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#667085]">Password strength</span>
                  <span className="font-semibold">{strength.label}</span>
                </div>
                <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all ${strength.color}`}
                    style={{ width: `${(strength.score / 5) * 100}%` }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-1 text-[11px] text-[#667085]">
                  {strength.checks.map((c) => (
                    <span
                      key={c.label}
                      className={`flex items-center gap-1 ${
                        c.passed ? 'text-emerald-600' : ''
                      }`}
                    >
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                      {c.label}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#182230] dark:text-slate-200 mb-1">Confirm Password</label>
            <div className="relative">
              <input
                type={showConfirm ? 'text' : 'password'}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
                className="w-full pl-3 pr-10 py-2 text-sm rounded-md"
              />
              <button
                type="button"
                aria-label={showConfirm ? 'Hide password' : 'Show password'}
                onClick={() => setShowConfirm((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-white cursor-pointer"
              >
                {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <label className="flex items-start gap-2 text-xs text-[#667085] dark:text-slate-400 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={acceptTerms}
              onChange={(e) => setAcceptTerms(e.target.checked)}
              className="mt-0.5 rounded border-[#E4E7EC]"
            />
            <span>
              I agree to the AUDITIQ AI <strong>Terms of Service</strong> and{' '}
              <strong>Privacy Policy</strong>.
            </span>
          </label>

          {error && (
            <div
              role="alert"
              className="p-2.5 text-xs text-red-700 bg-red-50 dark:bg-red-950/50 dark:text-red-300 border border-red-200 dark:border-red-800 rounded-md"
            >
              {error}
            </div>
          )}

          <Button type="submit" disabled={loading} className="w-full">
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Creating Account...
              </>
            ) : (
              'Create Account'
            )}
          </Button>
        </form>

        <div className="relative my-5">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-[#E4E7EC] dark:border-slate-700" />
          </div>
          <div className="relative flex justify-center text-[11px] uppercase tracking-wider">
            <span className="bg-white dark:bg-[#1E293B] px-2.5 text-[#667085] font-medium">
              OR CONTINUE WITH
            </span>
          </div>
        </div>

        <Button type="button" variant="secondary" onClick={handleGoogleSignup} className="w-full">
          <GoogleLogo />
          Continue with Google
        </Button>

        <p className="mt-5 text-center text-xs text-[#667085] dark:text-slate-400">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-[#243B64] dark:text-blue-400 hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
};
