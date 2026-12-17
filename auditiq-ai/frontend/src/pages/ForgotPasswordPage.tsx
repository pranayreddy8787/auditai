import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Mail, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';
import { Button } from '../components/ui/Primitives';

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const requestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid work email address.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.post('/auth/forgot-password', { email: email.trim() });
      setInfo(res.data.message);
      setSubmitted(true);
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Unable to process password reset request.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA] dark:bg-[#0F172A] p-4">
      <div className="enterprise-card w-full max-w-md p-7 sm:p-8">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-lg bg-[#243B64] text-white flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-lg font-bold text-[#243B64] dark:text-slate-100">AUDITIQ AI</div>
            <p className="text-xs text-[#667085]">Find Compliance Gaps Before Auditors Do.</p>
          </div>
        </div>

        <h1 className="text-xl font-semibold text-[#182230] dark:text-slate-100 mb-1">
          Forgot Password
        </h1>
        <p className="text-sm text-[#667085] dark:text-slate-400 mb-5">
          Enter your registered work email and we will send a secure single-use password reset link.
        </p>

        {submitted ? (
          <div className="space-y-4">
            <div className="p-3.5 rounded-md bg-slate-50 dark:bg-slate-800 border border-[var(--color-border)] text-xs flex items-start gap-2.5">
              <Mail className="w-4 h-4 text-[#243B64] shrink-0 mt-0.5" />
              <span>{info}</span>
            </div>
            <Link
              to="/reset-password"
              className="block text-center text-xs font-medium text-[#243B64] dark:text-blue-400 hover:underline"
            >
              Already have a reset link or token? Reset password →
            </Link>
          </div>
        ) : (
          <form onSubmit={requestReset} noValidate className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#182230] dark:text-slate-200 mb-1">Work Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full px-3 py-2 text-sm rounded-md"
              />
            </div>
            {error && (
              <div className="p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
                {error}
              </div>
            )}
            <Button type="submit" disabled={loading} className="w-full">
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Sending Reset Link...
                </>
              ) : (
                'Send Reset Link'
              )}
            </Button>
          </form>
        )}

        <div className="mt-6 text-xs text-center">
          <Link to="/login" className="text-[#667085] hover:text-[#243B64]">
            ← Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
};
