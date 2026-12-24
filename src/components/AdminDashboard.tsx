import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  CopyCheck,
  HandHeart,
  Loader2,
  Package,
  Search,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  listVolunteerProfilesForDispatch,
  type PublicDirectoryEntry,
} from '../lib/firestoreService';
import {
  ASSISTANCE_CATEGORY_LIST,
  CATEGORY_LABELS,
  ROLE_LABELS,
  STATUS_LABELS,
  type AssistanceCategory,
  type AssistanceRequest,
  type KarachiDistrict,
  type RequestStatus,
  type ResourceItem,
  type UserProfile,
} from '../types/khidmat';
import type {
  AuditLogRecord,
  CommunityAlertRecord,
  DonationRecord,
  DonationStatus,
  NotificationRecord,
  OrganizationRecord,
} from '../types/domain';
import { KarachiNeedsMap } from './KarachiNeedsMap';
import { WelfareAssistant } from './WelfareAssistant';
import { ForecastPanel } from './ForecastPanel';
import { DonationsPanel } from './DonationsPanel';
import { AlertsPanel } from './AlertsPanel';
import { ImpactPanel } from './ImpactPanel';
import { WaitlistPanel } from './WaitlistPanel';
import { EmptyState, KpiCard, UrgencyText } from './ui/MotionPrimitives';

interface DuplicateResult {
  flagged: boolean;
  riskScore: number;
  matchedRequestIds: string[];
  signals: string[];
}

interface DispatchSuggestion {
  volunteerId: string;
  displayName: string;
  district: string;
  dispatchScore: number;
  rationale: string;
}

interface AdminDashboardProps {
  profile: UserProfile;
  activeTab: string;
  requests: AssistanceRequest[];
  resources: ResourceItem[];
  organizations: PublicDirectoryEntry[];
  organizationRecords?: OrganizationRecord[];
  orgFetchError?: string | null;
  volunteers: PublicDirectoryEntry[];
  allUsers: UserProfile[];
  donations: DonationRecord[];
  notifications: NotificationRecord[];
  alerts: CommunityAlertRecord[];
  auditLogs: AuditLogRecord[];
  loading: boolean;
  onUpdateRequest: (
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
      >
    >,
  ) => Promise<void>;
  onToggleOrgVerified: (targetUid: string, targetName: string, verified: boolean) => Promise<void>;
  onCreateDonation: (payload: {
    orgId: string;
    type: 'monetary' | 'in_kind';
    category: AssistanceCategory;
    district: KarachiDistrict;
    amountPkr: number;
    itemDescription?: string;
  }) => Promise<void>;
  onUpdateDonationStatus: (donationId: string, status: DonationStatus) => Promise<void>;
  onMarkNotificationRead: (id: string) => Promise<void>;
  onPublishAlert: (payload: {
    title: string;
    message: string;
    district: KarachiDistrict | 'All';
    severity: 'info' | 'warning' | 'urgent';
    category: AssistanceCategory;
  }) => Promise<void>;
  onToggleAlert: (alertId: string, active: boolean) => Promise<void>;
  onRefreshData: () => void;
}

export function AdminDashboard({
  profile,
  activeTab,
  requests,
  resources,
  organizations,
  organizationRecords = [],
  orgFetchError = null,
  volunteers,
  allUsers,
  donations,
  notifications,
  alerts,
  auditLogs,
  loading,
  onUpdateRequest,
  onToggleOrgVerified,
  onCreateDonation,
  onUpdateDonationStatus,
  onMarkNotificationRead,
  onPublishAlert,
  onToggleAlert,
  onRefreshData,
}: AdminDashboardProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [dupResults, setDupResults] = useState<Record<string, DuplicateResult>>({});
  const [dupBusyId, setDupBusyId] = useState<string | null>(null);
  const [dispatchResults, setDispatchResults] = useState<Record<string, DispatchSuggestion[]>>({});
  const [dispatchBusyId, setDispatchBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const uniqueBeneficiaries = new Set(requests.map((r) => r.beneficiaryId)).size;
    const pending = requests.filter(
      (r) =>
        r.status === 'pending' ||
        r.status === 'under_review' ||
        r.status === 'needs_human_review',
    ).length;
    const completed = requests.filter((r) => r.status === 'completed').length;
    const inventoryUnits = resources.reduce((sum, r) => sum + r.quantity, 0);
    const totalDonationsPkr = donations
      .filter((d) => d.status !== 'cancelled')
      .reduce((sum, d) => sum + d.amountPkr, 0);
    const orgUidSet = new Set<string>();
    organizationRecords.forEach((o) => orgUidSet.add(o.uid));
    organizations.forEach((o) => orgUidSet.add(o.uid));
    allUsers
      .filter((u) => u.role === 'organization')
      .forEach((u) => orgUidSet.add(u.uid));

    return {
      totalUsers: allUsers.length,
      totalBeneficiaries: Math.max(
        uniqueBeneficiaries,
        allUsers.filter((u) => u.role === 'beneficiary').length,
      ),
      activeVolunteers: Math.max(
        volunteers.length,
        allUsers.filter((u) => u.role === 'volunteer').length,
      ),
      registeredOrganizations: orgUidSet.size,
      pendingRequests: pending,
      completedRequests: completed,
      inventoryUnits,
      totalDonationsPkr,
    };
  }, [
    requests,
    resources,
    donations,
    volunteers.length,
    organizations,
    organizationRecords,
    allUsers,
  ]);

  const liveDistributionSeries = useMemo(() => {
    return ASSISTANCE_CATEGORY_LIST.map((cat) => ({
      name: CATEGORY_LABELS[cat],
      completed: requests.filter((r) => r.category === cat && r.status === 'completed').length,
      active: requests.filter((r) => r.category === cat && r.status !== 'completed').length,
    }));
  }, [requests]);

  const liveMonthlySeries = useMemo(() => {
    const map = new Map<string, { key: string; month: string; submitted: number; completed: number }>();
    requests.forEach((r) => {
      const d = new Date(r.createdAtIso);
      if (Number.isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleString('en-US', { month: 'short', year: '2-digit' });
      const prev = map.get(key) ?? { key, month: label, submitted: 0, completed: 0 };
      prev.submitted += 1;
      if (r.status === 'completed') prev.completed += 1;
      map.set(key, prev);
    });
    return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
  }, [requests]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (
        q &&
        !r.title.toLowerCase().includes(q) &&
        !r.district.toLowerCase().includes(q) &&
        !r.id.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [requests, search, statusFilter]);

  const handleStatusChange = async (reqId: string, status: RequestStatus) => {
    setBusyId(reqId);
    setActionError(null);
    try {
      await onUpdateRequest(reqId, { status, humanVerified: true });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update request status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleVerify = async (uid: string, name: string, nextVerified: boolean) => {
    setBusyId(uid);
    setActionError(null);
    setActionMsg(null);
    try {
      await onToggleOrgVerified(uid, name, nextVerified);
      setActionMsg(`${nextVerified ? 'Verified' : 'Revoked verification for'} ${name}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update verification status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicateCheck = async (req: AssistanceRequest) => {
    setDupBusyId(req.id);
    setActionError(null);
    try {
      const res = await fetch('/api/intelligence/screen-duplicate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          candidate: {
            beneficiaryId: req.beneficiaryId,
            category: req.category,
            district: req.district,
            householdSize: req.householdSize,
            title: req.title,
            description: req.description,
          },
          existingRequests: requests
            .filter((r) => r.id !== req.id)
            .map((r) => ({
              id: r.id,
              beneficiaryId: r.beneficiaryId,
              category: r.category,
              district: r.district,
              householdSize: r.householdSize,
              title: r.title,
              description: r.description,
              status: r.status,
              createdAtIso: r.createdAtIso,
            })),
        }),
      });
      const data = (await res.json()) as DuplicateResult & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Duplicate screening failed.');
      setDupResults((prev) => ({ ...prev, [req.id]: data }));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Duplicate screening failed.');
    } finally {
      setDupBusyId(null);
    }
  };

  const handleSmartDispatch = async (req: AssistanceRequest) => {
    setDispatchBusyId(req.id);
    setActionError(null);
    setActionMsg(null);
    try {
      const profiles = await listVolunteerProfilesForDispatch().catch(() => []);
      if (profiles.length === 0) {
        setDispatchResults((prev) => ({ ...prev, [req.id]: [] }));
        setActionMsg('No volunteer profiles registered in Cloud Firestore yet.');
        return;
      }
      const activeCounts = new Map<string, number>();
      requests.forEach((r) => {
        if (
          r.assignedVolunteerId &&
          (r.status === 'matched' || r.status === 'in_progress')
        ) {
          activeCounts.set(
            r.assignedVolunteerId,
            (activeCounts.get(r.assignedVolunteerId) || 0) + 1,
          );
        }
      });

      const res = await fetch('/api/intelligence/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: {
            id: req.id,
            category: req.category,
            district: req.district,
            urgency: req.urgency,
            householdSize: req.householdSize,
          },
          volunteers: profiles.map((v) => ({
            uid: v.uid,
            displayName: v.displayName,
            district: v.district,
            skills: v.skills,
            availability: v.availability,
            hasVehicle: v.hasVehicle,
            completedTasksCount: v.completedTasksCount,
            activeAssignmentsCount: activeCounts.get(v.uid) || 0,
          })),
          maxResults: 5,
        }),
      });
      const data = (await res.json()) as { candidates?: DispatchSuggestion[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Volunteer dispatch scoring failed.');
      setDispatchResults((prev) => ({
        ...prev,
        [req.id]: Array.isArray(data.candidates) ? data.candidates : [],
      }));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to suggest volunteers.');
    } finally {
      setDispatchBusyId(null);
    }
  };

  const handleAssignVolunteer = async (
    req: AssistanceRequest,
    volUid: string,
    volName: string,
  ) => {
    setBusyId(req.id);
    setActionError(null);
    setActionMsg(null);
    try {
      const parts = volName.trim().split(/\s+/);
      const label =
        parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0];
      await onUpdateRequest(req.id, {
        status: req.status === 'pending' || req.status === 'under_review' || req.status === 'waitlisted' || req.status === 'needs_human_review'
          ? 'matched'
          : req.status,
        humanVerified: true,
        assignedVolunteerId: volUid,
        assignedVolunteerLabel: label,
      });
      setActionMsg(`Assigned ${label} to request ${req.id}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to assign volunteer.');
    } finally {
      setBusyId(null);
    }
  };

  if (activeTab === 'assistant') {
    return (
      <WelfareAssistant
        role="admin"
        knownOrgs={organizations.map((o) => ({
          name: o.organizationName || o.displayName,
          district: o.district,
          verified: o.verified,
        }))}
      />
    );
  }

  if (activeTab === 'impact') {
    return (
      <ImpactPanel
        requests={requests}
        resources={resources}
        organizations={organizations}
        organizationRecords={organizationRecords}
        orgFetchError={orgFetchError}
        volunteers={volunteers}
        allUsers={allUsers}
        donations={donations}
      />
    );
  }

  if (activeTab === 'waitlist') {
    return (
      <WaitlistPanel
        requests={requests}
        resources={resources}
        organizations={organizations}
        organizationRecords={organizationRecords}
        onUpdateRequest={onUpdateRequest}
      />
    );
  }

  if (activeTab === 'forecasting') {
    return (
      <ForecastPanel
        profile={profile}
        requests={requests}
        resources={resources}
        onDataSeeded={onRefreshData}
      />
    );
  }

  if (activeTab === 'donations') {
    return (
      <DonationsPanel
        profile={profile}
        donations={donations}
        resources={resources}
        onCreateDonation={onCreateDonation}
        onUpdateDonationStatus={onUpdateDonationStatus}
      />
    );
  }

  if (activeTab === 'alerts') {
    return (
      <div className="space-y-8">
        <AlertsPanel
          profile={profile}
          notifications={notifications}
          alerts={alerts}
          canPublishAlerts={true}
          onMarkRead={onMarkNotificationRead}
          onPublishAlert={onPublishAlert}
          onToggleAlert={onToggleAlert}
        />

        <div className="glass-card rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-white/[0.08]">
            <h2 className="text-base font-semibold text-[#F8FAFC]">Immutable Audit Logs</h2>
            <p className="text-xs text-slate-400">
              Append-only governance log recording verifications, seeds, and administrative actions.
            </p>
          </div>
          {auditLogs.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-400">
              No audit log events recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/[0.07] bg-[#081426]/50 text-slate-400">
                    <th className="py-3 px-6">Action</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Summary</th>
                    <th className="py-3 px-6 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-white/[0.03]">
                      <td className="py-3 px-6 font-mono text-[#42D9E8] whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                        {ROLE_LABELS[log.actorRole]}
                      </td>
                      <td className="py-3 px-4 text-slate-200">{log.summary}</td>
                      <td className="py-3 px-6 text-right font-mono text-slate-400 whitespace-nowrap">
                        {new Date(log.createdAtIso).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (activeTab === 'directory') {
    const mergedOrgs = new Map<
      string,
      { uid: string; name: string; district: string; email?: string; verified: boolean }
    >();
    allUsers
      .filter((u) => u.role === 'organization')
      .forEach((u) => {
        mergedOrgs.set(u.uid, {
          uid: u.uid,
          name: u.organizationName || u.displayName,
          district: u.district,
          email: u.email,
          verified: u.verified,
        });
      });
    organizations.forEach((o) => {
      if (!mergedOrgs.has(o.uid)) {
        mergedOrgs.set(o.uid, {
          uid: o.uid,
          name: o.organizationName || o.displayName,
          district: o.district,
          verified: o.verified,
        });
      }
    });
    organizationRecords.forEach((o) => {
      const existing = mergedOrgs.get(o.uid);
      mergedOrgs.set(o.uid, {
        uid: o.uid,
        name: o.name || existing?.name || 'Organization',
        district: o.primaryDistrict || existing?.district || 'Karachi',
        email: existing?.email,
        verified: o.verified,
      });
    });
    const orgList = Array.from(mergedOrgs.values());
    return (
      <div className="space-y-6 animate-fade-up">
        <div>
          <p className="text-xs font-medium text-[#42D9E8]">Governance & Trust</p>
          <h2 className="text-2xl font-bold text-[#F8FAFC] mt-0.5">
            Organizations & User Directory
          </h2>
        </div>

        {orgFetchError && (
          <div role="alert" className="p-3.5 text-sm text-rose-200 bg-rose-500/12 border border-rose-400/30 rounded-xl">
            {orgFetchError}
          </div>
        )}
        {actionError && (
          <div role="alert" className="p-3.5 text-sm text-amber-200 bg-amber-500/12 border border-amber-400/30 rounded-xl">
            {actionError}
          </div>
        )}
        {actionMsg && (
          <div className="p-3.5 text-sm text-emerald-200 bg-emerald-500/12 border border-emerald-400/30 rounded-xl flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
            {actionMsg}
          </div>
        )}

        <div className="glass-card rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-white/[0.08]">
            <h3 className="text-sm font-semibold text-[#F8FAFC]">
              Welfare Organization Verification ({orgFetchError && orgList.length === 0 ? '—' : orgList.length})
            </h3>
          </div>
          {orgFetchError && orgList.length === 0 ? (
            <div className="p-6 text-sm text-rose-200 text-center">
              Unable to load organizations due to a Firestore query error.
            </div>
          ) : orgList.length === 0 ? (
            <div className="p-6 text-sm text-slate-400 text-center">
              No organization accounts registered in Cloud Firestore yet.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {orgList.map((org) => {
                const name = org.name;
                return (
                  <div
                    key={org.uid}
                    className="px-6 py-4 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#F8FAFC]">{name}</p>
                      <p className="text-xs text-slate-400">
                        {org.district} District{org.email ? ` · ${org.email}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span
                        className={`text-xs font-medium px-2.5 py-1 rounded-full border ${
                          org.verified
                            ? 'bg-emerald-500/12 text-emerald-300 border-emerald-400/30'
                            : 'bg-amber-500/12 text-amber-300 border-amber-400/30'
                        }`}
                      >
                        {org.verified ? 'Verified' : 'Unverified'}
                      </span>
                      <button
                        type="button"
                        disabled={busyId === org.uid}
                        onClick={() => void handleToggleVerify(org.uid, name, !org.verified)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#F8FAFC] bg-white/8 border border-white/12 rounded-lg hover:bg-white/14 cursor-pointer disabled:opacity-50"
                      >
                        {org.verified ? (
                          <>
                            <ShieldOff className="w-3.5 h-3.5 text-amber-300" />
                            Revoke
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="w-3.5 h-3.5 text-[#42D9E8]" />
                            Verify Org
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="glass-card rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-white/[0.08]">
            <h3 className="text-sm font-semibold text-[#F8FAFC]">
              All Registered Users ({allUsers.length})
            </h3>
          </div>
          {allUsers.length === 0 ? (
            <div className="p-6 text-sm text-slate-400 text-center">No users loaded.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/[0.07] bg-[#081426]/50 text-slate-400">
                    <th className="py-3 px-6">Name</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">District</th>
                    <th className="py-3 px-6 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {allUsers.map((u) => (
                    <tr key={u.uid} className="hover:bg-white/[0.03]">
                      <td className="py-3 px-6">
                        <div className="font-medium text-[#F8FAFC]">{u.displayName}</div>
                        <div className="text-slate-400">{u.email}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-300">{ROLE_LABELS[u.role]}</td>
                      <td className="py-3 px-4 text-slate-300">{u.district}</td>
                      <td className="py-3 px-6 text-right">
                        {u.verified ? (
                          <span className="text-emerald-300">Verified</span>
                        ) : (
                          <span className="text-slate-400">Standard</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (activeTab === 'map') {
    return (
      <div className="space-y-6 animate-fade-up">
        <div>
          <p className="text-xs font-medium text-[#42D9E8]">Geospatial Overview</p>
          <h2 className="text-2xl font-bold text-[#F8FAFC] mt-0.5">Karachi Needs Map</h2>
        </div>
        <KarachiNeedsMap requests={requests} resources={resources} />
      </div>
    );
  }

  if (activeTab === 'requests') {
    return (
      <div className="space-y-6 animate-fade-up">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#42D9E8]">Governance Queue</p>
            <h2 className="text-2xl font-bold text-[#F8FAFC] mt-0.5">Citywide Request Management</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search district or ID..."
                className="pl-8 pr-3 py-1.5 text-xs text-[#F8FAFC] placeholder:text-slate-500 bg-[#081426]/80 border border-white/10 rounded-lg focus:outline-none focus:border-[#42D9E8]/50"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs text-slate-200 bg-[#081426]/80 border border-white/10 rounded-lg"
            >
              <option value="all">All Statuses</option>
              {(Object.keys(STATUS_LABELS) as RequestStatus[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {actionError && (
          <div role="alert" className="p-3.5 text-sm text-amber-200 bg-amber-500/12 border border-amber-400/30 rounded-xl">
            {actionError}
          </div>
        )}
        {actionMsg && (
          <div className="p-3.5 text-sm text-emerald-200 bg-emerald-500/12 border border-emerald-400/30 rounded-xl flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
            {actionMsg}
          </div>
        )}

        <div className="glass-card rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            {loading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-12 bg-white/[0.04] rounded-xl animate-pulse" />
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="No requests found"
                description="Live Firestore requests will appear here as residents submit applications."
              />
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {filtered.map((req) => {
                  const dup = dupResults[req.id];
                  const dispatchSuggestions = dispatchResults[req.id];
                  return (
                    <div key={req.id} className="p-4 sm:px-6 space-y-2.5 hover:bg-white/[0.02]">
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-medium text-sm text-[#F8FAFC]">{req.title}</div>
                          <div className="text-[11px] font-mono text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                            <span>{req.id}</span>
                            <span>·</span>
                            <span>{req.beneficiaryLabel}</span>
                            <span>·</span>
                            <span>
                              {req.district} · {CATEGORY_LABELS[req.category]}
                            </span>
                            <span>·</span>
                            <UrgencyText urgency={req.urgency} />
                            {req.assignedVolunteerLabel && (
                              <>
                                <span>·</span>
                                <span className="text-[#42D9E8]">
                                  Vol: {req.assignedVolunteerLabel}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={dispatchBusyId === req.id}
                            onClick={() => void handleSmartDispatch(req)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#42D9E8] bg-[#42D9E8]/10 border border-[#42D9E8]/25 rounded-lg hover:bg-[#42D9E8]/20 cursor-pointer disabled:opacity-50"
                          >
                            {dispatchBusyId === req.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Sparkles className="w-3 h-3" />
                            )}
                            Suggest Volunteer
                          </button>

                          <button
                            type="button"
                            disabled={dupBusyId === req.id}
                            onClick={() => void handleDuplicateCheck(req)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 bg-white/5 border border-white/12 rounded-lg hover:bg-white/10 cursor-pointer"
                          >
                            {dupBusyId === req.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <CopyCheck className="w-3 h-3 text-[#42D9E8]" />
                            )}
                            Screen Duplicate
                          </button>

                          <select
                            aria-label={`Set status for ${req.id}`}
                            value={req.status}
                            disabled={busyId === req.id}
                            onChange={(e) =>
                              void handleStatusChange(req.id, e.target.value as RequestStatus)
                            }
                            className="px-2.5 py-1.5 text-xs text-slate-200 bg-[#081426]/85 border border-white/12 rounded-lg"
                          >
                            {(Object.keys(STATUS_LABELS) as RequestStatus[]).map((s) => (
                              <option key={s} value={s}>
                                {STATUS_LABELS[s]}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {dup && (
                        <div className="text-xs p-3 rounded-lg bg-[#081426]/70 border border-white/10 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              className={
                                dup.flagged
                                  ? 'text-amber-300 font-semibold'
                                  : 'text-emerald-300 font-semibold'
                              }
                            >
                              {dup.flagged
                                ? `Potential duplicate (${dup.riskScore}/100) — human review required`
                                : `No close duplicate found (risk score ${dup.riskScore}/100)`}
                            </span>
                            {dup.matchedRequestIds.length > 0 && (
                              <span className="text-[11px] font-mono text-slate-400">
                                Matches: {dup.matchedRequestIds.join(', ')}
                              </span>
                            )}
                          </div>
                          {dup.signals.length > 0 && (
                            <ul className="text-[11px] text-slate-300 list-disc pl-4 space-y-0.5">
                              {dup.signals.map((sig, i) => (
                                <li key={i}>{sig}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}

                      {dispatchSuggestions && (
                        <div className="text-xs p-3 rounded-lg bg-[#081426]/70 border border-[#42D9E8]/20 space-y-2">
                          <p className="font-semibold text-[#42D9E8]">
                            Ranked Volunteer Suggestions (Human Confirmation Required)
                          </p>
                          {dispatchSuggestions.length === 0 ? (
                            <p className="text-slate-400">
                              No available volunteers matched this task right now.
                            </p>
                          ) : (
                            <div className="space-y-1.5">
                              {dispatchSuggestions.map((cand) => (
                                <div
                                  key={cand.volunteerId}
                                  className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-white/[0.03] border border-white/[0.06]"
                                >
                                  <div className="min-w-0">
                                    <span className="font-medium text-[#F8FAFC]">
                                      {cand.displayName}
                                    </span>{' '}
                                    <span className="text-slate-400">
                                      ({cand.district}) · Score {cand.dispatchScore}/100
                                    </span>
                                    <p className="text-[11px] text-slate-400">{cand.rationale}</p>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={busyId === req.id}
                                    onClick={() =>
                                      void handleAssignVolunteer(
                                        req,
                                        cand.volunteerId,
                                        cand.displayName,
                                      )
                                    }
                                    className="px-2.5 py-1 text-[11px] font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-md hover:brightness-110 cursor-pointer disabled:opacity-50"
                                  >
                                    Assign
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-7 animate-fade-up">
      <div>
        <p className="text-xs font-medium text-[#42D9E8]">City Coordinator Console</p>
        <h2 className="text-2xl font-bold text-[#F8FAFC] mt-0.5">Network Analytics</h2>
      </div>

      {orgFetchError && (
        <div role="alert" className="p-3.5 text-sm text-rose-200 bg-rose-500/12 border border-rose-400/30 rounded-xl">
          {orgFetchError}
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard label="Total Users" value={metrics.totalUsers} hint="Registered accounts" icon={Users} accent="cyan" />
        <KpiCard label="Beneficiaries" value={metrics.totalBeneficiaries} hint="Households tracked" icon={Users} accent="teal" />
        <KpiCard label="Volunteers" value={metrics.activeVolunteers} hint="Registered dispatchers" icon={HandHeart} accent="emerald" />
        <KpiCard
          label="Organizations"
          value={orgFetchError && metrics.registeredOrganizations === 0 ? '—' : metrics.registeredOrganizations}
          hint={
            orgFetchError
              ? 'Read error — check Firestore'
              : metrics.registeredOrganizations === 0
                ? 'None registered yet'
                : 'Partner NGOs'
          }
          icon={Building2}
          accent={orgFetchError ? 'amber' : 'slate'}
        />
        <KpiCard label="Pending Cases" value={metrics.pendingRequests} hint="Awaiting human review" icon={Clock} accent="amber" />
        <KpiCard label="Completed" value={metrics.completedRequests} hint="Confirmed deliveries" icon={CheckCircle2} accent="emerald" />
        <KpiCard label="Inventory Units" value={metrics.inventoryUnits} hint={`${resources.length} supply lots`} icon={Package} accent="cyan" />
        <KpiCard
          label="Donations (PKR)"
          value={metrics.totalDonationsPkr.toLocaleString()}
          hint="Pledged / offline verified"
          icon={HandHeart}
          accent="teal"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 glass-card rounded-2xl p-6">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-[#F8FAFC]">Live Monthly Request Trend</h3>
            <p className="text-xs text-slate-400">
              Real Cloud Firestore submissions and completions by month
            </p>
          </div>
          {liveMonthlySeries.length < 2 ? (
            <div className="h-72 rounded-xl border border-dashed border-white/12 bg-[#081426]/45 flex flex-col items-center justify-center p-6 text-center">
              <TrendingUp className="w-6 h-6 text-[#42D9E8] mb-2 opacity-80" />
              <p className="text-sm font-medium text-[#F8FAFC]">Insufficient Multi-Month History</p>
              <p className="text-xs text-slate-400 mt-1 max-w-sm">
                {requests.length} live request(s) currently span {liveMonthlySeries.length} month
                {liveMonthlySeries.length === 1 ? ` (${liveMonthlySeries[0].month})` : ''}. A live trend line appears automatically once records span at least 2 months.
              </p>
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={liveMonthlySeries}>
                  <defs>
                    <linearGradient id="foodGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#42D9E8" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#42D9E8" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="medGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#12B8A6" stopOpacity={0.34} />
                      <stop offset="95%" stopColor="#12B8A6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B1B30',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#F8FAFC',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Area type="monotone" dataKey="submitted" name="Submitted" stroke="#12B8A6" fill="url(#medGrad)" strokeWidth={2} />
                  <Area type="monotone" dataKey="completed" name="Completed" stroke="#42D9E8" fill="url(#foodGrad)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="xl:col-span-5 glass-card rounded-2xl p-6">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-[#F8FAFC]">Live Request Distribution</h3>
            <p className="text-xs text-slate-400">Current Firestore records by category</p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={liveDistributionSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B1B30',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: '#F8FAFC',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="completed" name="Completed" fill="#42D9E8" radius={[5, 5, 0, 0]} />
                <Bar dataKey="active" name="Open / Active" fill="#12B8A6" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <KarachiNeedsMap requests={requests} resources={resources} />
    </div>
  );
}
