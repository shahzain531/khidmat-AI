import { useMemo, useState, type FormEvent } from 'react';
import {
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit3,
  Handshake,
  Loader2,
  PlusCircle,
  Search,
  ShieldCheck,
  Sparkles,
  UserCog,
  X,
  XCircle,
} from 'lucide-react';
import type { PublicDirectoryEntry } from '../lib/firestoreService';
import {
  ASSISTANCE_CATEGORY_LIST,
  CATEGORY_LABELS,
  KARACHI_DISTRICTS,
  STATUS_LABELS,
  URGENCY_LABELS,
  type AssistanceCategory,
  type AssistanceRequest,
  type AssistantRequestDraft,
  type KarachiDistrict,
  type RequestStatus,
  type UrgencyLevel,
  type UserProfile,
} from '../types/khidmat';
import type { CommunityAlertRecord, NotificationRecord } from '../types/domain';
import { WelfareAssistant } from './WelfareAssistant';
import { AlertsPanel } from './AlertsPanel';
import { EmptyState, KpiCard, StatusBadge, UrgencyText } from './ui/MotionPrimitives';

interface BeneficiaryDashboardProps {
  profile: UserProfile;
  activeTab: string;
  requests: AssistanceRequest[];
  organizations: PublicDirectoryEntry[];
  notifications: NotificationRecord[];
  alerts: CommunityAlertRecord[];
  loading: boolean;
  onCreateRequest: (payload: {
    category: AssistanceCategory;
    title: string;
    description: string;
    district: KarachiDistrict;
    area?: string;
    householdSize: number;
    urgency: UrgencyLevel;
    aiTriageNote?: string;
  }) => Promise<void>;
  onEditRequest: (
    requestId: string,
    patch: {
      title: string;
      description: string;
      district: KarachiDistrict;
      area?: string;
      householdSize: number;
      urgency: UrgencyLevel;
    },
  ) => Promise<void>;
  onCancelRequest: (requestId: string) => Promise<void>;
  onUpdateProfile: (patch: {
    displayName: string;
    district: KarachiDistrict;
    phone?: string;
  }) => Promise<void>;
  onMarkNotificationRead: (id: string) => Promise<void>;
  onNavigateTab: (tab: string) => void;
}

const INPUT_CLASS =
  'w-full px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-500 bg-[#081426]/85 border border-white/12 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#42D9E8]/40 focus:border-[#42D9E8]/60';

export function BeneficiaryDashboard({
  profile,
  activeTab,
  requests,
  organizations,
  notifications,
  alerts,
  loading,
  onCreateRequest,
  onEditRequest,
  onCancelRequest,
  onUpdateProfile,
  onMarkNotificationRead,
  onNavigateTab,
}: BeneficiaryDashboardProps) {
  const [category, setCategory] = useState<AssistanceCategory>('food');
  const [district, setDistrict] = useState<KarachiDistrict>(profile.district);
  const [area, setArea] = useState('');
  const [householdSize, setHouseholdSize] = useState(4);
  const [urgency, setUrgency] = useState<UrgencyLevel>('medium');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [aiNote, setAiNote] = useState('');
  const [triageLoading, setTriageLoading] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [editingReq, setEditingReq] = useState<AssistanceRequest | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editDistrict, setEditDistrict] = useState<KarachiDistrict>(profile.district);
  const [editArea, setEditArea] = useState('');
  const [editHousehold, setEditHousehold] = useState(4);
  const [editUrgency, setEditUrgency] = useState<UrgencyLevel>('medium');
  const [editBusy, setEditBusy] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<AssistanceRequest | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);

  const [profName, setProfName] = useState(profile.displayName);
  const [profDistrict, setProfDistrict] = useState<KarachiDistrict>(profile.district);
  const [profPhone, setProfPhone] = useState(profile.phone || '');
  const [profSaving, setProfSaving] = useState(false);
  const [profMsg, setProfMsg] = useState<string | null>(null);
  const [profError, setProfError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const myRequests = useMemo(
    () => requests.filter((r) => r.beneficiaryId === profile.uid),
    [requests, profile.uid],
  );

  const knownOrgRefs = useMemo(
    () =>
      organizations.map((o) => ({
        name: o.organizationName || o.displayName,
        district: o.district,
        verified: o.verified,
      })),
    [organizations],
  );

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return myRequests.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (
        q &&
        !r.title.toLowerCase().includes(q) &&
        !r.id.toLowerCase().includes(q) &&
        !r.district.toLowerCase().includes(q) &&
        !(r.area || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [myRequests, search, statusFilter]);

  const stats = useMemo(() => {
    const pending = myRequests.filter(
      (r) =>
        r.status === 'pending' ||
        r.status === 'under_review' ||
        r.status === 'needs_human_review',
    ).length;
    const matched = myRequests.filter(
      (r) => r.status === 'matched' || r.status === 'in_progress',
    ).length;
    const completed = myRequests.filter((r) => r.status === 'completed').length;
    return { total: myRequests.length, pending, matched, completed };
  }, [myRequests]);

  const handleGenerateIntakeNote = async () => {
    if (title.trim().length < 4 || description.trim().length < 10) {
      setFormError('Enter a short title and description before preparing an intake note.');
      return;
    }
    setFormError(null);
    setTriageLoading(true);
    try {
      const res = await fetch('/api/triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          title: title.trim(),
          description: description.trim(),
          district,
          householdSize,
        }),
      });
      const data = (await res.json()) as {
        summaryNote?: string;
        suggestedUrgency?: UrgencyLevel;
        recommendedResourceType?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Could not generate intake note.');
      if (data.suggestedUrgency) setUrgency(data.suggestedUrgency);
      const formatted = [
        data.summaryNote,
        data.recommendedResourceType ? `Suggested kit: ${data.recommendedResourceType}` : '',
      ]
        .filter(Boolean)
        .join(' ');
      setAiNote(formatted);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to generate intake note.');
    } finally {
      setTriageLoading(false);
    }
  };

  const handleRequestSubmitStep = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessMsg(null);
    if (title.trim().length < 4) {
      setFormError('Please provide a clear title (at least 4 characters).');
      return;
    }
    if (description.trim().length < 10) {
      setFormError('Please describe the assistance needed (at least 10 characters).');
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirmSubmit = async () => {
    setSubmitting(true);
    setFormError(null);
    try {
      await onCreateRequest({
        category,
        title: title.trim(),
        description: description.trim(),
        district,
        area: area.trim() || undefined,
        householdSize,
        urgency,
        aiTriageNote: aiNote.trim() || undefined,
      });
      setTitle('');
      setDescription('');
      setArea('');
      setAiNote('');
      setConfirmOpen(false);
      setSuccessMsg('Request submitted and queued for human caseworker review.');
    } catch (err) {
      setConfirmOpen(false);
      setFormError(err instanceof Error ? err.message : 'Could not submit request. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitAssistantDraft = async (draft: AssistantRequestDraft) => {
    await onCreateRequest({
      category: draft.category,
      title: draft.title,
      description: draft.description,
      district: draft.district,
      area: draft.area,
      householdSize: draft.householdSize,
      urgency: draft.urgency,
      aiTriageNote: 'Drafted with AI Assistant and explicitly confirmed by beneficiary.',
    });
  };

  const openEditModal = (req: AssistanceRequest) => {
    setEditingReq(req);
    setEditTitle(req.title);
    setEditDesc(req.description);
    setEditDistrict(req.district);
    setEditArea(req.area || '');
    setEditHousehold(req.householdSize);
    setEditUrgency(req.urgency);
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingReq) return;
    setEditBusy(true);
    try {
      await onEditRequest(editingReq.id, {
        title: editTitle,
        description: editDesc,
        district: editDistrict,
        area: editArea,
        householdSize: editHousehold,
        urgency: editUrgency,
      });
      setEditingReq(null);
    } finally {
      setEditBusy(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelBusy(true);
    try {
      await onCancelRequest(cancelTarget.id);
      setCancelTarget(null);
    } finally {
      setCancelBusy(false);
    }
  };

  const handleProfileSave = async (e: FormEvent) => {
    e.preventDefault();
    setProfError(null);
    setProfMsg(null);
    if (profName.trim().length < 2) {
      setProfError('Display name must be at least 2 characters.');
      return;
    }
    setProfSaving(true);
    try {
      await onUpdateProfile({
        displayName: profName.trim(),
        district: profDistrict,
        phone: profPhone.trim() || undefined,
      });
      setProfMsg('Profile updated in Cloud Firestore.');
    } catch (err) {
      setProfError(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setProfSaving(false);
    }
  };

  if (activeTab === 'assistant') {
    return (
      <WelfareAssistant
        role="beneficiary"
        knownOrgs={knownOrgRefs}
        onSubmitDraft={handleSubmitAssistantDraft}
      />
    );
  }

  if (activeTab === 'alerts') {
    return (
      <AlertsPanel
        profile={profile}
        notifications={notifications}
        alerts={alerts}
        canPublishAlerts={false}
        onMarkRead={onMarkNotificationRead}
        onPublishAlert={async () => {}}
      />
    );
  }

  if (activeTab === 'profile') {
    return (
      <div className="max-w-2xl space-y-6 animate-fade-up">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#12B8A6]/15 border border-[#12B8A6]/30 flex items-center justify-center">
            <UserCog className="w-5 h-5 text-[#42D9E8]" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-[#F8FAFC]">My Beneficiary Profile</h2>
            <p className="text-xs text-slate-400">
              Private account settings isolated to you and administrators.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleProfileSave(e)} className="glass-panel rounded-2xl p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Full Name</label>
            <input
              type="text"
              value={profName}
              onChange={(e) => setProfName(e.target.value)}
              maxLength={100}
              className={INPUT_CLASS}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Primary Karachi District
              </label>
              <select
                value={profDistrict}
                onChange={(e) => setProfDistrict(e.target.value as KarachiDistrict)}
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
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Phone (Optional)
              </label>
              <input
                type="tel"
                value={profPhone}
                onChange={(e) => setProfPhone(e.target.value)}
                maxLength={24}
                placeholder="03XX-XXXXXXX"
                className={INPUT_CLASS}
              />
            </div>
          </div>

          {profError && (
            <div className="p-3 text-xs text-rose-200 bg-rose-500/12 border border-rose-400/30 rounded-xl">
              {profError}
            </div>
          )}
          {profMsg && (
            <div className="p-3 text-xs text-emerald-200 bg-emerald-500/12 border border-emerald-400/30 rounded-xl">
              {profMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={profSaving}
            className="px-5 py-2.5 text-sm font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-xl hover:brightness-110 cursor-pointer disabled:opacity-60"
          >
            {profSaving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>
      </div>
    );
  }

  if (activeTab === 'organizations') {
    return (
      <div className="space-y-6 animate-fade-up">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-[#F8FAFC]">Partner Organizations</h2>
            <p className="text-xs text-slate-400 mt-1">
              Registered Karachi welfare organizations in Cloud Firestore.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('submit')}
            className="px-4 py-2 text-xs font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-xl hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
          >
            New Request
          </button>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {[1, 2].map((i) => (
              <div key={i} className="h-32 glass-card rounded-2xl animate-pulse" />
            ))}
          </div>
        ) : organizations.length === 0 ? (
          <div className="glass-card rounded-2xl">
            <EmptyState
              icon={Building2}
              title="No organizations registered yet"
              description="Partner organizations will appear here as soon as they join the network."
              actionLabel="Submit a Request"
              onAction={() => onNavigateTab('submit')}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {organizations.map((org) => (
              <article
                key={org.uid}
                className="glass-card glass-card-interactive rounded-2xl p-6 flex flex-col justify-between"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="text-base font-semibold text-[#F8FAFC]">
                      {org.organizationName || org.displayName}
                    </h3>
                    <p className="text-xs text-slate-400 mt-1">
                      {org.district} District ·{' '}
                      {org.verified ? (
                        <span className="text-[#42D9E8] font-medium">Verified Partner</span>
                      ) : (
                        'Pending review'
                      )}
                    </p>
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-teal-500/15 border border-teal-400/25 flex items-center justify-center text-[#2DD4BF] shrink-0">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-5 pt-4 border-t border-white/[0.08] flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() => onNavigateTab('submit')}
                    className="text-xs font-semibold text-[#42D9E8] hover:text-white cursor-pointer"
                  >
                    Request assistance →
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (activeTab === 'submit') {
    return (
      <div className="max-w-3xl space-y-6 animate-fade-up">
        <div>
          <h2 className="text-xl font-bold text-[#F8FAFC]">Submit Assistance Request</h2>
          <p className="text-xs text-slate-400 mt-1">
            Private to you and assigned human caseworkers. No CNIC required online.
          </p>
        </div>

        <form onSubmit={handleRequestSubmitStep} className="glass-panel rounded-2xl p-5 sm:p-8 space-y-5">
          {formError && (
            <div role="alert" className="p-3.5 text-sm text-amber-200 bg-amber-500/12 border border-amber-400/30 rounded-xl">
              {formError}
            </div>
          )}
          {successMsg && (
            <div className="p-4 text-sm text-emerald-200 bg-emerald-500/12 border border-emerald-400/30 rounded-xl flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0 mt-0.5" />
              <div>
                <p>{successMsg}</p>
                <button
                  type="button"
                  onClick={() => onNavigateTab('overview')}
                  className="mt-1.5 text-xs font-semibold text-[#42D9E8] hover:underline cursor-pointer"
                >
                  Track request status →
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-2">Category</label>
            <div className="flex flex-wrap gap-2">
              {ASSISTANCE_CATEGORY_LIST.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-xl border transition-all cursor-pointer whitespace-nowrap ${
                    category === cat
                      ? 'bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] text-[#081426] border-transparent'
                      : 'bg-[#081426]/65 text-slate-300 border-white/10 hover:border-white/25'
                  }`}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label htmlFor="req-district" className="block text-xs font-medium text-slate-300 mb-1.5">
                Karachi District
              </label>
              <select
                id="req-district"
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
            <div>
              <label htmlFor="req-area" className="block text-xs font-medium text-slate-300 mb-1.5">
                Area / Sector
              </label>
              <input
                id="req-area"
                type="text"
                maxLength={80}
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="e.g. Sector 32"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="req-household" className="block text-xs font-medium text-slate-300 mb-1.5">
                Household Size
              </label>
              <input
                id="req-household"
                type="number"
                min={1}
                max={20}
                value={householdSize}
                onChange={(e) => setHouseholdSize(Number(e.target.value))}
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="req-urgency" className="block text-xs font-medium text-slate-300 mb-1.5">
                Urgency
              </label>
              <select
                id="req-urgency"
                value={urgency}
                onChange={(e) => setUrgency(e.target.value as UrgencyLevel)}
                className={INPUT_CLASS}
              >
                {(['low', 'medium', 'high', 'critical'] as UrgencyLevel[]).map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {URGENCY_LABELS[lvl]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="req-title" className="block text-xs font-medium text-slate-300 mb-1.5">
              Summary Title
            </label>
            <input
              id="req-title"
              type="text"
              maxLength={140}
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Monthly dry ration pack for family of five"
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label htmlFor="req-desc" className="block text-xs font-medium text-slate-300 mb-1.5">
              Details for Human Caseworker
            </label>
            <textarea
              id="req-desc"
              rows={4}
              maxLength={1200}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the support needed and a general neighborhood landmark (avoid exact street/CNIC)."
              className={INPUT_CLASS}
            />
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
              <span>Privacy-safe intake</span>
              <span className="font-mono tabular-nums">{description.length}/1200</span>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#081426]/65 border border-white/[0.08] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#F8FAFC]">AI Routing Note (Optional)</p>
              <button
                type="button"
                disabled={triageLoading}
                onClick={() => void handleGenerateIntakeNote()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#42D9E8] bg-[#42D9E8]/10 border border-[#42D9E8]/30 rounded-lg hover:bg-[#42D9E8]/20 transition-colors cursor-pointer disabled:opacity-50"
              >
                {triageLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                Prepare Note
              </button>
            </div>
            <p className="text-xs text-slate-400">
              {aiNote || 'Creates a brief routing summary for caseworkers. Never rejects your request.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigateTab('overview')}
              className="px-4 py-2.5 text-sm font-medium text-slate-300 bg-white/[0.05] border border-white/10 rounded-xl hover:bg-white/[0.1] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-xl hover:brightness-110 transition-all cursor-pointer disabled:opacity-60"
            >
              Review & Confirm
            </button>
          </div>
        </form>

        {confirmOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#040B16]/80 backdrop-blur-xs">
            <div className="w-full max-w-md rounded-2xl bg-[#0B1B30] border border-white/15 p-6 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#F8FAFC]">Confirm Request Submission</h3>
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-2 text-xs text-slate-300 bg-[#081426]/70 p-4 rounded-xl border border-white/8">
                <p>
                  <span className="text-slate-400">Category:</span>{' '}
                  <strong className="text-[#F8FAFC]">{CATEGORY_LABELS[category]}</strong>
                </p>
                <p>
                  <span className="text-slate-400">District:</span>{' '}
                  <strong className="text-[#F8FAFC]">
                    {district}
                    {area.trim() ? ` · ${area.trim()}` : ''}
                  </strong>
                </p>
                <p>
                  <span className="text-slate-400">Household / Urgency:</span>{' '}
                  <strong className="text-[#F8FAFC]">
                    {householdSize} members · {URGENCY_LABELS[urgency]}
                  </strong>
                </p>
                <p className="pt-1 border-t border-white/8 text-[#F8FAFC] font-medium">{title}</p>
              </div>
              <p className="text-[11px] text-slate-400">
                Your request enters the human review queue. You can edit or cancel it while its status remains Pending.
              </p>
              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-300 bg-white/5 border border-white/10 rounded-xl cursor-pointer"
                >
                  Go Back
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleConfirmSubmit()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-xl cursor-pointer disabled:opacity-60"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {submitting ? 'Submitting...' : 'Confirm & Submit'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-7 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#42D9E8]">Beneficiary Portal</p>
          <h2 className="text-2xl font-bold text-[#F8FAFC] mt-0.5">
            Welcome, {profile.displayName.split(' ')[0]}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigateTab('assistant')}
            className="px-4 py-2 text-xs font-semibold text-[#F8FAFC] bg-white/[0.06] border border-white/12 rounded-xl hover:bg-white/[0.12] transition-colors cursor-pointer whitespace-nowrap"
          >
            Ask AI Assistant
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('submit')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-xl hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            New Request
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Total Requests" value={stats.total} hint="Saved under your account" icon={ClipboardList} accent="cyan" />
        <KpiCard label="Awaiting Review" value={stats.pending} hint="Human caseworker queue" icon={Clock} accent="amber" />
        <KpiCard label="Matched & Active" value={stats.matched} hint="In coordination" icon={Handshake} accent="teal" />
        <KpiCard label="Completed" value={stats.completed} hint="Confirmed delivered" icon={CheckCircle2} accent="emerald" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <section className="xl:col-span-8 glass-card rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#F8FAFC]">My Assistance Requests</h3>
              <p className="text-xs text-slate-400">Live Firestore status tracking</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search..."
                  className="pl-8 pr-3 py-1.5 text-xs text-[#F8FAFC] placeholder:text-slate-500 bg-[#081426]/80 border border-white/10 rounded-lg focus:outline-none focus:border-[#42D9E8]/50 w-36 sm:w-44"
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

          <div className="overflow-x-auto">
            {loading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-12 bg-white/[0.04] rounded-xl animate-pulse" />
                ))}
              </div>
            ) : filteredRequests.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="No requests found"
                description="Submit your first request and verified Karachi partners will review it promptly."
                actionLabel="Submit First Request"
                onAction={() => onNavigateTab('submit')}
              />
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.07] bg-[#081426]/50 text-[11px] font-medium text-slate-400">
                    <th className="py-3 px-5">Request</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] text-sm">
                  {filteredRequests.map((req) => (
                    <tr key={req.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="font-medium text-[#F8FAFC]">{req.title}</div>
                        <div className="text-[11px] text-slate-400 font-mono mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span>{req.id}</span>
                          <span>·</span>
                          <span>
                            {req.district}
                            {req.area ? ` (${req.area})` : ''}
                          </span>
                          <span>·</span>
                          <UrgencyText urgency={req.urgency} />
                        </div>
                        {req.rejectionReason && (
                          <p className="text-[11px] text-rose-300 mt-1">
                            Reviewer note: {req.rejectionReason}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-300 whitespace-nowrap">
                        {CATEGORY_LABELS[req.category]}
                        {req.matchedOrgName && (
                          <div className="text-[11px] text-[#2DD4BF] mt-0.5">
                            {req.matchedOrgName}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusBadge status={req.status} />
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        {req.status === 'pending' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(req)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#42D9E8] bg-[#42D9E8]/10 border border-[#42D9E8]/25 rounded-lg hover:bg-[#42D9E8]/20 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setCancelTarget(req)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-rose-300 bg-rose-500/10 border border-rose-400/25 rounded-lg hover:bg-rose-500/20 cursor-pointer"
                            >
                              <XCircle className="w-3 h-3" />
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs font-mono text-slate-400 tabular-nums">
                            {new Date(req.updatedAtIso).toLocaleDateString()}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>

        <aside className="xl:col-span-4 glass-card rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-[#F8FAFC]">Activity Timeline</h3>
          <p className="text-xs text-slate-400 mb-5">Latest updates on your requests</p>
          {myRequests.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No activity recorded yet.</p>
          ) : (
            <ol className="space-y-4">
              {myRequests.slice(0, 5).map((req) => (
                <li
                  key={req.id}
                  className="flex items-start gap-3 pb-4 border-b border-white/[0.06] last:border-0 last:pb-0"
                >
                  <div className="w-2 h-2 rounded-full bg-[#42D9E8] mt-1.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-[#F8FAFC] truncate">{req.title}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {STATUS_LABELS[req.status]} · {new Date(req.updatedAtIso).toLocaleDateString()}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </aside>
      </div>

      {editingReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#040B16]/80 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleSaveEdit(e)}
            className="w-full max-w-lg rounded-2xl bg-[#0B1B30] border border-white/15 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#F8FAFC]">Edit Pending Request</h3>
              <button
                type="button"
                onClick={() => setEditingReq(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Title</label>
              <input
                type="text"
                required
                minLength={4}
                maxLength={140}
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">District</label>
                <select
                  value={editDistrict}
                  onChange={(e) => setEditDistrict(e.target.value as KarachiDistrict)}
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
                <label className="block text-xs text-slate-300 mb-1">Area / Sector</label>
                <input
                  type="text"
                  maxLength={80}
                  value={editArea}
                  onChange={(e) => setEditArea(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Household Size</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={editHousehold}
                  onChange={(e) => setEditHousehold(Number(e.target.value))}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Urgency</label>
                <select
                  value={editUrgency}
                  onChange={(e) => setEditUrgency(e.target.value as UrgencyLevel)}
                  className={INPUT_CLASS}
                >
                  {(['low', 'medium', 'high', 'critical'] as UrgencyLevel[]).map((u) => (
                    <option key={u} value={u}>
                      {URGENCY_LABELS[u]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Details</label>
              <textarea
                rows={3}
                required
                minLength={10}
                maxLength={1200}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingReq(null)}
                className="px-4 py-2 text-xs font-medium text-slate-300 bg-white/5 border border-white/10 rounded-xl cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={editBusy}
                className="px-4 py-2 text-xs font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-xl cursor-pointer disabled:opacity-60"
              >
                {editBusy ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#040B16]/80 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-[#0B1B30] border border-white/15 p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-[#F8FAFC]">Cancel Request?</h3>
            <p className="text-xs text-slate-300">
              Cancel <strong className="text-[#F8FAFC]">{cancelTarget.title}</strong> ({cancelTarget.id})? Caseworkers will no longer process it.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-300 bg-white/5 border border-white/10 rounded-xl cursor-pointer"
              >
                Keep Request
              </button>
              <button
                type="button"
                disabled={cancelBusy}
                onClick={() => void handleConfirmCancel()}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 rounded-xl hover:bg-rose-500 cursor-pointer disabled:opacity-60"
              >
                {cancelBusy ? 'Cancelling...' : 'Yes, Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
