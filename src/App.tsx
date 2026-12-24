import { useCallback, useEffect, useState } from 'react';
import { onIdTokenChanged, signOut, type User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { auth } from './lib/firebase';
import {
  cancelBeneficiaryRequestDoc,
  createAssistanceRequestDoc,
  createDonationRecordDoc,
  createResourceDoc,
  editBeneficiaryRequestDoc,
  fetchUserProfile,
  listAllUsersForAdmin,
  listAuditLogsDoc,
  listCommunityAlertsDoc,
  listDonationsForProfile,
  listOrganizationsForAdmin,
  listPublicDirectoryByRole,
  listResourcesDoc,
  listScopedRequests,
  listUserNotificationsDoc,
  markNotificationReadDoc,
  publishCommunityAlertDoc,
  sendNotificationDoc,
  setOrganizationVerifiedDoc,
  toggleCommunityAlertDoc,
  updateAssistanceRequestDoc,
  updateDonationStatusDoc,
  updateResourceQuantityDoc,
  updateUserProfileDoc,
  type PublicDirectoryEntry,
} from './lib/firestoreService';
import type {
  AssistanceCategory,
  AssistanceRequest,
  KarachiDistrict,
  ResourceItem,
  UrgencyLevel,
  UserProfile,
  UserRole,
} from './types/khidmat';
import type {
  AuditLogRecord,
  CommunityAlertRecord,
  DonationRecord,
  DonationStatus,
  NotificationRecord,
  OrganizationRecord,
} from './types/domain';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import { AuthScreen, clearPendingProfile, type AuthViewMode } from './components/AuthScreen';
import { DashboardShell } from './components/DashboardShell';
import { BeneficiaryDashboard } from './components/BeneficiaryDashboard';
import { VolunteerDashboard } from './components/VolunteerDashboard';
import { OrganizationDashboard } from './components/OrganizationDashboard';
import { AdminDashboard } from './components/AdminDashboard';

const PROTECTED_ROLE_PATHS: Record<string, UserRole> = {
  '#/beneficiary': 'beneficiary',
  '#/volunteer': 'volunteer',
  '#/organization': 'organization',
  '#/admin': 'admin',
};

function parseRoute(hash: string): { path: string; roleParam?: Exclude<UserRole, 'admin'> } {
  const clean = hash && hash.startsWith('#') ? hash : '#/';
  const [rawPath, queryString] = clean.split('?');
  const params = new URLSearchParams(queryString || '');
  const r = params.get('role');
  const roleParam =
    r === 'beneficiary' || r === 'volunteer' || r === 'organization' ? r : undefined;
  return { path: rawPath || '#/', roleParam };
}

function navigateTo(hash: string) {
  if (window.location.hash !== hash) {
    window.location.hash = hash;
  }
}

function KhidmatApp() {
  const [routeHash, setRouteHash] = useState<string>(() => window.location.hash || '#/');
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [preselectedRole, setPreselectedRole] = useState<Exclude<UserRole, 'admin'> | undefined>(
    undefined,
  );
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [signingOut, setSigningOut] = useState(false);
  const [authFlowBusy, setAuthFlowBusy] = useState(false);

  const [requests, setRequests] = useState<AssistanceRequest[]>([]);
  const [resources, setResources] = useState<ResourceItem[]>([]);
  const [organizations, setOrganizations] = useState<PublicDirectoryEntry[]>([]);
  const [organizationRecords, setOrganizationRecords] = useState<OrganizationRecord[]>([]);
  const [orgFetchError, setOrgFetchError] = useState<string | null>(null);
  const [volunteers, setVolunteers] = useState<PublicDirectoryEntry[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [donations, setDonations] = useState<DonationRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [alerts, setAlerts] = useState<CommunityAlertRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(async (activeProfile: UserProfile) => {
    setDataLoading(true);
    setDataError(null);
    setOrgFetchError(null);
    try {
      const needsOrgs =
        activeProfile.role === 'beneficiary' || activeProfile.role === 'admin';
      const needsVols =
        activeProfile.role === 'organization' || activeProfile.role === 'admin';
      const needsResources =
        activeProfile.role === 'organization' || activeProfile.role === 'admin';
      const needsDonations =
        activeProfile.role === 'organization' || activeProfile.role === 'admin';
      const isAdmin = activeProfile.role === 'admin';

      const orgErrors: string[] = [];

      const [
        fetchedReqs,
        fetchedRes,
        fetchedOrgs,
        fetchedOrgRecords,
        fetchedVols,
        fetchedNotifications,
        fetchedAlerts,
        fetchedDonations,
        fetchedUsers,
        fetchedAudits,
      ] = await Promise.all([
        listScopedRequests(activeProfile),
        needsResources ? listResourcesDoc(activeProfile) : Promise.resolve([]),
        needsOrgs
          ? listPublicDirectoryByRole('organization').catch((err) => {
              if (isAdmin) {
                orgErrors.push(err instanceof Error ? err.message : 'publicProfiles fetch failed');
              }
              return [] as PublicDirectoryEntry[];
            })
          : Promise.resolve([]),
        isAdmin
          ? listOrganizationsForAdmin().catch((err) => {
              orgErrors.push(err instanceof Error ? err.message : 'organizations fetch failed');
              return [] as OrganizationRecord[];
            })
          : Promise.resolve([]),
        needsVols ? listPublicDirectoryByRole('volunteer') : Promise.resolve([]),
        listUserNotificationsDoc(activeProfile.uid).catch(() => []),
        listCommunityAlertsDoc(isAdmin).catch(() => []),
        needsDonations ? listDonationsForProfile(activeProfile).catch(() => []) : Promise.resolve([]),
        isAdmin
          ? listAllUsersForAdmin().catch((err) => {
              orgErrors.push(err instanceof Error ? err.message : 'users fetch failed');
              return [] as UserProfile[];
            })
          : Promise.resolve([]),
        isAdmin ? listAuditLogsDoc().catch(() => []) : Promise.resolve([]),
      ]);

      setRequests(fetchedReqs);
      setResources(fetchedRes);
      setOrganizations(fetchedOrgs);
      setOrganizationRecords(fetchedOrgRecords);
      setOrgFetchError(
        orgErrors.length > 0
          ? `Unable to verify registered organizations from Cloud Firestore (${orgErrors.length} collection read error${orgErrors.length > 1 ? 's' : ''}). Check Firestore rules or network access and refresh.`
          : null,
      );
      setVolunteers(fetchedVols);
      setNotifications(fetchedNotifications);
      setAlerts(fetchedAlerts);
      setDonations(fetchedDonations);
      setAllUsers(fetchedUsers);
      setAuditLogs(fetchedAudits);
    } catch (err) {
      setDataError(
        err instanceof Error
          ? err.message
          : 'Unable to load workspace records from Cloud Firestore.',
      );
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
    const onHashChange = () => {
      setRouteHash(window.location.hash || '#/');
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [routeHash]);

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (user) => {
      setFirebaseUser(user);
      setEmailVerified(Boolean(user?.emailVerified));
      if (!user) {
        setProfile(null);
        setRequests([]);
        setResources([]);
        setOrganizations([]);
        setOrganizationRecords([]);
        setOrgFetchError(null);
        setVolunteers([]);
        setAllUsers([]);
        setDonations([]);
        setNotifications([]);
        setAlerts([]);
        setAuditLogs([]);
        setAuthReady(true);
        return;
      }

      if (!user.emailVerified) {
        setProfile(null);
        setAuthReady(true);
        return;
      }

      try {
        const existing = await fetchUserProfile(user.uid);
        if (existing) {
          setProfile(existing);
          void loadWorkspaceData(existing);
        } else {
          setProfile(null);
        }
      } catch (err) {
        setDataError(err instanceof Error ? err.message : 'Unable to load user profile.');
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, [loadWorkspaceData]);

  const { path, roleParam } = parseRoute(routeHash);

  useEffect(() => {
    if (!authReady || authFlowBusy) return;

    const requestedRole = PROTECTED_ROLE_PATHS[path];
    const isAuthPath =
      path === '#/login' ||
      path === '#/signup' ||
      path === '#/forgot' ||
      path === '#/verify-email' ||
      path === '#/onboarding';

    if (!firebaseUser) {
      if (
        requestedRole ||
        path === '#/dashboard' ||
        path === '#/verify-email' ||
        path === '#/onboarding'
      ) {
        navigateTo('#/login');
      }
      return;
    }

    if (!emailVerified) {
      if (path !== '#/verify-email') {
        navigateTo('#/verify-email');
      }
      return;
    }

    if (!profile) {
      if (path !== '#/onboarding') {
        navigateTo('#/onboarding');
      }
      return;
    }

    const targetHash = `#/${profile.role}`;
    if (isAuthPath || path === '#/dashboard') {
      navigateTo(targetHash);
      return;
    }

    if (requestedRole && requestedRole !== profile.role) {
      navigateTo(targetHash);
    }
  }, [authReady, authFlowBusy, firebaseUser, emailVerified, profile, path]);

  const handleOpenAuth = (
    mode: 'login' | 'register',
    role?: Exclude<UserRole, 'admin'>,
  ) => {
    if (profile) {
      navigateTo(`#/${profile.role}`);
      return;
    }
    setPreselectedRole(role);
    if (mode === 'register') {
      navigateTo(role ? `#/signup?role=${role}` : '#/signup');
    } else {
      navigateTo('#/login');
    }
  };

  const handleAuthModeChange = (mode: AuthViewMode) => {
    if (mode === 'register') navigateTo('#/signup');
    else if (mode === 'forgot') navigateTo('#/forgot');
    else if (mode === 'verify') navigateTo('#/verify-email');
    else if (mode === 'onboarding') navigateTo('#/onboarding');
    else navigateTo('#/login');
  };

  const handleAuthenticated = (nextProfile: UserProfile) => {
    const activeUser = auth.currentUser;
    if (activeUser) {
      setFirebaseUser(activeUser);
      setEmailVerified(Boolean(activeUser.emailVerified));
    }
    setProfile(nextProfile);
    setActiveTab('overview');
    navigateTo(`#/${nextProfile.role}`);
    void loadWorkspaceData(nextProfile);
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut(auth);
      clearPendingProfile();
      setProfile(null);
      setFirebaseUser(null);
      setEmailVerified(false);
      setRequests([]);
      setResources([]);
      setOrganizations([]);
      setOrganizationRecords([]);
      setOrgFetchError(null);
      setVolunteers([]);
      setAllUsers([]);
      setDonations([]);
      setNotifications([]);
      setAlerts([]);
      setAuditLogs([]);
      setActiveTab('overview');
      setDataError(null);
      navigateTo('#/');
    } finally {
      setSigningOut(false);
    }
  };

  const handleCreateRequest = async (payload: {
    category: AssistanceCategory;
    title: string;
    description: string;
    district: KarachiDistrict;
    area?: string;
    householdSize: number;
    urgency: UrgencyLevel;
    aiTriageNote?: string;
  }) => {
    if (!profile) throw new Error('You must be signed in to submit a request.');
    const created = await createAssistanceRequestDoc({ profile, ...payload });
    setRequests((prev) => [created, ...prev]);
    const notif = await sendNotificationDoc({
      recipientId: profile.uid,
      title: 'Request Submitted',
      body: `Your request "${created.title}" (${created.id}) is queued for human caseworker review.`,
      type: 'request',
      relatedEntityId: created.id,
    }).catch(() => null);
    if (notif) setNotifications((prev) => [notif, ...prev]);
  };

  const handleEditRequest = async (
    requestId: string,
    patch: {
      title: string;
      description: string;
      district: KarachiDistrict;
      area?: string;
      householdSize: number;
      urgency: UrgencyLevel;
    },
  ) => {
    if (!profile) throw new Error('You must be signed in to edit a request.');
    await editBeneficiaryRequestDoc(requestId, patch);
    const now = new Date().toISOString();
    setRequests((prev) =>
      prev.map((r) => (r.id === requestId ? { ...r, ...patch, updatedAtIso: now } : r)),
    );
  };

  const handleCancelRequest = async (requestId: string) => {
    if (!profile) throw new Error('You must be signed in to cancel a request.');
    await cancelBeneficiaryRequestDoc(requestId);
    const now = new Date().toISOString();
    setRequests((prev) =>
      prev.map((r) =>
        r.id === requestId ? { ...r, status: 'cancelled', updatedAtIso: now } : r,
      ),
    );
  };

  const handleUpdateProfile = async (patch: {
    displayName: string;
    district: KarachiDistrict;
    phone?: string;
  }) => {
    if (!profile) throw new Error('You must be signed in to update your profile.');
    const updated = await updateUserProfileDoc(profile, patch);
    setProfile(updated);
  };

  const handleUpdateRequest = async (
    requestId: string,
    patch: Partial<
      Pick<
        AssistanceRequest,
        | 'status'
        | 'matchedOrgId'
        | 'matchedOrgName'
        | 'assignedVolunteerId'
        | 'assignedVolunteerLabel'
        | 'humanVerified'
        | 'rejectionReason'
      >
    >,
  ) => {
    if (!profile) throw new Error('You must be signed in to update a request.');
    const target = requests.find((r) => r.id === requestId);
    await updateAssistanceRequestDoc(requestId, patch);
    const now = new Date().toISOString();
    setRequests((prev) =>
      prev.map((r) => (r.id === requestId ? { ...r, ...patch, updatedAtIso: now } : r)),
    );

    if (
      target &&
      patch.status &&
      (profile.role === 'organization' || profile.role === 'admin') &&
      target.beneficiaryId !== profile.uid
    ) {
      void sendNotificationDoc({
        recipientId: target.beneficiaryId,
        title: `Request ${requestId} updated`,
        body:
          patch.status === 'rejected' && patch.rejectionReason
            ? `Your request was declined after human review: ${patch.rejectionReason}`
            : `Status changed to ${patch.status.replace(/_/g, ' ')}.`,
        type: patch.status === 'matched' ? 'match' : patch.status === 'rejected' ? 'review' : 'request',
        relatedEntityId: requestId,
      }).catch(() => {});
    }
  };

  const handleVolunteerAccept = async (requestId: string) => {
    if (!profile) return;
    const parts = profile.displayName.trim().split(/\s+/);
    const label = parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
    await handleUpdateRequest(requestId, {
      status: 'in_progress',
      assignedVolunteerId: profile.uid,
      assignedVolunteerLabel: label,
    });
  };

  const handleVolunteerComplete = async (requestId: string) => {
    await handleUpdateRequest(requestId, { status: 'completed' });
  };

  const handleAddResource = async (item: {
    name: string;
    category: AssistanceCategory;
    district: KarachiDistrict;
    quantity: number;
    unit: string;
    lowStockThreshold: number;
    expiresAt?: string;
    batchCode?: string;
  }) => {
    if (!profile) throw new Error('You must be signed in to add inventory.');
    const created = await createResourceDoc({ profile, ...item });
    setResources((prev) => [created, ...prev]);
  };

  const handleAdjustQuantity = async (resourceId: string, nextQuantity: number) => {
    if (!profile) return;
    await updateResourceQuantityDoc(resourceId, nextQuantity);
    setResources((prev) =>
      prev.map((item) =>
        item.id === resourceId
          ? { ...item, quantity: nextQuantity, updatedAtIso: new Date().toISOString() }
          : item,
      ),
    );
  };

  const handleCreateDonation = async (payload: {
    orgId: string;
    type: 'monetary' | 'in_kind';
    category: AssistanceCategory;
    district: KarachiDistrict;
    amountPkr: number;
    itemDescription?: string;
  }) => {
    if (!profile) throw new Error('You must be signed in to log a donation.');
    const created = await createDonationRecordDoc({
      donorId: profile.uid,
      donorLabel: profile.organizationName || profile.displayName,
      ...payload,
    });
    setDonations((prev) => [created, ...prev]);
  };

  const handleUpdateDonationStatus = async (donationId: string, status: DonationStatus) => {
    if (!profile) return;
    await updateDonationStatusDoc(donationId, status);
    const now = new Date().toISOString();
    setDonations((prev) =>
      prev.map((d) => (d.id === donationId ? { ...d, status, updatedAtIso: now } : d)),
    );
  };

  const handleMarkNotificationRead = async (notificationId: string) => {
    await markNotificationReadDoc(notificationId);
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, read: true } : n)),
    );
  };

  const handlePublishAlert = async (payload: {
    title: string;
    message: string;
    district: KarachiDistrict | 'All';
    severity: 'info' | 'warning' | 'urgent';
    category: AssistanceCategory;
  }) => {
    if (!profile) throw new Error('You must be signed in to publish an alert.');
    const created = await publishCommunityAlertDoc({
      authorId: profile.uid,
      ...payload,
    });
    setAlerts((prev) => [created, ...prev]);
  };

  const handleToggleAlert = async (alertId: string, active: boolean) => {
    await toggleCommunityAlertDoc(alertId, active);
    setAlerts((prev) => prev.map((a) => (a.id === alertId ? { ...a, active } : a)));
  };

  const handleToggleOrgVerified = async (
    targetUid: string,
    targetName: string,
    verified: boolean,
  ) => {
    if (!profile) return;
    await setOrganizationVerifiedDoc({
      targetUid,
      verified,
      actor: profile,
      targetName,
    });
    setAllUsers((prev) => prev.map((u) => (u.uid === targetUid ? { ...u, verified } : u)));
    setOrganizations((prev) => prev.map((o) => (o.uid === targetUid ? { ...o, verified } : o)));
    setOrganizationRecords((prev) =>
      prev.map((o) => (o.uid === targetUid ? { ...o, verified } : o)),
    );
    const latestLogs = await listAuditLogsDoc().catch(() => auditLogs);
    setAuditLogs(latestLogs);
  };

  const isProtected = Boolean(PROTECTED_ROLE_PATHS[path]) || path === '#/dashboard';
  if (!authReady && isProtected) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#081426]">
        <Loader2 className="w-7 h-7 animate-spin text-[#42D9E8]" />
      </div>
    );
  }

  if (
    path === '#/login' ||
    path === '#/signup' ||
    path === '#/forgot' ||
    path === '#/verify-email' ||
    path === '#/onboarding'
  ) {
    const authMode: AuthViewMode =
      path === '#/signup'
        ? 'register'
        : path === '#/forgot'
          ? 'forgot'
          : path === '#/verify-email'
            ? 'verify'
            : path === '#/onboarding'
              ? 'onboarding'
              : 'login';

    return (
      <AuthScreen
        initialMode={authMode}
        preselectedRole={roleParam || preselectedRole}
        pendingUser={firebaseUser}
        onBack={() => navigateTo('#/')}
        onModeChange={handleAuthModeChange}
        onAuthenticated={handleAuthenticated}
        onRequireVerify={(user) => {
          setFirebaseUser(user);
          setEmailVerified(Boolean(user.emailVerified));
          navigateTo('#/verify-email');
        }}
        onEmailVerified={(user) => {
          setFirebaseUser(user);
          setEmailVerified(Boolean(user.emailVerified));
        }}
        onRequireOnboarding={(user) => {
          setFirebaseUser(user);
          setEmailVerified(Boolean(user.emailVerified));
          navigateTo('#/onboarding');
        }}
        onAuthBusyChange={setAuthFlowBusy}
      />
    );
  }

  const isEmailVerified = Boolean(firebaseUser && emailVerified);
  if (isProtected && profile && isEmailVerified) {
    return (
      <DashboardShell
        profile={profile}
        activeTab={activeTab}
        routeKey={routeHash}
        signingOut={signingOut}
        notifications={notifications}
        onMarkNotificationRead={handleMarkNotificationRead}
        onSelectTab={setActiveTab}
        onSignOut={() => void handleSignOut()}
        onBackToLanding={() => navigateTo('#/')}
      >
        {dataError && (
          <div
            role="alert"
            className="mb-6 p-4 text-sm text-amber-200 bg-amber-500/12 border border-amber-400/30 rounded-xl"
          >
            {dataError}
          </div>
        )}

        {profile.role === 'beneficiary' && (
          <BeneficiaryDashboard
            profile={profile}
            activeTab={activeTab}
            requests={requests}
            organizations={organizations}
            notifications={notifications}
            alerts={alerts}
            loading={dataLoading}
            onCreateRequest={handleCreateRequest}
            onEditRequest={handleEditRequest}
            onCancelRequest={handleCancelRequest}
            onUpdateProfile={handleUpdateProfile}
            onMarkNotificationRead={handleMarkNotificationRead}
            onNavigateTab={setActiveTab}
          />
        )}

        {profile.role === 'volunteer' && (
          <VolunteerDashboard
            profile={profile}
            activeTab={activeTab}
            requests={requests}
            notifications={notifications}
            alerts={alerts}
            loading={dataLoading}
            onAcceptTask={handleVolunteerAccept}
            onCompleteTask={handleVolunteerComplete}
            onMarkNotificationRead={handleMarkNotificationRead}
          />
        )}

        {profile.role === 'organization' && (
          <OrganizationDashboard
            profile={profile}
            activeTab={activeTab}
            requests={requests}
            resources={resources}
            volunteers={volunteers}
            donations={donations}
            notifications={notifications}
            alerts={alerts}
            loading={dataLoading}
            onUpdateRequest={handleUpdateRequest}
            onAddResource={handleAddResource}
            onAdjustQuantity={handleAdjustQuantity}
            onCreateDonation={handleCreateDonation}
            onUpdateDonationStatus={handleUpdateDonationStatus}
            onMarkNotificationRead={handleMarkNotificationRead}
            onPublishAlert={handlePublishAlert}
            onToggleAlert={handleToggleAlert}
          />
        )}

        {profile.role === 'admin' && (
          <AdminDashboard
            profile={profile}
            activeTab={activeTab}
            requests={requests}
            resources={resources}
            organizations={organizations}
            organizationRecords={organizationRecords}
            orgFetchError={orgFetchError}
            volunteers={volunteers}
            allUsers={allUsers}
            donations={donations}
            notifications={notifications}
            alerts={alerts}
            auditLogs={auditLogs}
            loading={dataLoading}
            onUpdateRequest={handleUpdateRequest}
            onToggleOrgVerified={handleToggleOrgVerified}
            onCreateDonation={handleCreateDonation}
            onUpdateDonationStatus={handleUpdateDonationStatus}
            onMarkNotificationRead={handleMarkNotificationRead}
            onPublishAlert={handlePublishAlert}
            onToggleAlert={handleToggleAlert}
            onRefreshData={() => void loadWorkspaceData(profile)}
          />
        )}
      </DashboardShell>
    );
  }

  return <LandingPage onOpenAuth={handleOpenAuth} />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <KhidmatApp />
    </ErrorBoundary>
  );
}
