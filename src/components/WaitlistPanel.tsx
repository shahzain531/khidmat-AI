import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  ListChecks,
  Loader2,
  Search,
} from 'lucide-react';
import type { PublicDirectoryEntry } from '../lib/firestoreService';
import {
  CATEGORY_LABELS,
  STATUS_LABELS,
  type AssistanceCategory,
  type AssistanceRequest,
  type KarachiDistrict,
  type RequestStatus,
  type ResourceItem,
  type UrgencyLevel,
} from '../types/khidmat';
import type { OrganizationRecord } from '../types/domain';
import { EmptyState, GlassCard, Reveal, UrgencyText } from './ui/MotionPrimitives';

interface WaitlistPanelProps {
  requests: AssistanceRequest[];
  resources: ResourceItem[];
  organizations: PublicDirectoryEntry[];
  organizationRecords?: OrganizationRecord[];
  onUpdateRequest: (
    requestId: string,
    patch: Partial<
      Pick<AssistanceRequest, 'status' | 'matchedOrgId' | 'matchedOrgName' | 'humanVerified'>
    >,
  ) => Promise<void>;
}

const URGENCY_WEIGHT: Record<UrgencyLevel, number> = {
  critical: 60,
  high: 42,
  medium: 26,
  low: 12,
};

function daysWaiting(createdAtIso: string): number {
  const parsed = Date.parse(createdAtIso);
  if (Number.isNaN(parsed)) return 0;
  return Math.max(0, Math.floor((Date.now() - parsed) / (24 * 60 * 60 * 1000)));
}

export function WaitlistPanel({
  requests,
  resources,
  organizations,
  organizationRecords = [],
  onUpdateRequest,
}: WaitlistPanelProps) {
  const [search, setSearch] = useState('');
  const [includeReviewQueue, setIncludeReviewQueue] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedOrgByReq, setSelectedOrgByReq] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const partnerOrgs = useMemo(() => {
    const map = new Map<
      string,
      { uid: string; name: string; district: KarachiDistrict; categories: AssistanceCategory[]; verified: boolean }
    >();
    organizations.forEach((o) => {
      map.set(o.uid, {
        uid: o.uid,
        name: o.organizationName || o.displayName,
        district: o.district,
        categories: [],
        verified: o.verified,
      });
    });
    organizationRecords.forEach((o) => {
      const prev = map.get(o.uid);
      map.set(o.uid, {
        uid: o.uid,
        name: o.name || prev?.name || 'Organization',
        district: o.primaryDistrict || prev?.district || 'Karachi',
        categories: o.categories || [],
        verified: o.verified,
      });
    });
    return Array.from(map.values());
  }, [organizations, organizationRecords]);

  const prioritized = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests
      .filter((r) => {
        if (includeReviewQueue) {
          if (r.status !== 'waitlisted' && r.status !== 'needs_human_review' && r.status !== 'pending') {
            return false;
          }
        } else if (r.status !== 'waitlisted') {
          return false;
        }
        if (
          q &&
          !r.title.toLowerCase().includes(q) &&
          !r.district.toLowerCase().includes(q) &&
          !CATEGORY_LABELS[r.category].toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .map((req) => {
        const waitDays = daysWaiting(req.createdAtIso);
        const waitScore = Math.min(25, waitDays * 2);
        const householdBonus = Math.min(15, Math.max(0, req.householdSize - 1) * 2);
        const priorityScore = Math.min(100, URGENCY_WEIGHT[req.urgency] + waitScore + householdBonus);
        const localStock = resources
          .filter((res) => res.district === req.district && res.category === req.category)
          .reduce((sum, res) => sum + res.quantity, 0);
        const matchingOrgs = partnerOrgs.filter(
          (org) =>
            org.district === req.district ||
            org.categories.includes(req.category) ||
            resources.some(
              (res) => res.ownerId === org.uid && res.category === req.category && res.quantity > 0,
            ),
        );
        return { req, waitDays, priorityScore, localStock, matchingOrgs };
      })
      .sort((a, b) => b.priorityScore - a.priorityScore || b.waitDays - a.waitDays);
  }, [requests, resources, partnerOrgs, search, includeReviewQueue]);

  const recurringUnmet = useMemo(() => {
    const buckets = new Map<
      string,
      { district: KarachiDistrict; category: AssistanceCategory; count: number; waitlisted: number; stock: number }
    >();
    requests
      .filter((r) => r.status !== 'completed' && r.status !== 'cancelled' && r.status !== 'rejected')
      .forEach((r) => {
        const key = `${r.district}::${r.category}`;
        const prev = buckets.get(key) ?? {
          district: r.district,
          category: r.category,
          count: 0,
          waitlisted: 0,
          stock: 0,
        };
        prev.count += 1;
        if (r.status === 'waitlisted') prev.waitlisted += 1;
        buckets.set(key, prev);
      });
    resources.forEach((res) => {
      const key = `${res.district}::${res.category}`;
      const prev = buckets.get(key);
      if (prev) prev.stock += res.quantity;
    });
    return Array.from(buckets.values())
      .filter((b) => b.stock < b.count || b.waitlisted > 0)
      .sort((a, b) => b.waitlisted - a.waitlisted || b.count - a.count);
  }, [requests, resources]);

  const handleAction = async (
    req: AssistanceRequest,
    nextStatus: RequestStatus,
    org?: { uid: string; name: string },
  ) => {
    setBusyId(req.id);
    setError(null);
    setFeedback(null);
    try {
      await onUpdateRequest(req.id, {
        status: nextStatus,
        humanVerified: true,
        ...(org ? { matchedOrgId: org.uid, matchedOrgName: org.name } : {}),
      });
      setFeedback(
        org
          ? `Request ${req.id} moved to ${STATUS_LABELS[nextStatus]} and assigned to ${org.name}.`
          : `Request ${req.id} updated to ${STATUS_LABELS[nextStatus]} after human review.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update waitlist entry.');
    } finally {
      setBusyId(null);
    }
  };

  const waitlistCount = requests.filter((r) => r.status === 'waitlisted').length;

  return (
    <div className="space-y-6 animate-fade-up">
      <Reveal>
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#42D9E8]">Human-Supervised Priority Queue</p>
            <h2 className="text-2xl font-bold text-[#F8FAFC] mt-0.5">
              Smart Waiting List & Unmet Needs
            </h2>
            <p className="text-sm text-[#94A3B8] mt-1">
              Deterministic priority ranking based on urgency, days waiting, and household size. Staff approve every move — no beneficiary is ever auto-rejected.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs text-slate-300 bg-[#081426]/80 border border-white/10 rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={includeReviewQueue}
                onChange={(e) => setIncludeReviewQueue(e.target.checked)}
                className="accent-[#12B8A6]"
              />
              Include Pending / Review ({requests.filter((r) => r.status === 'pending' || r.status === 'needs_human_review').length})
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter district or category..."
                className="pl-8 pr-3 py-1.5 text-xs text-[#F8FAFC] placeholder:text-slate-500 bg-[#081426]/80 border border-white/10 rounded-xl focus:outline-none focus:border-[#42D9E8]/50"
              />
            </div>
          </div>
        </div>
      </Reveal>

      {error && (
        <div role="alert" className="p-3.5 text-sm text-rose-200 bg-rose-500/12 border border-rose-400/30 rounded-xl">
          {error}
        </div>
      )}
      {feedback && (
        <div className="p-3.5 text-sm text-emerald-200 bg-emerald-500/12 border border-emerald-400/30 rounded-xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <GlassCard className="p-5">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Clock className="w-4 h-4 text-amber-300" />
            Waitlisted Cases
          </div>
          <p className="text-2xl font-bold text-[#F8FAFC] mt-2">{waitlistCount}</p>
          <p className="text-xs text-slate-400 mt-1">Requests explicitly marked waitlisted</p>
        </GlassCard>

        <GlassCard className="p-5">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <AlertTriangle className="w-4 h-4 text-rose-300" />
            Underserved Clusters
          </div>
          <p className="text-2xl font-bold text-[#F8FAFC] mt-2">{recurringUnmet.length}</p>
          <p className="text-xs text-slate-400 mt-1">District/category pairs short on stock</p>
        </GlassCard>

        <GlassCard className="p-5">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Building2 className="w-4 h-4 text-[#42D9E8]" />
            Available Partner Orgs
          </div>
          <p className="text-2xl font-bold text-[#F8FAFC] mt-2">{partnerOrgs.length}</p>
          <p className="text-xs text-slate-400 mt-1">Loaded from Cloud Firestore</p>
        </GlassCard>
      </div>

      <GlassCard className="p-5 sm:p-6">
        <h3 className="text-sm font-semibold text-[#F8FAFC] mb-1">
          Prioritized Waiting List ({prioritized.length})
        </h3>
        <p className="text-xs text-slate-400 mb-4">
          Score formula: urgency weight (12–60) + wait duration (up to 25) + household size (up to 15).
        </p>

        {prioritized.length === 0 ? (
          <EmptyState
            icon={ListChecks}
            title={includeReviewQueue ? 'No matching queued cases' : 'No waitlisted requests yet'}
            description={
              includeReviewQueue
                ? 'Try clearing the search filter to inspect all queued applications.'
                : 'When demand exceeds stock, move requests to "Waitlisted" from the Request Queue — or toggle "Include Pending / Review" above to prioritize open applications.'
            }
          />
        ) : (
          <div className="space-y-3">
            {prioritized.map(({ req, waitDays, priorityScore, localStock, matchingOrgs }) => {
              const selectedOrgId = selectedOrgByReq[req.id] || matchingOrgs[0]?.uid || '';
              const selectedOrg = partnerOrgs.find((o) => o.uid === selectedOrgId);
              return (
                <div
                  key={req.id}
                  className="p-4 rounded-xl bg-[#081426]/65 border border-white/10 space-y-3"
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono font-bold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] px-2 py-0.5 rounded-full">
                          Priority {priorityScore}/100
                        </span>
                        <span className="text-sm font-semibold text-[#F8FAFC]">{req.title}</span>
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/8 text-slate-300 border border-white/10">
                          {STATUS_LABELS[req.status]}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>{req.id}</span>
                        <span>·</span>
                        <span>
                          {req.district} · {CATEGORY_LABELS[req.category]}
                        </span>
                        <span>·</span>
                        <span>Household: {req.householdSize}</span>
                        <span>·</span>
                        <span>Waiting {waitDays}d</span>
                        <span>·</span>
                        <UrgencyText urgency={req.urgency} />
                        <span>·</span>
                        <span className={localStock > 0 ? 'text-emerald-300' : 'text-rose-300'}>
                          Local stock: {localStock} unit(s)
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {partnerOrgs.length > 0 && (
                        <select
                          aria-label={`Select partner organization for ${req.id}`}
                          value={selectedOrgId}
                          onChange={(e) =>
                            setSelectedOrgByReq((prev) => ({ ...prev, [req.id]: e.target.value }))
                          }
                          className="px-2.5 py-1.5 text-xs bg-[#0B1B30] border border-white/12 rounded-lg text-[#F8FAFC]"
                        >
                          {partnerOrgs.map((org) => (
                            <option key={org.uid} value={org.uid}>
                              {org.name} ({org.district})
                            </option>
                          ))}
                        </select>
                      )}

                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => void handleAction(req, 'matched', selectedOrg)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-lg hover:brightness-110 cursor-pointer disabled:opacity-50"
                      >
                        {busyId === req.id && <Loader2 className="w-3 h-3 animate-spin" />}
                        {selectedOrg ? 'Match to Org' : 'Mark Matched'}
                      </button>

                      {req.status !== 'under_review' && (
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => void handleAction(req, 'under_review')}
                          className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-white/8 border border-white/12 rounded-lg hover:bg-white/14 cursor-pointer disabled:opacity-50"
                        >
                          Under Review
                        </button>
                      )}

                      {req.status !== 'waitlisted' && (
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => void handleAction(req, 'waitlisted')}
                          className="px-3 py-1.5 text-xs font-medium text-amber-200 bg-amber-500/12 border border-amber-400/30 rounded-lg hover:bg-amber-500/20 cursor-pointer disabled:opacity-50"
                        >
                          Waitlist
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </GlassCard>

      <GlassCard className="p-5 sm:p-6">
        <h3 className="text-sm font-semibold text-[#F8FAFC] mb-1">
          Recurring Unmet Demand Areas
        </h3>
        <p className="text-xs text-slate-400 mb-4">
          Live district and category combinations where open demand exceeds available inventory units
        </p>
        {recurringUnmet.length === 0 ? (
          <div className="p-5 text-center text-sm text-slate-400 border border-dashed border-white/10 rounded-xl">
            No recurring unmet need gaps detected across current live records.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {recurringUnmet.map((item) => (
              <div
                key={`${item.district}-${item.category}`}
                className="p-3.5 rounded-xl bg-[#081426]/65 border border-rose-400/20"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#F8FAFC]">
                    {item.district} · {CATEGORY_LABELS[item.category]}
                  </p>
                  <span className="text-[11px] font-mono text-rose-300">
                    Deficit {Math.max(0, item.count - item.stock)}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  {item.count} open · {item.waitlisted} waitlisted · {item.stock} stock unit(s)
                </p>
              </div>
            ))}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
