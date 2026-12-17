import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/Primitives';

export const VerifyEmailPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { setSession } = useAuth();
  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [token, setToken] = useState(searchParams.get('token') || '');
  const [status, setStatus] = useState<'idle' | 'verifying' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const verify = async (targetEmail: string, targetToken: string) => {
    setStatus('verifying');
    setMessage('');
    try {
      const res = await api.post('/auth/verify-email', {
        email: targetEmail.trim(),
        token: targetToken.trim(),
      });
      setSession(res.data.accessToken, res.data.refreshToken, res.data.user, res.data.csrfToken);
      setStatus('success');
      setMessage(res.data.message);
      setTimeout(() => {
        navigate(res.data.user.onboardingStatus === 'Completed' ? '/' : '/onboarding');
      }, 1200);
    } catch (err: any) {
      setStatus('error');
      setMessage(err?.response?.data?.error || 'Verification failed.');
    }
  };

  useEffect(() => {
    const qEmail = searchParams.get('email');
    const qToken = searchParams.get('token');
    if (qEmail && qToken) {
      verify(qEmail, qToken);
    }
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA] dark:bg-[#0F172A] p-4">
      <div className="enterprise-card w-full max-w-md p-7 sm:p-8">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-lg bg-[#243B64] text-white flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-lg font-bold text-[#243B64] dark:text-slate-100">AUDITIQ AI</div>
            <p className="text-xs text-[#667085]">Email Verification</p>
          </div>
        </div>

        {status === 'verifying' && (
          <div className="py-8 flex flex-col items-center gap-3 text-sm text-[#667085]">
            <Loader2 className="w-6 h-6 animate-spin text-[#243B64]" />
            <span>Verifying your email address...</span>
          </div>
        )}

        {status === 'success' && (
          <div className="p-4 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">Account Activated</div>
              <p className="text-xs mt-1">{message} Redirecting...</p>
            </div>
          </div>
        )}

        {(status === 'idle' || status === 'error') && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              verify(email, token);
            }}
            className="space-y-3.5"
          >
            <p className="text-xs text-[#667085]">
              Enter your work email and verification token from your email link to activate your account.
            </p>
            <div>
              <label className="block text-xs font-medium mb-1">Work Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Verification Token</label>
              <input
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] dark:border-slate-700 rounded-md"
              />
            </div>
            {message && (
              <div className="p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
                {message}
              </div>
            )}
            <Button type="submit" className="w-full">
              Verify & Activate Account
            </Button>
          </form>
        )}

        <div className="mt-5 text-xs text-center">
          <Link to="/login" className="text-[#667085] hover:text-[#243B64]">
            ← Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
};
