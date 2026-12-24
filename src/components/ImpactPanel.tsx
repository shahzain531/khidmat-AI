import { useMemo } from 'react';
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
  AlertTriangle,
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  HandHeart,
  Package,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { PublicDirectoryEntry } from '../lib/firestoreService';
import {
  ASSISTANCE_CATEGORY_LIST,
  CATEGORY_LABELS,
  KARACHI_DISTRICTS,
  type AssistanceCategory,
  type AssistanceRequest,
  type KarachiDistrict,
  type ResourceItem,
  type UserProfile,
} from '../types/khidmat';
import type { DonationRecord, OrganizationRecord } from '../types/domain';
import { EmptyState, GlassCard, KpiCard, Reveal } from './ui/MotionPrimitives';

interface ImpactPanelProps {
  requests: AssistanceRequest[];
  resources: ResourceItem[];
  organizations: PublicDirectoryEntry[];
  organizationRecords?: OrganizationRecord[];
  orgFetchError?: string | null;
  volunteers: PublicDirectoryEntry[];
  allUsers: UserProfile[];
  donations: DonationRecord[];
}

function monthKeyFromIso(iso?: string): { key: string; label: string } | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const year = d.getFullYear();
  const month = d.getMonth();
  const key = `${year}-${String(month + 1).padStart(2, '0')}`;
  const label = d.toLocaleString('en-US', { month: 'short', year: '2-digit' });
  return { key, label };
}

export function ImpactPanel({
  requests,
  resources,
  organizations,
  organizationRecords = [],
  orgFetchError = null,
  volunteers,
  allUsers,
  donations,
}: ImpactPanelProps) {
  const summary = useMemo(() => {
    const totalRequests = requests.length;
    const completed = requests.filter((r) => r.status === 'completed').length;
    const pendingReview = requests.filter((r) => r.status === 'pending').length;
    const humanReviewQueue = requests.filter(
      (r) =>
        r.status === 'under_review' ||
        r.status === 'needs_human_review' ||
        r.status === 'waitlisted',
    ).length;
    const activeMatched = requests.filter(
      (r) => r.status === 'matched' || r.status === 'in_progress',
    ).length;
    const waitlisted = requests.filter((r) => r.status === 'waitlisted').length;
    const rejectedOrCancelled = requests.filter(
      (r) => r.status === 'rejected' || r.status === 'cancelled',
    ).length;

    const completedAssignments = requests.filter(
      (r) => r.status === 'completed' && Boolean(r.assignedVolunteerId),
    ).length;

    const orgUidSet = new Set<string>();
    const verifiedOrgUidSet = new Set<string>();
    organizationRecords.forEach((o) => {
      orgUidSet.add(o.uid);
      if (o.verified) verifiedOrgUidSet.add(o.uid);
    });
    organizations.forEach((o) => {
      orgUidSet.add(o.uid);
      if (o.verified) verifiedOrgUidSet.add(o.uid);
    });
    allUsers
      .filter((u) => u.role === 'organization')
      .forEach((u) => {
        orgUidSet.add(u.uid);
        if (u.verified) verifiedOrgUidSet.add(u.uid);
      });

    const volUidSet = new Set<string>();
    volunteers.forEach((v) => volUidSet.add(v.uid));
    allUsers.filter((u) => u.role === 'volunteer').forEach((u) => volUidSet.add(u.uid));

    const availableUnits = resources.reduce((sum, r) => sum + r.quantity, 0);
    const openCases = requests.filter(
      (r) => r.status !== 'completed' && r.status !== 'cancelled' && r.status !== 'rejected',
    );
    const openHouseholdDemand = openCases.reduce((sum, r) => sum + Math.max(1, r.householdSize), 0);
    const fulfillmentDenominator = completed + openCases.length;
    const fulfillmentRate =
      fulfillmentDenominator > 0 ? Math.round((completed / fulfillmentDenominator) * 100) : null;

    const allocatedDonationsPkr = donations
      .filter((d) => d.status === 'allocated')
      .reduce((sum, d) => sum + d.amountPkr, 0);

    return {
      totalRequests,
      completed,
      pendingReview,
      humanReviewQueue,
      activeMatched,
      waitlisted,
      rejectedOrCancelled,
      completedAssignments,
      totalOrgs: orgUidSet.size,
      verifiedOrgs: verifiedOrgUidSet.size,
      activeVolunteers: volUidSet.size,
      availableUnits,
      openCount: openCases.length,
      openHouseholdDemand,
      fulfillmentRate,
      allocatedDonationsPkr,
    };
  }, [requests, resources, organizations, organizationRecords, volunteers, allUsers, donations]);

  const categoryData = useMemo(() => {
    return ASSISTANCE_CATEGORY_LIST.map((cat: AssistanceCategory) => ({
      category: CATEGORY_LABELS[cat],
      completed: requests.filter((r) => r.category === cat && r.status === 'completed').length,
      active: requests.filter(
        (r) =>
          r.category === cat &&
          (r.status === 'pending' ||
            r.status === 'under_review' ||
            r.status === 'needs_human_review' ||
            r.status === 'matched' ||
            r.status === 'in_progress'),
      ).length,
      waitlisted: requests.filter((r) => r.category === cat && r.status === 'waitlisted').length,
    }));
  }, [requests]);

  const districtData = useMemo(() => {
    return KARACHI_DISTRICTS.map((dist: KarachiDistrict) => {
      const distReqs = requests.filter((r) => r.district === dist);
      const open = distReqs.filter(
        (r) => r.status !== 'completed' && r.status !== 'cancelled' && r.status !== 'rejected',
      ).length;
      const completed = distReqs.filter((r) => r.status === 'completed').length;
      const stock = resources
        .filter((r) => r.district === dist)
        .reduce((sum, r) => sum + r.quantity, 0);
      return { district: dist, open, completed, stock };
    });
  }, [requests, resources]);

  const monthlyTrend = useMemo(() => {
    const map = new Map<
      string,
      { key: string; month: string; submitted: number; completed: number; waitlisted: number }
    >();
    requests.forEach((r) => {
      const mk = monthKeyFromIso(r.createdAtIso);
      if (!mk) return;
      const existing = map.get(mk.key) ?? {
        key: mk.key,
        month: mk.label,
        submitted: 0,
        completed: 0,
        waitlisted: 0,
      };
      existing.submitted += 1;
      if (r.status === 'completed') existing.completed += 1;
      if (r.status === 'waitlisted') existing.waitlisted += 1;
      map.set(mk.key, existing);
    });
    return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
  }, [requests]);

  const volunteerBoard = useMemo(() => {
    const byVol = new Map<
      string,
      { uid: string; label: string; active: number; completed: number }
    >();
    requests.forEach((r) => {
      if (!r.assignedVolunteerId) return;
      const existing = byVol.get(r.assignedVolunteerId) ?? {
        uid: r.assignedVolunteerId,
        label: r.assignedVolunteerLabel || 'Assigned Volunteer',
        active: 0,
        completed: 0,
      };
      if (r.status === 'completed') existing.completed += 1;
      else if (r.status === 'in_progress' || r.status === 'matched') existing.active += 1;
      byVol.set(r.assignedVolunteerId, existing);
    });
    return Array.from(byVol.values()).sort(
      (a, b) => b.completed - a.completed || b.active - a.active,
    );
  }, [requests]);

  const orgBoard = useMemo(() => {
    const map = new Map<
      string,
      {
        uid: string;
        name: string;
        district: string;
        verified: boolean;
        matched: number;
        completed: number;
        stockUnits: number;
      }
    >();

    organizations.forEach((o) => {
      map.set(o.uid, {
        uid: o.uid,
        name: o.organizationName || o.displayName,
        district: o.district,
        verified: o.verified,
        matched: 0,
        completed: 0,
        stockUnits: 0,
      });
    });
    organizationRecords.forEach((o) => {
      const prev = map.get(o.uid);
      map.set(o.uid, {
        uid: o.uid,
        name: o.name || prev?.name || 'Organization',
        district: o.primaryDistrict || prev?.district || 'Karachi',
        verified: o.verified,
        matched: prev?.matched ?? 0,
        completed: prev?.completed ?? 0,
        stockUnits: prev?.stockUnits ?? 0,
      });
    });
    allUsers
      .filter((u) => u.role === 'organization')
      .forEach((u) => {
        if (!map.has(u.uid)) {
          map.set(u.uid, {
            uid: u.uid,
            name: u.organizationName || u.displayName,
            district: u.district,
            verified: u.verified,
            matched: 0,
            completed: 0,
            stockUnits: 0,
          });
        }
      });

    requests.forEach((r) => {
      if (!r.matchedOrgId) return;
      const entry = map.get(r.matchedOrgId) ?? {
        uid: r.matchedOrgId,
        name: r.matchedOrgName || 'Matched Organization',
        district: r.district,
        verified: false,
        matched: 0,
        completed: 0,
        stockUnits: 0,
      };
      if (r.status === 'completed') entry.completed += 1;
      else if (r.status === 'matched' || r.status === 'in_progress') entry.matched += 1;
      map.set(r.matchedOrgId, entry);
    });

    resources.forEach((res) => {
      const entry = map.get(res.ownerId);
      if (entry) entry.stockUnits += res.quantity;
    });

    return Array.from(map.values()).sort(
      (a, b) => b.completed - a.completed || b.matched - a.matched || b.stockUnits - a.stockUnits,
    );
  }, [organizations, organizationRecords, allUsers, requests, resources]);

  const unmetClusters = useMemo(() => {
    const map = new Map<
      string,
      { district: KarachiDistrict; category: AssistanceCategory; open: number; stock: number }
    >();
    requests
      .filter((r) => r.status !== 'completed' && r.status !== 'cancelled' && r.status !== 'rejected')
      .forEach((r) => {
        const key = `${r.district}::${r.category}`;
        const prev = map.get(key) ?? {
          district: r.district,
          category: r.category,
          open: 0,
          stock: 0,
        };
        prev.open += 1;
        map.set(key, prev);
      });
    resources.forEach((res) => {
      const key = `${res.district}::${res.category}`;
      const prev = map.get(key);
      if (prev) prev.stock += res.quantity;
    });
    return Array.from(map.values())
      .map((item) => ({ ...item, gap: Math.max(0, item.open - item.stock) }))
      .filter((item) => item.open > 0)
      .sort((a, b) => b.gap - a.gap || b.open - a.open);
  }, [requests, resources]);

  return (
    <div className="space-y-6 animate-fade-up">
      <Reveal>
        <div>
          <p className="text-xs font-medium text-[#42D9E8]">100% Live Firestore Telemetry</p>
          <h2 className="text-2xl font-bold text-[#F8FAFC] mt-0.5">
            Community Impact Intelligence
          </h2>
          <p className="text-sm text-[#94A3B8] mt-1">
            Real-time welfare metrics derived strictly from saved Cloud Firestore records. No estimated or illustrative figures appear on this page.
          </p>
        </div>
      </Reveal>

      {orgFetchError && (
        <div
          role="alert"
          className="p-3.5 text-sm text-rose-200 bg-rose-500/12 border border-rose-400/30 rounded-xl"
        >
          {orgFetchError}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Total Requests"
          value={summary.totalRequests}
          hint={`${summary.openCount} currently open`}
          icon={ClipboardList}
          accent="cyan"
        />
        <KpiCard
          label="Fulfillment Rate"
          value={summary.fulfillmentRate === null ? '—' : `${summary.fulfillmentRate}%`}
          hint={
            summary.fulfillmentRate === null
              ? 'Insufficient live cases'
              : `${summary.completed} completed`
          }
          icon={CheckCircle2}
          accent="emerald"
        />
        <KpiCard
          label="Pending Review"
          value={summary.pendingReview}
          hint={`${summary.humanReviewQueue} in review / waitlist`}
          icon={Clock}
          accent="amber"
        />
        <KpiCard
          label="Active Volunteers"
          value={summary.activeVolunteers}
          hint={`${summary.completedAssignments} completed deliveries`}
          icon={HandHeart}
          accent="teal"
        />
        <KpiCard
          label="Partner Organizations"
          value={orgFetchError && summary.totalOrgs === 0 ? '—' : summary.totalOrgs}
          hint={
            orgFetchError
              ? 'Read error — check rules'
              : `${summary.verifiedOrgs} verified`
          }
          icon={Building2}
          accent={orgFetchError ? 'amber' : 'slate'}
        />
        <KpiCard
          label="Available Stock Units"
          value={summary.availableUnits.toLocaleString()}
          hint={`${resources.length} inventory lot(s)`}
          icon={Package}
          accent="cyan"
        />
        <KpiCard
          label="Waitlisted / Unmet"
          value={summary.waitlisted}
          hint={`${summary.openHouseholdDemand} household member(s) open`}
          icon={AlertTriangle}
          accent={summary.waitlisted > 0 ? 'amber' : 'slate'}
        />
        <KpiCard
          label="Allocated Donations"
          value={`PKR ${summary.allocatedDonationsPkr.toLocaleString()}`}
          hint="Verified offline allocations"
          icon={Users}
          accent="emerald"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <GlassCard className="xl:col-span-6 p-6">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-[#F8FAFC]">
              Assistance Category Distribution
            </h3>
            <p className="text-xs text-slate-400">
              Completed, active, and waitlisted requests across Karachi categories
            </p>
          </div>
          {requests.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No assistance requests yet"
              description="Category analytics will populate automatically as real requests are submitted."
            />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryData}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(255,255,255,0.06)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="category"
                    tick={{ fontSize: 10, fill: '#94A3B8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#94A3B8' }}
                    axisLine={false}
                    tickLine={false}
                  />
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
                  <Bar dataKey="completed" name="Completed" fill="#42D9E8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="active" name="Active / Review" fill="#12B8A6" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="waitlisted" name="Waitlisted" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </GlassCard>

        <GlassCard className="xl:col-span-6 p-6">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-[#F8FAFC]">
              Area-wise District Demand vs Fulfillment
            </h3>
            <p className="text-xs text-slate-400">
              Open requests compared with completed cases by Karachi district
            </p>
          </div>
          {requests.length === 0 ? (
            <EmptyState
              icon={TrendingUp}
              title="No district activity recorded"
              description="District comparisons appear once requests exist in Cloud Firestore."
            />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={districtData}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(255,255,255,0.06)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="district"
                    tick={{ fontSize: 10, fill: '#94A3B8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#94A3B8' }}
                    axisLine={false}
                    tickLine={false}
                  />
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
                  <Bar dataKey="open" name="Open Cases" fill="#12B8A6" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="completed" name="Completed" fill="#42D9E8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </GlassCard>
      </div>

      <GlassCard className="p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#F8FAFC]">
              Live Monthly Assistance Trends
            </h3>
            <p className="text-xs text-slate-400">
              Bucketed strictly from real Firestore request creation timestamps
            </p>
          </div>
          <span className="text-[11px] font-mono text-slate-400">
            {monthlyTrend.length} active month(s) in database
          </span>
        </div>

        {monthlyTrend.length < 2 ? (
          <div className="p-6 rounded-xl border border-dashed border-white/12 bg-[#081426]/50 text-center">
            <TrendingUp className="w-6 h-6 text-[#42D9E8] mx-auto mb-2 opacity-80" />
            <p className="text-sm font-medium text-[#F8FAFC]">
              Insufficient multi-month history for a trend curve
            </p>
            <p className="text-xs text-slate-400 mt-1 max-w-lg mx-auto">
              Currently {requests.length} live request(s) span {monthlyTrend.length} calendar month
              {monthlyTrend.length === 1 ? ` (${monthlyTrend[0].month})` : ''}. Real monthly trend
              lines will appear once records exist across at least 2 distinct months — no synthetic
              points are substituted.
            </p>
          </div>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyTrend}>
                <defs>
                  <linearGradient id="impactSubmittedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#12B8A6" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#12B8A6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="impactCompletedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#42D9E8" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#42D9E8" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(255,255,255,0.06)"
                  vertical={false}
                />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 12, fill: '#94A3B8' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 12, fill: '#94A3B8' }}
                  axisLine={false}
                  tickLine={false}
                />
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
                <Area
                  type="monotone"
                  dataKey="submitted"
                  name="Submitted"
                  stroke="#12B8A6"
                  fill="url(#impactSubmittedGrad)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="completed"
                  name="Completed"
                  stroke="#42D9E8"
                  fill="url(#impactCompletedGrad)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </GlassCard>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <GlassCard className="p-6">
          <h3 className="text-sm font-semibold text-[#F8FAFC] mb-1">
            Volunteer Contribution Summary
          </h3>
          <p className="text-xs text-slate-400 mb-4">
            Derived from actual request assignments in Cloud Firestore
          </p>
          {volunteerBoard.length === 0 ? (
            <EmptyState
              icon={HandHeart}
              title="No volunteer assignments yet"
              description="Once requests are approved, matched, and accepted by volunteers, their contribution stats will appear here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-slate-400">
                    <th className="py-2.5 pr-4">Volunteer</th>
                    <th className="py-2.5 px-3 text-right">Active</th>
                    <th className="py-2.5 pl-3 text-right">Completed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {volunteerBoard.map((row) => (
                    <tr key={row.uid} className="hover:bg-white/[0.03]">
                      <td className="py-2.5 pr-4 font-medium text-[#F8FAFC]">{row.label}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-amber-300">
                        {row.active}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono text-emerald-300">
                        {row.completed}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </GlassCard>

        <GlassCard className="p-6">
          <h3 className="text-sm font-semibold text-[#F8FAFC] mb-1">
            Organization Performance & Stock
          </h3>
          <p className="text-xs text-slate-400 mb-4">
            Live matched requests, completions, and inventory lots per partner org
          </p>
          {orgBoard.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No registered organizations yet"
              description="Partner NGO performance rows will appear automatically after organization signup."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-slate-400">
                    <th className="py-2.5 pr-4">Organization</th>
                    <th className="py-2.5 px-2 text-right">Active</th>
                    <th className="py-2.5 px-2 text-right">Done</th>
                    <th className="py-2.5 pl-2 text-right">Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {orgBoard.map((row) => (
                    <tr key={row.uid} className="hover:bg-white/[0.03]">
                      <td className="py-2.5 pr-4">
                        <p className="font-medium text-[#F8FAFC]">{row.name}</p>
                        <p className="text-[11px] text-slate-400">
                          {row.district} · {row.verified ? 'Verified' : 'Unverified'}
                        </p>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-[#42D9E8]">
                        {row.matched}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-emerald-300">
                        {row.completed}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono text-slate-200">
                        {row.stockUnits}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </GlassCard>
      </div>

      <GlassCard className="p-6">
        <h3 className="text-sm font-semibold text-[#F8FAFC] mb-1">
          Open Need vs Local Stock Clusters
        </h3>
        <p className="text-xs text-slate-400 mb-4">
          District and category pairs with active live requests compared against reported stock units
        </p>
        {unmetClusters.length === 0 ? (
          <div className="p-5 text-center text-sm text-slate-400 border border-dashed border-white/10 rounded-xl">
            No open demand clusters found in current Firestore records.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {unmetClusters.slice(0, 9).map((c) => (
              <div
                key={`${c.district}-${c.category}`}
                className="p-3.5 rounded-xl bg-[#081426]/65 border border-white/10"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#F8FAFC]">
                    {c.district} · {CATEGORY_LABELS[c.category]}
                  </p>
                  <span
                    className={`text-[11px] font-mono font-semibold ${
                      c.gap > 0 ? 'text-rose-300' : 'text-emerald-300'
                    }`}
                  >
                    {c.gap > 0 ? `Gap: ${c.gap}` : 'Covered'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  {c.open} open request(s) · {c.stock} unit(s) in district hub
                </p>
              </div>
            ))}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
