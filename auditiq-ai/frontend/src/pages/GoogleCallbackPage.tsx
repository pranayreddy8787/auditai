import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../contexts/AuthContext';

export const GoogleCallbackPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { setSession } = useAuth();
  const [error, setError] = useState('');

  useEffect(() => {
    const code = searchParams.get('code');
    if (!code) {
      setError('Missing Google authentication exchange code.');
      return;
    }
    api
      .post('/auth/google/exchange', { code })
      .then((res) => {
        setSession(res.data.accessToken, res.data.refreshToken, res.data.user, res.data.csrfToken);
        navigate(res.data.user.onboardingStatus === 'Completed' ? '/' : '/onboarding');
      })
      .catch((err) => {
        setError(err?.response?.data?.error || 'Google authentication failed.');
      });
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA] p-4">
      <div className="enterprise-card p-7 max-w-sm w-full text-center space-y-3">
        {error ? (
          <>
            <p className="text-sm text-red-600">{error}</p>
            <Link to="/login" className="text-xs text-[#243B64] underline">
              Return to Sign In
            </Link>
          </>
        ) : (
          <div className="flex flex-col items-center gap-2 text-sm text-[#667085]">
            <Loader2 className="w-6 h-6 animate-spin text-[#243B64]" />
            <span>Completing Google Sign-In...</span>
          </div>
        )}
      </div>
    </div>
  );
};
