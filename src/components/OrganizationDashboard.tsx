import { useMemo, useState, type FormEvent } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  CopyCheck,
  Handshake,
  Loader2,
  Minus,
  Package,
  Plus,
  ShieldCheck,
  Sparkles,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import {
  listVolunteerProfilesForDispatch,
  type PublicDirectoryEntry,
} from '../lib/firestoreService';
import {
  ASSISTANCE_CATEGORY_LIST,
  CATEGORY_LABELS,
  KARACHI_DISTRICTS,
  STATUS_LABELS,
  type AssistanceCategory,
  type AssistanceRequest,
  type KarachiDistrict,
  type RequestStatus,
  type ResourceItem,
  type UserProfile,
} from '../types/khidmat';
import type { CommunityAlertRecord, DonationRecord, DonationStatus, NotificationRecord } from '../types/domain';
import { DonationsPanel } from './DonationsPanel';
import { AlertsPanel } from './AlertsPanel';
import { EmptyState, KpiCard, StatusBadge, UrgencyText } from './ui/MotionPrimitives';

interface MatchSuggestion {
  resourceId: string;
  resourceName: string;
  district: string;
  matchScore: number;
  rationale: string;
}

interface DispatchSuggestion {
  volunteerId: string;
  displayName: string;
  district: string;
  dispatchScore: number;
  rationale: string;
}

interface DuplicateResult {
  flagged: boolean;
  riskScore: number;
  matchedRequestIds: string[];
  signals: string[];
}

interface OrganizationDashboardProps {
  profile: UserProfile;
  activeTab: string;
  requests: AssistanceRequest[];
  resources: ResourceItem[];
  volunteers: PublicDirectoryEntry[];
  donations: DonationRecord[];
  notifications: NotificationRecord[];
  alerts: CommunityAlertRecord[];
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
        | 'rejectionReason'
      >
    >,
  ) => Promise<void>;
  onAddResource: (item: {
    name: string;
    category: AssistanceCategory;
    district: KarachiDistrict;
    quantity: number;
    unit: string;
    lowStockThreshold: number;
    expiresAt?: string;
    batchCode?: string;
  }) => Promise<void>;
  onAdjustQuantity: (resourceId: string, nextQuantity: number) => Promise<void>;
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
}

const INPUT_CLASS =
  'w-full px-3 py-2 text-sm text-[#F8FAFC] placeholder:text-slate-500 bg-[#081426]/85 border border-white/12 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#42D9E8]/40 focus:border-[#42D9E8]/60';

function daysUntil(dateIso?: string): number | null {
  if (!dateIso) return null;
  const parsed = Date.parse(dateIso);
  if (Number.isNaN(parsed)) return null;
  return Math.ceil((parsed - Date.now()) / (24 * 60 * 60 * 1000));
}

export function OrganizationDashboard({
  profile,
  activeTab,
  requests,
  resources,
  volunteers,
  donations,
  notifications,
  alerts,
  loading,
  onUpdateRequest,
  onAddResource,
  onAdjustQuantity,
  onCreateDonation,
  onUpdateDonationStatus,
  onMarkNotificationRead,
  onPublishAlert,
  onToggleAlert,
}: OrganizationDashboardProps) {
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [matchResults, setMatchResults] = useState<Record<string, MatchSuggestion[]>>({});
  const [dispatchResults, setDispatchResults] = useState<Record<string, DispatchSuggestion[]>>({});
  const [dupResults, setDupResults] = useState<Record<string, DuplicateResult>>({});
  const [intelBusyKey, setIntelBusyKey] = useState<string | null>(null);

  const [declineTarget, setDeclineTarget] = useState<AssistanceRequest | null>(null);
  const [declineReason, setDeclineReason] = useState('');
  const [declineBusy, setDeclineBusy] = useState(false);

  const [resName, setResName] = useState('');
  const [resCategory, setResCategory] = useState<AssistanceCategory>('food');
  const [resDistrict, setResDistrict] = useState<KarachiDistrict>(profile.district);
  const [resQty, setResQty] = useState(50);
  const [resUnit, setResUnit] = useState('boxes');
  const [resThreshold, setResThreshold] = useState(20);
  const [resExpiresAt, setResExpiresAt] = useState('');
  const [resBatchCode, setResBatchCode] = useState('');
  const [addingRes, setAddingRes] = useState(false);

  const orgName = profile.organizationName || profile.displayName;

  const filteredRequests = useMemo(
    () => requests.filter((r) => statusFilter === 'all' || r.status === statusFilter),
    [requests, statusFilter],
  );

  const lowStockCount = useMemo(
    () => resources.filter((item) => item.quantity <= item.lowStockThreshold).length,
    [resources],
  );

  const liveDistributionSeries = useMemo(() => {
    return ASSISTANCE_CATEGORY_LIST.map((cat) => ({
      name: CATEGORY_LABELS[cat],
      completed: requests.filter((r) => r.category === cat && r.status === 'completed').length,
      active: requests.filter(
        (r) => r.category === cat && (r.status === 'matched' || r.status === 'in_progress'),
      ).length,
    }));
  }, [requests]);

  const handleVerifyAndMatch = async (req: AssistanceRequest) => {
    setBusyId(req.id);
    setFeedback(null);
    setActionError(null);
    try {
      await onUpdateRequest(req.id, {
        status: 'matched',
        humanVerified: true,
        matchedOrgId: profile.uid,
        matchedOrgName: orgName,
      });
      setFeedback(`Request ${req.id} verified and matched to ${orgName}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update request.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDecline = async (e: FormEvent) => {
    e.preventDefault();
    if (!declineTarget) return;
    if (declineReason.trim().length < 4) {
      setActionError('Please enter a clear human review reason (at least 4 characters).');
      return;
    }
    setDeclineBusy(true);
    setActionError(null);
    try {
      await onUpdateRequest(declineTarget.id, {
        status: 'rejected',
        humanVerified: true,
        rejectionReason: declineReason.trim(),
      });
      setFeedback(`Request ${declineTarget.id} declined after human review.`);
      setDeclineTarget(null);
      setDeclineReason('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to decline request.');
    } finally {
      setDeclineBusy(false);
    }
  };

  const handleSmartMatch = async (req: AssistanceRequest) => {
    setIntelBusyKey(`match-${req.id}`);
    setActionError(null);
    try {
      const res = await fetch('/api/intelligence/match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request: {
            id: req.id,
            category: req.category,
            district: req.district,
            householdSize: req.householdSize,
            urgency: req.urgency,
          },
          resources: resources.map((item) => ({
            id: item.id,
            ownerId: item.ownerId,
            orgName: item.orgName.length >= 2 ? item.orgName : 'Partner Hub',
            name: item.name,
            category: item.category,
            district: item.district,
            quantity: item.quantity,
            unit: item.unit,
            lowStockThreshold: item.lowStockThreshold,
            expiresAt: item.expiresAt,
          })),
        }),
      });
      const data = (await res.json()) as { matches?: MatchSuggestion[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Smart match failed.');
      setMatchResults((prev) => ({ ...prev, [req.id]: data.matches || [] }));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to run smart matching.');
    } finally {
      setIntelBusyKey(null);
    }
  };

  const handleSmartDispatch = async (req: AssistanceRequest) => {
    setIntelBusyKey(`dispatch-${req.id}`);
    setActionError(null);
    try {
      const savedProfiles = await listVolunteerProfilesForDispatch().catch(() => []);
      const profileByUid = new Map(savedProfiles.map((p) => [p.uid, p]));

      const candidateVolunteers = volunteers.map((v) => {
        const saved = profileByUid.get(v.uid);
        return {
          uid: v.uid,
          displayName: (saved?.displayName || v.displayName).length >= 2
            ? (saved?.displayName || v.displayName)
            : 'Volunteer',
          district: saved?.district || v.district,
          skills: saved && saved.skills.length > 0 ? saved.skills : ['community support'],
          availability: saved?.availability || 'available',
          hasVehicle: saved ? saved.hasVehicle : false,
          completedTasksCount: saved ? saved.completedTasksCount : 0,
          activeAssignmentsCount: requests.filter(
            (r) => r.assignedVolunteerId === v.uid && r.status === 'in_progress',
          ).length,
        };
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
          volunteers: candidateVolunteers,
        }),
      });
      const data = (await res.json()) as { candidates?: DispatchSuggestion[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Smart dispatch failed.');
      setDispatchResults((prev) => ({ ...prev, [req.id]: data.candidates || [] }));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to run smart dispatch.');
    } finally {
      setIntelBusyKey(null);
    }
  };

  const handleDuplicateCheck = async (req: AssistanceRequest) => {
    setIntelBusyKey(`dup-${req.id}`);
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
      setActionError(err instanceof Error ? err.message : 'Unable to run duplicate screening.');
    } finally {
      setIntelBusyKey(null);
    }
  };

  const handleAssignVolunteer = async (req: AssistanceRequest, volunteerId: string) => {
    const vol = volunteers.find((v) => v.uid === volunteerId);
    if (!vol) return;
    setBusyId(req.id);
    setFeedback(null);
    setActionError(null);
    try {
      await onUpdateRequest(req.id, {
        status: 'in_progress',
        humanVerified: true,
        matchedOrgId: req.matchedOrgId || profile.uid,
        matchedOrgName: req.matchedOrgName || orgName,
        assignedVolunteerId: vol.uid,
        assignedVolunteerLabel: vol.displayName,
      });
      setFeedback(`Assigned volunteer ${vol.displayName} to ${req.id}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to assign volunteer.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAddResource = async (e: FormEvent) => {
    e.preventDefault();
    if (resName.trim().length < 2) return;
    setAddingRes(true);
    setFeedback(null);
    setActionError(null);
    try {
      await onAddResource({
        name: resName.trim(),
        category: resCategory,
        district: resDistrict,
        quantity: Math.max(0, resQty),
        unit: resUnit.trim() || 'units',
        lowStockThreshold: Math.max(0, resThreshold),
        expiresAt: resExpiresAt || undefined,
        batchCode: resBatchCode.trim() || undefined,
      });
      setResName('');
      setResQty(50);
      setResExpiresAt('');
      setResBatchCode('');
      setFeedback('Inventory item saved to Cloud Firestore.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to add inventory item.');
    } finally {
      setAddingRes(false);
    }
  };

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
      <AlertsPanel
        profile={profile}
        notifications={notifications}
        alerts={alerts}
        canPublishAlerts={true}
        onMarkRead={onMarkNotificationRead}
        onPublishAlert={onPublishAlert}
        onToggleAlert={onToggleAlert}
      />
    );
  }

  if (activeTab === 'distribution') {
    return (
      <div className="space-y-6 animate-fade-up">
        <div>
          <p className="text-xs font-medium text-[#42D9E8]">Distribution Analytics</p>
          <h2 className="text-2xl font-bold text-[#F8FAFC] mt-0.5">Category Fulfillment</h2>
        </div>

        <div className="glass-card rounded-2xl p-6">
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={liveDistributionSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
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
                <Legend wrapperStyle={{ fontSize: '12px', color: '#CBD5E1' }} />
                <Bar dataKey="completed" name="Completed" fill="#42D9E8" radius={[6, 6, 0, 0]} />
                <Bar dataKey="active" name="Matched / Active" fill="#12B8A6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'resources') {
    return (
      <div className="space-y-6 animate-fade-up">
        <div>
          <p className="text-xs font-medium text-[#42D9E8]">Supply Coordination</p>
          <h2 className="text-2xl font-bold text-[#F8FAFC] mt-0.5">Resource Inventory</h2>
        </div>

        {actionError && (
          <div role="alert" className="p-3.5 text-sm text-amber-200 bg-amber-500/12 border border-amber-400/30 rounded-xl">
            {actionError}
          </div>
        )}
        {feedback && (
          <div className="p-3.5 text-sm text-emerald-200 bg-emerald-500/12 border border-emerald-400/30 rounded-xl flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
            {feedback}
          </div>
        )}

        <form onSubmit={(e) => void handleAddResource(e)} className="glass-panel rounded-2xl p-5 sm:p-6 space-y-4">
          <h3 className="text-sm font-semibold text-[#F8FAFC]">Add Supply Lot</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <div className="lg:col-span-2">
              <label htmlFor="res-name" className="block text-xs font-medium text-slate-300 mb-1">
                Item Name
              </label>
              <input
                id="res-name"
                type="text"
                required
                value={resName}
                onChange={(e) => setResName(e.target.value)}
                placeholder="e.g. Dry Ration Box (30kg)"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="res-cat" className="block text-xs font-medium text-slate-300 mb-1">
                Category
              </label>
              <select
                id="res-cat"
                value={resCategory}
                onChange={(e) => setResCategory(e.target.value as AssistanceCategory)}
                className={INPUT_CLASS}
              >
                {ASSISTANCE_CATEGORY_LIST.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="res-dist" className="block text-xs font-medium text-slate-300 mb-1">
                District
              </label>
              <select
                id="res-dist"
                value={resDistrict}
                onChange={(e) => setResDistrict(e.target.value as KarachiDistrict)}
                className={INPUT_CLASS}
              >
                {KARACHI_DISTRICTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="res-qty" className="block text-xs font-medium text-slate-300 mb-1">
                Qty / Unit
              </label>
              <div className="flex gap-1.5">
                <input
                  id="res-qty"
                  type="number"
                  min={0}
                  value={resQty}
                  onChange={(e) => setResQty(Number(e.target.value))}
                  className={`${INPUT_CLASS} w-20 tabular-nums`}
                />
                <input
                  type="text"
                  aria-label="Unit"
                  value={resUnit}
                  onChange={(e) => setResUnit(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={addingRes}
              className="px-4 py-2 text-sm font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-xl hover:brightness-110 transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {addingRes ? 'Saving...' : 'Add Item'}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div>
              <label htmlFor="res-threshold" className="block text-xs text-slate-400 mb-1">
                Low-stock threshold
              </label>
              <input
                id="res-threshold"
                type="number"
                min={0}
                value={resThreshold}
                onChange={(e) => setResThreshold(Number(e.target.value))}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="res-batch" className="block text-xs text-slate-400 mb-1">
                Batch code (optional)
              </label>
              <input
                id="res-batch"
                type="text"
                maxLength={64}
                value={resBatchCode}
                onChange={(e) => setResBatchCode(e.target.value)}
                placeholder="e.g. KR-2026-04"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="res-expiry" className="block text-xs text-slate-400 mb-1">
                Expiry date (optional)
              </label>
              <input
                id="res-expiry"
                type="date"
                value={resExpiresAt}
                onChange={(e) => setResExpiresAt(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>
        </form>

        <div className="glass-card rounded-2xl overflow-hidden">
          {resources.length === 0 ? (
            <EmptyState
              icon={Package}
              title="No inventory logged yet"
              description="Record your organization’s available stock above to guide accurate matching."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.07] bg-[#081426]/50 text-[11px] font-medium text-slate-400">
                    <th className="py-3 px-6">Supply Item</th>
                    <th className="py-3 px-4">Category & District</th>
                    <th className="py-3 px-4">Stock Level</th>
                    <th className="py-3 px-6 text-right">Adjust</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] text-sm">
                  {resources.map((item) => {
                    const isLow = item.quantity <= item.lowStockThreshold;
                    const dLeft = daysUntil(item.expiresAt);
                    const expiringSoon = dLeft !== null && dLeft <= 30;
                    return (
                      <tr key={item.id} className="hover:bg-white/[0.03] transition-colors">
                        <td className="py-3.5 px-6">
                          <div className="font-medium text-[#F8FAFC]">{item.name}</div>
                          <div className="text-xs text-slate-400">
                            {item.orgName}
                            {item.batchCode ? ` · Batch ${item.batchCode}` : ''}
                            {item.expiresAt ? ` · Exp ${item.expiresAt}` : ''}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-300 whitespace-nowrap">
                          {CATEGORY_LABELS[item.category]} · {item.district}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-semibold text-[#F8FAFC] tabular-nums">
                              {item.quantity} {item.unit}
                            </span>
                            {isLow && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-300">
                                <AlertTriangle className="w-3.5 h-3.5" /> Low stock
                              </span>
                            )}
                            {expiringSoon && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-300">
                                {dLeft <= 0 ? 'Expired' : `Exp. in ${dLeft}d`}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-6 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-label={`Decrease ${item.name}`}
                              onClick={() =>
                                void onAdjustQuantity(item.id, Math.max(0, item.quantity - 5))
                              }
                              className="p-1.5 rounded-lg border border-white/12 bg-white/[0.05] hover:bg-white/[0.12] text-slate-200 cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Increase ${item.name}`}
                              onClick={() => void onAdjustQuantity(item.id, item.quantity + 5)}
                              className="p-1.5 rounded-lg border border-white/12 bg-white/[0.05] hover:bg-white/[0.12] text-slate-200 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-7 animate-fade-up">
      <div>
        <p className="text-xs font-medium text-[#42D9E8]">Welfare Organization Portal</p>
        <h2 className="text-2xl font-bold text-[#F8FAFC] mt-0.5">{orgName}</h2>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Awaiting Review"
          value={
            requests.filter(
              (r) =>
                r.status === 'pending' ||
                r.status === 'under_review' ||
                r.status === 'needs_human_review',
            ).length
          }
          hint="Require human check"
          icon={ClipboardList}
          accent="amber"
        />
        <KpiCard
          label="Matched Cases"
          value={requests.filter((r) => r.status === 'matched').length}
          hint="Ready for dispatch"
          icon={Handshake}
          accent="cyan"
        />
        <KpiCard
          label="In Delivery"
          value={requests.filter((r) => r.status === 'in_progress').length}
          hint="Assigned volunteers"
          icon={Truck}
          accent="teal"
        />
        <KpiCard
          label="Low Stock Alerts"
          value={lowStockCount}
          hint={`${resources.length} supply lots tracked`}
          icon={AlertTriangle}
          accent={lowStockCount > 0 ? 'amber' : 'emerald'}
        />
      </div>

      {actionError && (
        <div role="alert" className="p-3.5 text-sm text-amber-200 bg-amber-500/12 border border-amber-400/30 rounded-xl">
          {actionError}
        </div>
      )}
      {feedback && (
        <div className="p-3.5 text-sm text-emerald-200 bg-emerald-500/12 border border-emerald-400/30 rounded-xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
          {feedback}
        </div>
      )}

      <section className="glass-card rounded-2xl overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#F8FAFC]">Incoming Request Queue</h3>
            <p className="text-xs text-slate-400">
              AI tools assist with matching, dispatch, and duplicate screening — humans decide.
            </p>
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs text-slate-200 bg-[#081426]/80 border border-white/10 rounded-lg"
          >
            <option value="all">All Statuses</option>
            {(Object.keys(STATUS_LABELS) as RequestStatus[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-14 bg-white/[0.04] rounded-xl animate-pulse" />
              ))}
            </div>
          ) : filteredRequests.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No matching requests"
              description="Requests submitted by Karachi residents will appear here live for human review."
            />
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {filteredRequests.map((req) => {
                const matches = matchResults[req.id];
                const dispatch = dispatchResults[req.id];
                const dup = dupResults[req.id];
                return (
                  <div key={req.id} className="p-5 sm:px-6 space-y-3 hover:bg-white/[0.02]">
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm text-[#F8FAFC]">{req.title}</span>
                          <StatusBadge status={req.status} />
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1 font-mono flex items-center gap-1.5 flex-wrap">
                          <span>{req.id}</span>
                          <span>·</span>
                          <span>{req.beneficiaryLabel}</span>
                          <span>·</span>
                          <span>
                            {req.district}
                            {req.area ? ` (${req.area})` : ''}
                          </span>
                          <span>·</span>
                          <span>{CATEGORY_LABELS[req.category]}</span>
                          <span>·</span>
                          <span>{req.householdSize} members</span>
                          <span>·</span>
                          <UrgencyText urgency={req.urgency} />
                        </div>
                        {req.aiTriageNote && (
                          <p className="mt-1.5 text-xs text-slate-400">Note: {req.aiTriageNote}</p>
                        )}
                        {req.rejectionReason && (
                          <p className="mt-1 text-xs text-rose-300">
                            Declined reason: {req.rejectionReason}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={intelBusyKey === `dup-${req.id}`}
                          onClick={() => void handleDuplicateCheck(req)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 bg-white/5 border border-white/12 rounded-lg hover:bg-white/10 cursor-pointer disabled:opacity-50"
                        >
                          {intelBusyKey === `dup-${req.id}` ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <CopyCheck className="w-3 h-3 text-[#42D9E8]" />
                          )}
                          Duplicate Check
                        </button>
                        <button
                          type="button"
                          disabled={intelBusyKey === `match-${req.id}`}
                          onClick={() => void handleSmartMatch(req)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#42D9E8] bg-[#42D9E8]/10 border border-[#42D9E8]/25 rounded-lg hover:bg-[#42D9E8]/20 cursor-pointer disabled:opacity-50"
                        >
                          {intelBusyKey === `match-${req.id}` ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Sparkles className="w-3 h-3" />
                          )}
                          Smart Match
                        </button>

                        {req.status === 'pending' ||
                        req.status === 'under_review' ||
                        req.status === 'needs_human_review' ? (
                          <>
                            <button
                              type="button"
                              disabled={busyId === req.id}
                              onClick={() => void handleVerifyAndMatch(req)}
                              className="px-3 py-1.5 text-xs font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-lg hover:brightness-110 cursor-pointer disabled:opacity-50"
                            >
                              Verify & Match
                            </button>
                            <button
                              type="button"
                              disabled={busyId === req.id}
                              onClick={() => {
                                setDeclineTarget(req);
                                setDeclineReason('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-300 bg-rose-500/12 border border-rose-400/25 rounded-lg hover:bg-rose-500/20 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Decline
                            </button>
                          </>
                        ) : req.status === 'completed' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300">
                            <ShieldCheck className="w-3.5 h-3.5" /> Delivered
                          </span>
                        ) : req.status === 'rejected' || req.status === 'cancelled' ? null : (
                          <>
                            <button
                              type="button"
                              disabled={intelBusyKey === `dispatch-${req.id}`}
                              onClick={() => void handleSmartDispatch(req)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-teal-200 bg-teal-500/12 border border-teal-400/25 rounded-lg hover:bg-teal-500/20 cursor-pointer"
                            >
                              <Truck className="w-3 h-3" />
                              Suggest Volunteer
                            </button>
                            {volunteers.length > 0 && (
                              <select
                                aria-label={`Assign volunteer to ${req.id}`}
                                value={req.assignedVolunteerId || ''}
                                disabled={busyId === req.id}
                                onChange={(e) => void handleAssignVolunteer(req, e.target.value)}
                                className="px-2.5 py-1.5 text-xs text-slate-200 bg-[#081426]/85 border border-white/12 rounded-lg"
                              >
                                <option value="">Assign volunteer...</option>
                                {volunteers.map((vol) => (
                                  <option key={vol.uid} value={vol.uid}>
                                    {vol.displayName} ({vol.district})
                                  </option>
                                ))}
                              </select>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {dup && (
                      <div className="p-3 rounded-xl bg-[#081426]/80 border border-white/10 text-xs">
                        <span className={dup.flagged ? 'text-amber-300 font-semibold' : 'text-emerald-300 font-semibold'}>
                          Duplicate Check: {dup.flagged ? `Flagged (${dup.riskScore}/100)` : 'No close duplicates found'}
                        </span>
                        <span className="text-slate-400 ml-2">
                          Advisory only — human review required before declining.
                        </span>
                        {dup.signals.length > 0 && (
                          <p className="mt-1 text-slate-300">Signals: {dup.signals.join('; ')}</p>
                        )}
                        {dup.matchedRequestIds.length > 0 && (
                          <p className="mt-1 text-slate-400 font-mono">
                            Similar IDs: {dup.matchedRequestIds.join(', ')}
                          </p>
                        )}
                      </div>
                    )}

                    {matches && (
                      <div className="p-3 rounded-xl bg-[#081426]/80 border border-[#12B8A6]/25 text-xs space-y-1">
                        <p className="font-semibold text-[#42D9E8]">Smart Resource Match Suggestions</p>
                        {matches.length === 0 ? (
                          <p className="text-slate-400">No inventory stock matches found. Consider adding supply lots or waitlisting.</p>
                        ) : (
                          matches.slice(0, 3).map((m) => (
                            <p key={m.resourceId} className="text-slate-300">
                              • <strong className="text-[#F8FAFC]">{m.resourceName}</strong> ({m.district}) — Score {m.matchScore}/100 · {m.rationale}
                            </p>
                          ))
                        )}
                      </div>
                    )}

                    {dispatch && (
                      <div className="p-3 rounded-xl bg-[#081426]/80 border border-teal-400/25 text-xs space-y-1">
                        <p className="font-semibold text-teal-300">Smart Volunteer Dispatch Suggestions</p>
                        {dispatch.length === 0 ? (
                          <p className="text-slate-400">No registered volunteers available yet.</p>
                        ) : (
                          dispatch.slice(0, 3).map((v) => (
                            <div key={v.volunteerId} className="flex flex-wrap items-center justify-between gap-2 text-slate-300">
                              <span>
                                • <strong className="text-[#F8FAFC]">{v.displayName}</strong> ({v.district}) — Score {v.dispatchScore}/100
                                {v.rationale ? <span className="text-slate-400"> · {v.rationale}</span> : null}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleAssignVolunteer(req, v.volunteerId)}
                                className="text-[11px] font-semibold text-[#42D9E8] hover:underline cursor-pointer"
                              >
                                Assign
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {declineTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#040B16]/80 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleConfirmDecline(e)}
            className="w-full max-w-md rounded-2xl bg-[#0B1B30] border border-white/15 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#F8FAFC]">Decline Request (Human Review)</h3>
              <button
                type="button"
                onClick={() => setDeclineTarget(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300">
              Record a respectful, clear reason for declining{' '}
              <strong className="text-[#F8FAFC]">{declineTarget.id}</strong>. This note is visible to the beneficiary.
            </p>
            <textarea
              rows={3}
              required
              minLength={4}
              maxLength={400}
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
              placeholder="e.g., Outside current distribution area; redirected to district hub."
              className={INPUT_CLASS}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeclineTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-300 bg-white/5 border border-white/10 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={declineBusy}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 rounded-xl hover:bg-rose-500 cursor-pointer disabled:opacity-60"
              >
                {declineBusy ? 'Saving...' : 'Confirm Decline'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
