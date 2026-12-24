import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  HandHeart,
  Loader2,
  Lock,
  MailCheck,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  createUserWithEmailAndPassword,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { createUserProfileRecord, fetchUserProfile } from '../lib/firestoreService';
import { LANDING_MEDIA } from '../data/demoData';
import {
  ADMIN_EMAIL,
  KARACHI_DISTRICTS,
  type KarachiDistrict,
  type UserProfile,
  type UserRole,
} from '../types/khidmat';
import { BrandLogo } from './BrandLogo';
import { SafeImage } from './SafeImage';

export type AuthViewMode = 'login' | 'register' | 'forgot' | 'verify' | 'onboarding';

interface AuthScreenProps {
  initialMode: AuthViewMode;
  preselectedRole?: Exclude<UserRole, 'admin'>;
  pendingUser: User | null;
  onBack: () => void;
  onModeChange: (mode: AuthViewMode) => void;
  onAuthenticated: (profile: UserProfile) => void;
  onRequireVerify: (user: User) => void;
  onEmailVerified?: (user: User) => void;
  onRequireOnboarding: (user: User) => void;
  onAuthBusyChange?: (busy: boolean) => void;
}

const SELECTABLE_ROLES: {
  role: Exclude<UserRole, 'admin'>;
  label: string;
  description: string;
  icon: typeof Users;
}[] = [
  {
    role: 'beneficiary',
    label: 'Beneficiary',
    description: 'Request aid and track status',
    icon: Users,
  },
  {
    role: 'volunteer',
    label: 'Volunteer',
    description: 'Complete local deliveries',
    icon: HandHeart,
  },
  {
    role: 'organization',
    label: 'Organization',
    description: 'Manage stock and dispatch',
    icon: Building2,
  },
];

function evaluatePassword(password: string) {
  return {
    minLength: password.length >= 8,
    hasUpper: /[A-Z]/.test(password),
    hasLower: /[a-z]/.test(password),
    hasNumber: /\d/.test(password),
  };
}

interface PendingProfileDraft {
  displayName: string;
  role: Exclude<UserRole, 'admin'>;
  district: KarachiDistrict;
  organizationName?: string;
}

const PENDING_PROFILE_KEY = 'khidmat_pending_profile';

function savePendingProfile(draft: PendingProfileDraft) {
  try {
    localStorage.setItem(PENDING_PROFILE_KEY, JSON.stringify(draft));
  } catch {
    // Fall back silently if storage is blocked
  }
}

function readPendingProfile(): PendingProfileDraft | null {
  try {
    const raw =
      localStorage.getItem(PENDING_PROFILE_KEY) ||
      sessionStorage.getItem(PENDING_PROFILE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PendingProfileDraft;
  } catch {
    return null;
  }
}

export function clearPendingProfile() {
  try {
    localStorage.removeItem(PENDING_PROFILE_KEY);
    sessionStorage.removeItem(PENDING_PROFILE_KEY);
  } catch {
    // Ignore storage cleanup errors
  }
}

const VERIFY_SENT_AT_KEY = 'khidmat_verify_sent_at';
const RESEND_COOLDOWN_SEC = 60;

function saveVerifySentAt(uid: string, timestampMs: number) {
  try {
    localStorage.setItem(VERIFY_SENT_AT_KEY, JSON.stringify({ uid, timestampMs }));
  } catch {
    // Ignore storage errors
  }
}

function readVerifySentAt(uid?: string | null): number | null {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(VERIFY_SENT_AT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { uid?: string; timestampMs?: number };
    if (parsed.uid !== uid || typeof parsed.timestampMs !== 'number') return null;
    return parsed.timestampMs;
  } catch {
    return null;
  }
}

function clearVerifySentAt() {
  try {
    localStorage.removeItem(VERIFY_SENT_AT_KEY);
  } catch {
    // Ignore storage errors
  }
}

function formatClockTime(timestampMs: number): string {
  return new Date(timestampMs).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  });
}

const INPUT_CLASS =
  'w-full px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-500 bg-[#081426]/80 border border-white/12 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#42D9E8]/40 focus:border-[#42D9E8]/60 transition-colors';

const INPUT_ERROR_CLASS =
  'w-full px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-500 bg-[#081426]/80 border border-amber-400/70 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-400/35 focus:border-amber-400 transition-colors';

export function AuthScreen({
  initialMode,
  preselectedRole,
  pendingUser,
  onBack,
  onModeChange,
  onAuthenticated,
  onRequireVerify,
  onEmailVerified,
  onRequireOnboarding,
  onAuthBusyChange,
}: AuthScreenProps) {
  const [mode, setMode] = useState<AuthViewMode>(initialMode);
  const [selectedRole, setSelectedRole] = useState<Exclude<UserRole, 'admin'>>(
    preselectedRole || 'beneficiary',
  );
  const [district, setDistrict] = useState<KarachiDistrict>('Korangi');
  const [fullName, setFullName] = useState(pendingUser?.displayName || '');
  const [organizationName, setOrganizationName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [verifyAction, setVerifyAction] = useState<'check' | 'resend' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [emailAuthHint, setEmailAuthHint] = useState(false);
  const [submitLabel, setSubmitLabel] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [lastSentAt, setLastSentAt] = useState<number | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const alertRef = useRef<HTMLDivElement | null>(null);
  const authScrollRef = useRef<HTMLElement | null>(null);
  const verifyingRef = useRef(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (authScrollRef.current) {
      authScrollRef.current.scrollTop = 0;
    }
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [mode]);

  useEffect(() => {
    if (preselectedRole) {
      setSelectedRole(preselectedRole);
    }
  }, [preselectedRole]);

  useEffect(() => {
    if (pendingUser?.displayName && !fullName) {
      setFullName(pendingUser.displayName);
    }
  }, [pendingUser, fullName]);

  useEffect(() => {
    if (error && alertRef.current) {
      alertRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [error]);

  useEffect(() => {
    if (mode !== 'verify') return;
    const activeUid = auth.currentUser?.uid ?? pendingUser?.uid;
    const storedSentAt = readVerifySentAt(activeUid);
    if (storedSentAt) {
      setLastSentAt(storedSentAt);
      const elapsed = Math.floor((Date.now() - storedSentAt) / 1000);
      const remaining = RESEND_COOLDOWN_SEC - elapsed;
      if (remaining > 0) {
        setResendCooldown(remaining);
      }
    }
  }, [mode, pendingUser?.uid]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const checks = useMemo(() => evaluatePassword(password), [password]);
  const passwordValid = checks.minLength && checks.hasUpper && checks.hasLower && checks.hasNumber;
  const pendingDraft = useMemo(() => readPendingProfile(), [mode]);

  const clearFieldError = (field: string) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const switchMode = (next: AuthViewMode) => {
    setMode(next);
    setError(null);
    setNotice(null);
    setFieldErrors({});
    setEmailAuthHint(false);
    setSubmitLabel(null);
    onModeChange(next);
  };

  const formatAuthError = (err: unknown): string => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code)
        : '';
    if (code) {
      console.error('[Khidmat Auth]', code);
    } else {
      console.error('[Khidmat Auth]', err instanceof Error ? err.message : 'Unknown error');
    }

    if (code === 'auth/operation-not-allowed') {
      setEmailAuthHint(true);
      return 'Email/Password sign-up is currently disabled in your Firebase project (vivid-connection-r3zd3). Enable it in Firebase Console to create email accounts, or use Continue with Google right now.';
    }
    if (code === 'auth/email-already-in-use') {
      return 'An account with this email already exists. Switch to Sign In to access your account.';
    }
    if (code === 'auth/invalid-email') {
      return 'That email address appears invalid. Please check for typos and try again.';
    }
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found'
    ) {
      return 'Incorrect email or password. Please verify your details and try again.';
    }
    if (code === 'auth/user-disabled') {
      return 'This account has been disabled. Please contact your Karachi welfare coordinator.';
    }
    if (code === 'auth/too-many-requests') {
      return 'Too many verification or sign-in requests were sent recently. Please wait a minute or two before trying again.';
    }
    if (code === 'auth/user-token-expired' || code === 'auth/requires-recent-login') {
      return 'Your sign-in session has expired. Please sign in again to continue.';
    }
    if (code === 'auth/quota-exceeded') {
      return 'Firebase email quota is temporarily exceeded. Please wait and try again later.';
    }
    if (
      code === 'auth/unauthorized-continue-uri' ||
      code === 'auth/invalid-continue-uri' ||
      code === 'auth/missing-continue-uri'
    ) {
      return 'The verification email link configuration is not authorized for this domain. Please contact the administrator.';
    }
    if (code === 'auth/popup-closed-by-user') {
      return 'Google sign-in popup was closed before finishing. Please try again.';
    }
    if (code === 'auth/popup-blocked') {
      return 'Your browser blocked the sign-in popup. Please allow popups for this site and try again.';
    }
    if (code === 'auth/weak-password') {
      return 'Please choose a stronger password with at least 8 characters, mixed case, and a number.';
    }
    if (code === 'auth/missing-password') {
      return 'Please enter your password.';
    }
    if (code === 'auth/network-request-failed') {
      return 'Network error while contacting Firebase Authentication. Check your connection and retry.';
    }
    if (err instanceof Error) {
      if (err.message.startsWith('{') && err.message.includes('"operationType"')) {
        try {
          const parsed = JSON.parse(err.message) as { error?: string };
          if (
            parsed.error?.includes('permission-denied') ||
            parsed.error?.includes('Missing or insufficient permissions')
          ) {
            return 'Unable to save your profile right now due to database permission rules. Please verify your email and try again.';
          }
          if (parsed.error) return parsed.error;
        } catch {
          // Fall through to generic error message
        }
      }
      return err.message;
    }
    return 'Authentication failed. Please try again.';
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    setSubmitting(true);
    onAuthBusyChange?.(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const user = cred.user;
      const existing = await fetchUserProfile(user.uid);
      if (existing) {
        onAuthenticated(existing);
        return;
      }

      const isBootstrappedAdmin =
        user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase() && user.emailVerified;

      if (isBootstrappedAdmin) {
        const created = await createUserProfileRecord({
          uid: user.uid,
          displayName: user.displayName || user.email?.split('@')[0] || 'Administrator',
          email: user.email || '',
          role: 'admin',
          district,
          isBootstrappedAdmin: true,
        });
        onAuthenticated(created);
        return;
      }

      if (mode === 'register') {
        const created = await createUserProfileRecord({
          uid: user.uid,
          displayName: user.displayName || user.email?.split('@')[0] || 'Karachi Member',
          email: user.email || '',
          role: selectedRole,
          district,
          organizationName:
            selectedRole === 'organization' && organizationName.trim()
              ? organizationName.trim()
              : undefined,
        });
        onAuthenticated(created);
      } else {
        onRequireOnboarding(user);
      }
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      onAuthBusyChange?.(false);
      setSubmitting(false);
    }
  };

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setError(null);
    setNotice(null);
    setEmailAuthHint(false);
    const nextFieldErrors: Record<string, string> = {};

    const trimmedEmail = email.trim();
    const trimmedName = fullName.trim();
    const trimmedOrg = organizationName.trim();

    if (mode === 'register') {
      if (trimmedName.length < 2) {
        nextFieldErrors.fullName = 'Enter your full name (at least 2 characters).';
      }
      if (selectedRole === 'organization' && trimmedOrg.length < 2) {
        nextFieldErrors.organizationName = 'Enter your organization name (at least 2 characters).';
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        nextFieldErrors.email = 'Enter a valid email address.';
      }
      if (!passwordValid) {
        nextFieldErrors.password = 'Password must meet all 4 requirements below.';
      }
      if (!confirmPassword || password !== confirmPassword) {
        nextFieldErrors.confirmPassword = 'Passwords do not match.';
      }
    } else {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        nextFieldErrors.email = 'Enter a valid email address.';
      }
      if (password.length < 6) {
        nextFieldErrors.password = 'Enter your password.';
      }
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setError('Please fix the highlighted field(s) before continuing.');
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    setSubmitLabel(mode === 'register' ? 'Creating account...' : 'Signing in...');
    onAuthBusyChange?.(true);

    let accountCreated = false;
    try {
      if (mode === 'register') {
        const draft: PendingProfileDraft = {
          displayName: trimmedName,
          role: selectedRole,
          district,
          organizationName: selectedRole === 'organization' ? trimmedOrg : undefined,
        };
        savePendingProfile(draft);

        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        accountCreated = true;

        try {
          await updateProfile(cred.user, { displayName: trimmedName });
        } catch (profileErr) {
          console.warn(
            '[Khidmat Auth] updateProfile failed:',
            profileErr instanceof Error ? profileErr.message : 'Unknown error',
          );
        }

        let emailSent = true;
        let sendErrMessage: string | null = null;
        try {
          await sendEmailVerification(cred.user);
          const sentAt = Date.now();
          saveVerifySentAt(cred.user.uid, sentAt);
          setLastSentAt(sentAt);
          setResendCooldown(RESEND_COOLDOWN_SEC);
        } catch (verifyErr) {
          emailSent = false;
          sendErrMessage = formatAuthError(verifyErr);
        }

        if (emailSent) {
          setNotice(
            `Account created! A verification email has been sent to ${cred.user.email || trimmedEmail}. Open the link in your inbox (check Spam/Junk too), then click "I have verified my email".`,
          );
        } else {
          setError(
            `Your account was created for ${cred.user.email || trimmedEmail}, but the verification email could not be sent right now: ${sendErrMessage}`,
          );
        }
        onRequireVerify(cred.user);
      } else {
        const cred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
        await reload(cred.user);
        const refreshedUser = auth.currentUser ?? cred.user;
        const verifiedEmail = refreshedUser.email || trimmedEmail;

        if (!refreshedUser.emailVerified) {
          setNotice(
            'Your email address is not verified yet. Open the verification link in your inbox or request a new one below.',
          );
          onRequireVerify(refreshedUser);
          return;
        }

        await refreshedUser.getIdToken(true);
        onEmailVerified?.(refreshedUser);
        clearVerifySentAt();

        const existing = await fetchUserProfile(refreshedUser.uid);
        if (existing) {
          clearPendingProfile();
          onAuthenticated(existing);
          return;
        }
        const isBootstrappedAdmin =
          verifiedEmail.toLowerCase() === ADMIN_EMAIL.toLowerCase() && refreshedUser.emailVerified;
        if (isBootstrappedAdmin) {
          const created = await createUserProfileRecord({
            uid: refreshedUser.uid,
            displayName: refreshedUser.displayName || verifiedEmail.split('@')[0],
            email: verifiedEmail,
            role: 'admin',
            district,
            isBootstrappedAdmin: true,
          });
          clearPendingProfile();
          onAuthenticated(created);
          return;
        }
        const pending = readPendingProfile();
        if (pending) {
          const created = await createUserProfileRecord({
            uid: refreshedUser.uid,
            displayName:
              pending.displayName || refreshedUser.displayName || verifiedEmail.split('@')[0],
            email: verifiedEmail,
            role: pending.role,
            district: pending.district,
            organizationName: pending.organizationName,
          });
          clearPendingProfile();
          onAuthenticated(created);
          return;
        }
        onRequireOnboarding(refreshedUser);
      }
    } catch (err) {
      if (mode === 'register' && !accountCreated) {
        clearPendingProfile();
      }
      setError(formatAuthError(err));
    } finally {
      onAuthBusyChange?.(false);
      setSubmitting(false);
      setSubmitLabel(null);
    }
  };

  const handlePasswordReset = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const trimmedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter your registered email address.');
      return;
    }
    setSubmitting(true);
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      setNotice(`If an account exists for ${trimmedEmail}, a password reset link has been sent.`);
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const completeAfterVerified = async (refreshedUser: User) => {
    await refreshedUser.getIdToken(true);
    onEmailVerified?.(refreshedUser);
    clearVerifySentAt();

    const verifiedEmail = refreshedUser.email || '';
    const existing = await fetchUserProfile(refreshedUser.uid);
    if (existing) {
      clearPendingProfile();
      onAuthenticated(existing);
      return;
    }

    const parsed = readPendingProfile();
    const isBootstrappedAdmin =
      verifiedEmail.toLowerCase() === ADMIN_EMAIL.toLowerCase() && refreshedUser.emailVerified;

    if (parsed) {
      const created = await createUserProfileRecord({
        uid: refreshedUser.uid,
        displayName:
          parsed.displayName ||
          refreshedUser.displayName ||
          verifiedEmail.split('@')[0] ||
          'Karachi Member',
        email: verifiedEmail,
        role: parsed.role || 'beneficiary',
        district: parsed.district || 'Korangi',
        organizationName: parsed.organizationName,
        isBootstrappedAdmin,
      });
      clearPendingProfile();
      onAuthenticated(created);
    } else if (isBootstrappedAdmin) {
      const created = await createUserProfileRecord({
        uid: refreshedUser.uid,
        displayName: refreshedUser.displayName || verifiedEmail.split('@')[0] || 'Administrator',
        email: verifiedEmail,
        role: 'admin',
        district,
        isBootstrappedAdmin: true,
      });
      clearPendingProfile();
      onAuthenticated(created);
    } else {
      onRequireOnboarding(refreshedUser);
    }
  };

  const handleResendVerification = async () => {
    if (submitting || resendCooldown > 0) return;
    const user = auth.currentUser ?? pendingUser;
    if (!user) {
      setError('Your session expired. Please sign in again to resend the verification email.');
      return;
    }
    setError(null);
    setNotice(null);
    setSubmitting(true);
    setVerifyAction('resend');
    onAuthBusyChange?.(true);
    try {
      await reload(user);
      const refreshedUser = auth.currentUser ?? user;
      if (refreshedUser.emailVerified) {
        setNotice('Your email is already verified! Opening your account...');
        await completeAfterVerified(refreshedUser);
        return;
      }

      await sendEmailVerification(refreshedUser);
      const sentAt = Date.now();
      saveVerifySentAt(refreshedUser.uid, sentAt);
      setLastSentAt(sentAt);
      setResendCooldown(RESEND_COOLDOWN_SEC);
      setNotice(
        `A fresh verification email was sent to ${refreshedUser.email || 'your email'} at ${formatClockTime(sentAt)}. Check your Inbox, Spam, or Junk folder.`,
      );
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      onAuthBusyChange?.(false);
      setVerifyAction(null);
      setSubmitting(false);
    }
  };

  const handleCheckVerified = async (silent = false) => {
    if (verifyingRef.current) return;
    const user = auth.currentUser ?? pendingUser;
    if (!user) {
      if (!silent) {
        setError('Your session expired. Please sign in again to check your verification status.');
      }
      return;
    }
    verifyingRef.current = true;
    let acquiredBusy = false;
    if (!silent) {
      acquiredBusy = true;
      setError(null);
      setNotice(null);
      setSubmitting(true);
      setVerifyAction('check');
      onAuthBusyChange?.(true);
    }
    try {
      await reload(user);
      const checkedAt = Date.now();
      if (!silent) {
        setLastCheckedAt(checkedAt);
      }
      const refreshedUser = auth.currentUser ?? user;
      if (!refreshedUser.emailVerified) {
        if (!silent) {
          onRequireVerify(refreshedUser);
          setError(
            `Checked at ${formatClockTime(checkedAt)}: Firebase still reports your email as unverified. Please click the verification link in your inbox (check Spam/Junk too), then try again.`,
          );
        }
        return;
      }

      setLastCheckedAt(checkedAt);
      acquiredBusy = true;
      setSubmitting(true);
      setVerifyAction('check');
      setNotice('Email verified! Finishing your account setup...');
      onAuthBusyChange?.(true);
      await completeAfterVerified(refreshedUser);
    } catch (err) {
      if (!silent) {
        setError(formatAuthError(err));
      }
    } finally {
      verifyingRef.current = false;
      if (acquiredBusy) {
        onAuthBusyChange?.(false);
        setVerifyAction(null);
        setSubmitting(false);
      }
    }
  };

  useEffect(() => {
    if (mode !== 'verify') return;
    const recheckSilently = () => {
      if (document.visibilityState === 'visible' && !verifyingRef.current && !submitting) {
        void handleCheckVerified(true);
      }
    };
    const activeUid = auth.currentUser?.uid ?? pendingUser?.uid;
    const storedSentAt = readVerifySentAt(activeUid);
    if (!storedSentAt || Date.now() - storedSentAt > 5000) {
      recheckSilently();
    }
    window.addEventListener('focus', recheckSilently);
    document.addEventListener('visibilitychange', recheckSilently);
    return () => {
      window.removeEventListener('focus', recheckSilently);
      document.removeEventListener('visibilitychange', recheckSilently);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, pendingUser?.uid]);

  const handleCompleteOnboarding = async (e: FormEvent) => {
    e.preventDefault();
    const user = pendingUser ?? auth.currentUser;
    if (!user) {
      switchMode('login');
      return;
    }
    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (selectedRole === 'organization' && organizationName.trim().length < 2) {
      setError('Please enter your welfare organization name.');
      return;
    }
    setError(null);
    setSubmitting(true);
    setSubmitLabel('Saving profile...');
    try {
      const created = await createUserProfileRecord({
        uid: user.uid,
        displayName: fullName.trim(),
        email: user.email || '',
        role: selectedRole,
        district,
        organizationName: selectedRole === 'organization' ? organizationName.trim() : undefined,
        isBootstrappedAdmin:
          user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase() && user.emailVerified,
      });
      clearPendingProfile();
      onAuthenticated(created);
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setSubmitting(false);
      setSubmitLabel(null);
    }
  };

  const handleCancelPending = async () => {
    await signOut(auth);
    clearPendingProfile();
    clearVerifySentAt();
    setLastSentAt(null);
    setLastCheckedAt(null);
    setResendCooldown(0);
    switchMode('login');
  };

  return (
    <div className="min-h-[100dvh] bg-[#081426] text-[#F8FAFC] grid grid-cols-1 lg:grid-cols-12 relative overflow-x-clip">
      {/* Subtle Background Glow */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="animate-aurora absolute -top-32 right-1/4 w-[480px] h-[480px] rounded-full bg-[#12B8A6]/12 blur-[120px]" />
        <div
          className="animate-aurora absolute bottom-0 right-0 w-[380px] h-[380px] rounded-full bg-[#42D9E8]/10 blur-[110px]"
          style={{ animationDelay: '-7s' }}
        />
      </div>

      {/* Left Photographic Narrative Panel */}
      <aside className="hidden lg:flex lg:col-span-5 lg:sticky lg:top-0 lg:h-[100dvh] relative overflow-hidden p-12 flex-col justify-between border-r border-white/[0.08]">
        <div className="absolute inset-0">
          <SafeImage
            src={LANDING_MEDIA.authBackdrop}
            alt="Twilight coastal skyline symbolizing Karachi community connectivity"
            loading="eager"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#081426]/82 via-[#081426]/72 to-[#081426]/95" />
        </div>

        <div className="relative z-10">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-[#42D9E8] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to overview
          </button>
          <div className="mt-12">
            <BrandLogo variant="light" size="lg" showTagline />
            <h1 className="mt-10 text-3xl font-bold leading-snug text-[#F8FAFC]" style={{ textWrap: 'balance' }}>
              Trusted, privacy-first coordination for Karachi.
            </h1>
            <p className="mt-4 text-sm text-slate-300 leading-relaxed max-w-sm">
              Connect safely with verified organizations and local volunteers. Sensitive eligibility
              decisions always stay under human review.
            </p>
          </div>
        </div>

        <div className="relative z-10 glass-panel rounded-2xl p-5 space-y-3">
          <div className="flex items-start gap-3 text-xs text-slate-200">
            <ShieldCheck className="w-4 h-4 text-[#42D9E8] shrink-0 mt-0.5" />
            <span>Role-based access protects beneficiaries, volunteers, and organizations.</span>
          </div>
          <div className="flex items-start gap-3 text-xs text-slate-300">
            <Lock className="w-4 h-4 text-[#12B8A6] shrink-0 mt-0.5" />
            <span>Administrator access is restricted to verified coordinator accounts.</span>
          </div>
        </div>
      </aside>

      {/* Right Glass Auth Form */}
      <div className="relative z-10 lg:col-span-7 flex flex-col min-h-[100dvh] min-w-0">
        <header className="sticky top-0 z-30 w-full h-16 lg:hidden bg-[#081426]/88 backdrop-blur-xl border-b border-white/[0.08] px-4 sm:px-6 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-300 hover:text-[#42D9E8] cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <BrandLogo variant="light" size="sm" />
        </header>

        <main
          ref={authScrollRef}
          className="flex-1 flex flex-col justify-center px-4 py-8 sm:px-10 sm:py-10 lg:px-16 lg:overflow-y-auto khidmat-scroll"
        >
          <div className="max-w-lg w-full mx-auto animate-fade-up">
            <div className="glass-panel rounded-2xl p-6 sm:p-8">
            {mode === 'verify' ? (
              <div className="space-y-5">
                <div className="w-12 h-12 rounded-xl bg-teal-500/15 border border-teal-400/30 text-[#42D9E8] flex items-center justify-center">
                  <MailCheck className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-[#F8FAFC]">Verify your email address</h2>
                  <p className="mt-1.5 text-sm text-slate-300 leading-relaxed">
                    We sent a verification link to{' '}
                    <span className="font-semibold text-[#42D9E8]">
                      {auth.currentUser?.email || pendingUser?.email || 'your email'}
                    </span>
                    . Open that link before entering your dashboard.
                  </p>
                  <p className="mt-2 text-xs text-slate-400 leading-relaxed">
                    Look for an email from Firebase Authentication in your Inbox, Spam, or Junk folder.
                    {lastSentAt && (
                      <span className="block mt-1 text-slate-300">
                        Last sent: {formatClockTime(lastSentAt)}
                      </span>
                    )}
                    {lastCheckedAt && (
                      <span className="block mt-0.5 text-slate-400">
                        Last checked: {formatClockTime(lastCheckedAt)}
                      </span>
                    )}
                  </p>
                  {pendingDraft && (
                    <div className="mt-3 px-3.5 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-slate-300">
                      Profile ready to save:{' '}
                      <span className="text-[#F8FAFC] font-medium capitalize">{pendingDraft.role}</span>
                      {' · '}
                      <span className="text-[#F8FAFC] font-medium">{pendingDraft.district}</span>
                    </div>
                  )}
                </div>

                {error && (
                  <div
                    ref={alertRef}
                    role="alert"
                    aria-live="assertive"
                    className="p-3.5 text-sm text-amber-200 bg-amber-500/12 border border-amber-400/30 rounded-xl flex items-start gap-2.5"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}
                {notice && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="p-3.5 text-sm text-emerald-200 bg-emerald-500/12 border border-emerald-400/30 rounded-xl flex items-start gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                    <span>{notice}</span>
                  </div>
                )}

                <div className="space-y-2.5 pt-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleCheckVerified(false)}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-xl hover:brightness-110 transition-all cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    {verifyAction === 'check' && <Loader2 className="w-4 h-4 animate-spin" />}
                    {verifyAction === 'check'
                      ? 'Checking verification status...'
                      : 'I have verified my email'}
                  </button>
                  <button
                    type="button"
                    disabled={submitting || resendCooldown > 0}
                    onClick={() => void handleResendVerification()}
                    className="w-full py-2.5 px-4 text-sm font-medium text-[#F8FAFC] bg-white/[0.06] border border-white/12 rounded-xl hover:bg-white/[0.12] transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    {verifyAction === 'resend' && <Loader2 className="w-4 h-4 animate-spin" />}
                    {verifyAction === 'resend'
                      ? 'Sending verification email...'
                      : resendCooldown > 0
                        ? `Resend verification email (${resendCooldown}s)`
                        : 'Resend verification email'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCancelPending()}
                    className="w-full py-2 text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
                  >
                    Use a different account
                  </button>
                </div>
              </div>
            ) : mode === 'onboarding' ? (
              <form onSubmit={handleCompleteOnboarding} className="space-y-5" noValidate>
                <div>
                  <h2 className="text-xl font-bold text-[#F8FAFC]">Complete your account setup</h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Choose your role and Karachi district to activate your workspace.
                  </p>
                </div>

                {error && (
                  <div role="alert" className="p-3.5 text-sm text-amber-200 bg-amber-500/12 border border-amber-400/30 rounded-xl">
                    {error}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-2">
                    Select Your Role
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {SELECTABLE_ROLES.map(({ role, label, icon: Icon }) => {
                      const active = selectedRole === role;
                      return (
                        <button
                          key={role}
                          type="button"
                          onClick={() => setSelectedRole(role)}
                          className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                            active
                              ? 'border-[#42D9E8]/70 bg-[#12B8A6]/18 text-[#F8FAFC]'
                              : 'border-white/10 bg-[#081426]/60 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <Icon className={`w-4 h-4 mb-1.5 ${active ? 'text-[#42D9E8]' : 'text-slate-400'}`} />
                          <div className="text-xs font-semibold leading-tight">{label}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="onb-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                      Full Name
                    </label>
                    <input
                      id="onb-name"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Ayesha Khan"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="onb-district" className="block text-xs font-medium text-slate-300 mb-1.5">
                      Karachi District
                    </label>
                    <select
                      id="onb-district"
                      value={district}
                      onChange={(e) => setDistrict(e.target.value as KarachiDistrict)}
                      className={INPUT_CLASS}
                    >
                      {KARACHI_DISTRICTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {selectedRole === 'organization' && (
                  <div>
                    <label htmlFor="onb-org" className="block text-xs font-medium text-slate-300 mb-1.5">
                      Organization Name
                    </label>
                    <input
                      id="onb-org"
                      type="text"
                      required
                      value={organizationName}
                      onChange={(e) => setOrganizationName(e.target.value)}
                      placeholder="e.g. Sahar Relief Foundation"
                      className={INPUT_CLASS}
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-xl hover:brightness-110 transition-all cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Save Profile & Continue
                </button>
                <button
                  type="button"
                  onClick={() => void handleCancelPending()}
                  className="w-full py-1.5 text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
                >
                  Sign out
                </button>
              </form>
            ) : mode === 'forgot' ? (
              <form onSubmit={handlePasswordReset} className="space-y-4" noValidate>
                <div>
                  <h2 className="text-xl font-bold text-[#F8FAFC]">Reset your password</h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Enter your email address and Firebase will send a reset link.
                  </p>
                </div>

                {error && (
                  <div role="alert" className="p-3.5 text-sm text-amber-200 bg-amber-500/12 border border-amber-400/30 rounded-xl">
                    {error}
                  </div>
                )}
                {notice && (
                  <div className="p-3.5 text-sm text-emerald-200 bg-emerald-500/12 border border-emerald-400/30 rounded-xl flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                    <span>{notice}</span>
                  </div>
                )}

                <div>
                  <label htmlFor="reset-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Email Address
                  </label>
                  <input
                    id="reset-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className={INPUT_CLASS}
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-xl hover:brightness-110 transition-all cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Send Reset Link
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="w-full py-2 text-xs font-medium text-[#42D9E8] hover:text-white cursor-pointer"
                >
                  Back to Sign In
                </button>
              </form>
            ) : (
              <>
                <div className="grid grid-cols-2 p-1 bg-[#081426]/80 border border-white/10 rounded-xl mb-6">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className={`py-2 text-sm font-medium rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                      mode === 'login'
                        ? 'bg-[#10243D] text-[#F8FAFC] shadow-sm border border-white/10'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className={`py-2 text-sm font-medium rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                      mode === 'register'
                        ? 'bg-[#10243D] text-[#F8FAFC] shadow-sm border border-white/10'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                <h2 className="text-xl font-bold text-[#F8FAFC]">
                  {mode === 'login' ? 'Welcome back' : 'Join Khidmat AI'}
                </h2>
                <p className="mt-1 text-sm text-slate-400 mb-6">
                  {mode === 'login'
                    ? 'Access your role dashboard securely via Firebase.'
                    : 'Choose your role and district to get started.'}
                </p>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleGoogleSignIn}
                  className="w-full flex items-center justify-center gap-3 px-4 py-2.5 text-sm font-semibold text-[#081426] bg-[#F8FAFC] hover:bg-white rounded-xl transition-all cursor-pointer disabled:opacity-60 shadow-sm"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24A7.12 7.12 0 0 1 4.9 12c0-.78.13-1.53.38-2.24V6.62H1.29A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                  )}
                  Continue with Google
                </button>

                <div className="relative my-6">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-white/10" />
                  </div>
                  <div className="relative flex justify-center">
                    <span className="bg-[#0C1D33] px-3 text-xs text-slate-400">or with email</span>
                  </div>
                </div>

                <form onSubmit={handleAuthSubmit} className="space-y-4" noValidate>
                  {mode === 'register' && (
                    <>
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-2">
                          Select Your Role
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {SELECTABLE_ROLES.map(({ role, label, icon: Icon }) => {
                            const active = selectedRole === role;
                            return (
                              <button
                                key={role}
                                type="button"
                                onClick={() => {
                                  setSelectedRole(role);
                                  clearFieldError('organizationName');
                                }}
                                className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                                  active
                                    ? 'border-[#42D9E8]/70 bg-[#12B8A6]/18 text-[#F8FAFC]'
                                    : 'border-white/10 bg-[#081426]/60 text-slate-300 hover:border-white/25'
                                }`}
                              >
                                <Icon className={`w-4 h-4 mb-1.5 ${active ? 'text-[#42D9E8]' : 'text-slate-400'}`} />
                                <div className="text-xs font-semibold leading-tight">{label}</div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label htmlFor="full-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                            Full Name
                          </label>
                          <input
                            id="full-name"
                            type="text"
                            required
                            aria-invalid={Boolean(fieldErrors.fullName)}
                            value={fullName}
                            onChange={(e) => {
                              setFullName(e.target.value);
                              clearFieldError('fullName');
                            }}
                            placeholder="e.g. Ayesha Khan"
                            className={fieldErrors.fullName ? INPUT_ERROR_CLASS : INPUT_CLASS}
                          />
                          {fieldErrors.fullName && (
                            <p className="mt-1 text-xs text-amber-300">{fieldErrors.fullName}</p>
                          )}
                        </div>
                        <div>
                          <label htmlFor="district" className="block text-xs font-medium text-slate-300 mb-1.5">
                            Karachi District
                          </label>
                          <select
                            id="district"
                            value={district}
                            onChange={(e) => setDistrict(e.target.value as KarachiDistrict)}
                            className={INPUT_CLASS}
                          >
                            {KARACHI_DISTRICTS.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {selectedRole === 'organization' && (
                        <div>
                          <label htmlFor="org-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                            Organization Name
                          </label>
                          <input
                            id="org-name"
                            type="text"
                            required
                            aria-invalid={Boolean(fieldErrors.organizationName)}
                            value={organizationName}
                            onChange={(e) => {
                              setOrganizationName(e.target.value);
                              clearFieldError('organizationName');
                            }}
                            placeholder="e.g. Sahar Relief Foundation"
                            className={fieldErrors.organizationName ? INPUT_ERROR_CLASS : INPUT_CLASS}
                          />
                          {fieldErrors.organizationName && (
                            <p className="mt-1 text-xs text-amber-300">{fieldErrors.organizationName}</p>
                          )}
                        </div>
                      )}
                    </>
                  )}

                  <div>
                    <label htmlFor="email" className="block text-xs font-medium text-slate-300 mb-1.5">
                      Email Address
                    </label>
                    <input
                      id="email"
                      type="email"
                      autoComplete="email"
                      required
                      aria-invalid={Boolean(fieldErrors.email)}
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        clearFieldError('email');
                      }}
                      placeholder="name@example.com"
                      className={fieldErrors.email ? INPUT_ERROR_CLASS : INPUT_CLASS}
                    />
                    {fieldErrors.email && (
                      <p className="mt-1 text-xs text-amber-300">{fieldErrors.email}</p>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="password" className="block text-xs font-medium text-slate-300">
                        Password
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => switchMode('forgot')}
                          className="text-xs font-medium text-[#42D9E8] hover:text-white cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        id="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        required
                        aria-invalid={Boolean(fieldErrors.password)}
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          clearFieldError('password');
                        }}
                        placeholder="Enter your password"
                        className={`${fieldErrors.password ? INPUT_ERROR_CLASS : INPUT_CLASS} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {fieldErrors.password && (
                      <p className="mt-1 text-xs text-amber-300">{fieldErrors.password}</p>
                    )}
                  </div>

                  {mode === 'register' && (
                    <>
                      <div>
                        <label htmlFor="confirm-password" className="block text-xs font-medium text-slate-300 mb-1.5">
                          Confirm Password
                        </label>
                        <input
                          id="confirm-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          required
                          aria-invalid={Boolean(fieldErrors.confirmPassword)}
                          value={confirmPassword}
                          onChange={(e) => {
                            setConfirmPassword(e.target.value);
                            clearFieldError('confirmPassword');
                          }}
                          placeholder="Re-enter your password"
                          className={fieldErrors.confirmPassword ? INPUT_ERROR_CLASS : INPUT_CLASS}
                        />
                        {fieldErrors.confirmPassword && (
                          <p className="mt-1 text-xs text-amber-300">{fieldErrors.confirmPassword}</p>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs pt-1">
                        {[
                          { ok: checks.minLength, label: '8+ characters' },
                          { ok: checks.hasUpper, label: 'One uppercase letter' },
                          { ok: checks.hasLower, label: 'One lowercase letter' },
                          { ok: checks.hasNumber, label: 'One number' },
                        ].map((rule) => (
                          <div
                            key={rule.label}
                            className={`flex items-center gap-1.5 ${rule.ok ? 'text-[#2DD4BF]' : 'text-slate-500'}`}
                          >
                            <Check className={`w-3.5 h-3.5 ${rule.ok ? 'opacity-100' : 'opacity-30'}`} />
                            <span>{rule.label}</span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}

                  {error && (
                    <div
                      ref={alertRef}
                      role="alert"
                      aria-live="assertive"
                      className="p-3.5 text-sm text-amber-200 bg-amber-500/14 border border-amber-400/35 rounded-xl space-y-2"
                    >
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                        <span>{error}</span>
                      </div>
                      {emailAuthHint && (
                        <div className="pl-6 space-y-2">
                          <p className="text-xs text-amber-200/90">
                            Firebase Console → Authentication → Sign-in method → Email/Password → Enable &amp; Save.
                          </p>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={handleGoogleSignIn}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#081426] bg-[#F8FAFC] hover:bg-white rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                          >
                            Continue with Google instead
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {notice && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="p-3.5 text-sm text-emerald-200 bg-emerald-500/12 border border-emerald-400/30 rounded-xl flex items-start gap-2"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                      <span>{notice}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-xl hover:brightness-110 transition-all cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2 shadow-lg shadow-[#12B8A6]/20"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    {submitting && submitLabel
                      ? submitLabel
                      : mode === 'login'
                        ? 'Sign In'
                        : 'Create Account'}
                  </button>
                </form>
              </>
            )}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
