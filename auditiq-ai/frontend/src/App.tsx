import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { AppLayout } from './layouts/AppLayout';

import { LoginPage } from './pages/LoginPage';
import { SignupPage } from './pages/SignupPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { GoogleCallbackPage } from './pages/GoogleCallbackPage';
import { OrganizationOnboardingPage } from './pages/OrganizationOnboardingPage';
import { ExecutiveDashboardPage } from './pages/ExecutiveDashboardPage';
import { AuditManagementPage } from './pages/AuditManagementPage';
import { AuditDetailPage } from './pages/AuditDetailPage';
import { RiskRegisterPage } from './pages/RiskRegisterPage';
import { RiskDetailPage } from './pages/RiskDetailPage';
import { FrameworksPage } from './pages/FrameworksPage';
import { FrameworkDetailPage } from './pages/FrameworkDetailPage';
import { ControlsPage } from './pages/ControlsPage';
import { ControlDetailPage } from './pages/ControlDetailPage';
import { EvidencePage } from './pages/EvidencePage';
import { FindingsPage } from './pages/FindingsPage';
import { FindingDetailPage } from './pages/FindingDetailPage';
import { RemediationPage } from './pages/RemediationPage';
import { RegulatoryPage } from './pages/RegulatoryPage';
import { CopilotPage } from './pages/CopilotPage';
import { ReadinessPage } from './pages/ReadinessPage';
import { ReportsPage } from './pages/ReportsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { UsersPage } from './pages/UsersPage';
import { SettingsPage } from './pages/SettingsPage';
import { GovernancePage } from './pages/GovernancePage';
import { LoadingState } from './components/ui/Primitives';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const AuthenticatedOnlyRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-10"><LoadingState label="Restoring session..." /></div>;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-10"><LoadingState label="Restoring session..." /></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.onboardingStatus !== 'Completed' || !user.organizationId) {
    return <Navigate to="/onboarding" replace />;
  }
  return <>{children}</>;
};

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignupPage />} />
              <Route path="/verify-email" element={<VerifyEmailPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/auth/google-callback" element={<GoogleCallbackPage />} />
              <Route
                path="/onboarding"
                element={
                  <AuthenticatedOnlyRoute>
                    <OrganizationOnboardingPage />
                  </AuthenticatedOnlyRoute>
                }
              />
              <Route path="/setup-organization" element={<Navigate to="/signup" replace />} />

              <Route
                element={
                  <ProtectedRoute>
                    <AppLayout />
                  </ProtectedRoute>
                }
              >
                <Route path="/" element={<ExecutiveDashboardPage />} />
                <Route path="/audits" element={<AuditManagementPage />} />
                <Route path="/audits/:id" element={<AuditDetailPage />} />
                <Route path="/risks" element={<RiskRegisterPage />} />
                <Route path="/risks/:id" element={<RiskDetailPage />} />
                <Route path="/frameworks" element={<FrameworksPage />} />
                <Route path="/frameworks/:id" element={<FrameworkDetailPage />} />
                <Route path="/controls" element={<ControlsPage />} />
                <Route path="/controls/:id" element={<ControlDetailPage />} />
                <Route path="/evidence" element={<EvidencePage />} />
                <Route path="/findings" element={<FindingsPage />} />
                <Route path="/findings/:id" element={<FindingDetailPage />} />
                <Route path="/remediation" element={<RemediationPage />} />
                <Route path="/regulatory" element={<RegulatoryPage />} />
                <Route path="/copilot" element={<CopilotPage />} />
                <Route path="/readiness" element={<ReadinessPage />} />
                <Route path="/reports" element={<ReportsPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/users" element={<UsersPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/governance" element={<GovernancePage />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
