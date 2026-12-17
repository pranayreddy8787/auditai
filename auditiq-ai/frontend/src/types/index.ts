export type UserRole =
  | 'Super Admin'
  | 'Chief Audit Executive'
  | 'Audit Manager'
  | 'Auditor'
  | 'Compliance Manager'
  | 'Control Owner';

export type OnboardingStatus = 'Pending Verification' | 'Pending Organization' | 'Completed';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  jobTitle: string;
  organizationId: string | null;
  organizationName: string | null;
  requestedOrganizationName?: string | null;
  emailVerified: boolean;
  onboardingStatus: OnboardingStatus;
  authProviders?: ('local' | 'google')[];
  permissions: string[];
}
