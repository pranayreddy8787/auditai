import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';
import { Button } from '../components/ui/Primitives';

export const ResetPasswordPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [token, setToken] = useState(searchParams.get('token') || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.post('/auth/reset-password', {
        email: email.trim(),
        token: token.trim(),
        newPassword,
      });
      setSuccess(res.data.message);
      setTimeout(() => navigate('/login'), 1400);
    } catch (err: any) {
      setError(
        err?.response?.data?.details?.[0]?.message ||
          err?.response?.data?.error ||
          'Unable to reset password.'
      );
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
            <p className="text-xs text-[#667085]">Set New Password</p>
          </div>
        </div>

        {success ? (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm rounded-md">
            {success} Redirecting to Sign In...
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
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
              <label className="block text-xs font-medium mb-1">Reset Token</label>
              <input
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">New Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full pl-3 pr-10 py-2 text-sm border border-[#E4E7EC] dark:border-slate-700 rounded-md"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-[#667085] mt-1">
                Min 8 chars, uppercase, lowercase, number, and special character.
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Confirm New Password</label>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] dark:border-slate-700 rounded-md"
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
                  Updating Password...
                </>
              ) : (
                'Reset Password'
              )}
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
