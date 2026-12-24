import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CheckCircle2, HandHeart, MapPin, PackageCheck, Truck, UserCog, X } from 'lucide-react';
import {
  ASSISTANCE_CATEGORY_LIST,
  CATEGORY_LABELS,
  KARACHI_DISTRICTS,
  STATUS_LABELS,
  URGENCY_LABELS,
  type AssistanceCategory,
  type AssistanceRequest,
  type KarachiDistrict,
  type UrgencyLevel,
  type UserProfile,
} from '../types/khidmat';
import type { CommunityAlertRecord, NotificationRecord } from '../types/domain';
import { fetchVolunteerProfileDoc } from '../lib/firestoreService';
import { upsertVolunteerProfile } from '../services/profilesService';
import { AlertsPanel } from './AlertsPanel';
import { EmptyState, KpiCard, StatusBadge, UrgencyText } from './ui/MotionPrimitives';

interface VolunteerDashboardProps {
  profile: UserProfile;
  activeTab: string;
  requests: AssistanceRequest[];
  notifications: NotificationRecord[];
  alerts: CommunityAlertRecord[];
  loading: boolean;
  onAcceptTask: (requestId: string) => Promise<void>;
  onCompleteTask: (requestId: string) => Promise<void>;
  onMarkNotificationRead: (id: string) => Promise<void>;
}

const INPUT_CLASS =
  'w-full px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-500 bg-[#081426]/85 border border-white/12 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#42D9E8]/40 focus:border-[#42D9E8]/60';

export function VolunteerDashboard({
  profile,
  activeTab,
  requests,
  notifications,
  alerts,
  loading,
  onAcceptTask,
  onCompleteTask,
  onMarkNotificationRead,
}: VolunteerDashboardProps) {
  const [districtFilter, setDistrictFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [urgencyFilter, setUrgencyFilter] = useState<string>('all');
  const [declinedIds, setDeclinedIds] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [volDistrict, setVolDistrict] = useState<KarachiDistrict>(profile.district);
  const [volAvailability, setVolAvailability] = useState<'available' | 'busy' | 'offline'>('available');
  const [volHasVehicle, setVolHasVehicle] = useState(false);
  const [volSkillsText, setVolSkillsText] = useState('ration delivery, logistics');
  const [volSaving, setVolSaving] = useState(false);
  const [volMsg, setVolMsg] = useState<string | null>(null);
  const [volError, setVolError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetchVolunteerProfileDoc(profile.uid)
      .then((rec) => {
        if (!active || !rec) return;
        setVolDistrict(rec.district);
        setVolAvailability(rec.availability);
        setVolHasVehicle(rec.hasVehicle);
        if (rec.skills.length > 0) setVolSkillsText(rec.skills.join(', '));
      })
      .catch(() => {
        // Profile may not exist yet until volunteer saves it
      });
    return () => {
      active = false;
    };
  }, [profile.uid]);

  const hasActiveFilters =
    districtFilter !== 'all' || categoryFilter !== 'all' || urgencyFilter !== 'all';

  const resetFilters = () => {
    setDistrictFilter('all');
    setCategoryFilter('all');
    setUrgencyFilter('all');
  };

  const hasMatchedTasks = useMemo(
    () => requests.some((r) => r.status === 'matched'),
    [requests],
  );

  const availableTasks = useMemo(() => {
    return requests.filter((r) => {
      if (r.status !== 'matched') return false;
      if (declinedIds.includes(r.id)) return false;
      if (districtFilter !== 'all' && r.district !== districtFilter) return false;
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (urgencyFilter !== 'all' && r.urgency !== urgencyFilter) return false;
      return true;
    });
  }, [requests, districtFilter, categoryFilter, urgencyFilter, declinedIds]);

  const myTasks = useMemo(
    () => requests.filter((r) => r.assignedVolunteerId === profile.uid),
    [requests, profile.uid],
  );

  const categoryBreakdown = useMemo(() => {
    const counts: Record<AssistanceCategory, number> = {
      food: 0,
      medicine: 0,
      education: 0,
      shelter: 0,
      financial: 0,
      emergency: 0,
    };
    myTasks.forEach((task) => {
      counts[task.category] += 1;
    });
    return (Object.keys(counts) as AssistanceCategory[]).map((key) => ({
      name: CATEGORY_LABELS[key],
      tasks: counts[key],
    }));
  }, [myTasks]);

  const completedCount = myTasks.filter((r) => r.status === 'completed').length;
  const activeCount = myTasks.filter((r) => r.status === 'in_progress').length;

  const handleAccept = async (reqId: string) => {
    setBusyId(reqId);
    setActionMsg(null);
    setActionError(null);
    try {
      await onAcceptTask(reqId);
      setActionMsg(`Task ${reqId} assigned to you. Coordinate pickup with the matched organization.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to accept task.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeclineLocal = (reqId: string) => {
    setDeclinedIds((prev) => (prev.includes(reqId) ? prev : [...prev, reqId]));
    setActionMsg(`Task ${reqId} hidden from your queue for this session.`);
  };

  const handleComplete = async (reqId: string) => {
    setBusyId(reqId);
    setActionMsg(null);
    setActionError(null);
    try {
      await onCompleteTask(reqId);
      setActionMsg(`Task ${reqId} marked completed. Thank you for serving Karachi.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to mark task completed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveVolunteerProfile = async (e: FormEvent) => {
    e.preventDefault();
    setVolError(null);
    setVolMsg(null);
    setVolSaving(true);
    try {
      const skills = volSkillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 10);
      await upsertVolunteerProfile({
        uid: profile.uid,
        displayName: profile.displayName,
        district: volDistrict,
        skills: skills.length > 0 ? skills : ['community support'],
        availability: volAvailability,
        hasVehicle: volHasVehicle,
      });
      setVolMsg('Volunteer dispatch profile saved to Cloud Firestore.');
    } catch (err) {
      setVolError(err instanceof Error ? err.message : 'Unable to save volunteer profile.');
    } finally {
      setVolSaving(false);
    }
  };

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
            <h2 className="text-xl font-bold text-[#F8FAFC]">Volunteer Dispatch Profile</h2>
            <p className="text-xs text-slate-400">
              Saved to Cloud Firestore for smart volunteer dispatch scoring.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => void handleSaveVolunteerProfile(e)}
          className="glass-panel rounded-2xl p-6 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Preferred District
              </label>
              <select
                value={volDistrict}
                onChange={(e) => setVolDistrict(e.target.value as KarachiDistrict)}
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
                Availability
              </label>
              <select
                value={volAvailability}
                onChange={(e) =>
                  setVolAvailability(e.target.value as 'available' | 'busy' | 'offline')
                }
                className={INPUT_CLASS}
              >
                <option value="available">Available for dispatch</option>
                <option value="busy">Currently busy</option>
                <option value="offline">Offline</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Skills (comma-separated)
            </label>
            <input
              type="text"
              value={volSkillsText}
              onChange={(e) => setVolSkillsText(e.target.value)}
              placeholder="e.g., ration delivery, medical aid, driving, tutoring"
              className={INPUT_CLASS}
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={volHasVehicle}
              onChange={(e) => setVolHasVehicle(e.target.checked)}
              className="w-4 h-4 accent-[#12B8A6]"
            />
            <span>I have access to a motorbike / vehicle for deliveries</span>
          </label>

          {volError && (
            <div className="p-3 text-xs text-rose-200 bg-rose-500/12 border border-rose-400/30 rounded-xl">
              {volError}
            </div>
          )}
          {volMsg && (
            <div className="p-3 text-xs text-emerald-200 bg-emerald-500/12 border border-emerald-400/30 rounded-xl">
              {volMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={volSaving}
            className="px-5 py-2.5 text-sm font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-xl hover:brightness-110 cursor-pointer disabled:opacity-60"
          >
            {volSaving ? 'Saving...' : 'Save Dispatch Profile'}
          </button>
        </form>
      </div>
    );
  }

  if (activeTab === 'activity') {
    return (
      <div className="space-y-6 animate-fade-up">
        <div>
          <p className="text-xs font-medium text-[#42D9E8]">Volunteer Analytics</p>
          <h2 className="text-2xl font-bold text-[#F8FAFC] mt-0.5">Activity & History</h2>
        </div>

        <div className="glass-card rounded-2xl p-6">
          <h3 className="text-sm font-semibold text-[#F8FAFC] mb-4">Your Tasks by Category</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryBreakdown}>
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
                <Bar dataKey="tasks" name="Tasks" fill="#12B8A6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-white/[0.08]">
            <h3 className="text-sm font-semibold text-[#F8FAFC]">Assignment Timeline</h3>
          </div>
          {myTasks.length === 0 ? (
            <EmptyState
              icon={HandHeart}
              title="No assignments yet"
              description="Accept an open task from Available Tasks to build your delivery record."
            />
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {myTasks.map((task) => (
                <div
                  key={task.id}
                  className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-white/[0.02]"
                >
                  <div>
                    <p className="text-sm font-semibold text-[#F8FAFC]">{task.title}</p>
                    <p className="text-xs text-slate-400 mt-0.5 font-mono">
                      {task.id} · {CATEGORY_LABELS[task.category]} · {task.district}
                      {task.matchedOrgName ? ` · ${task.matchedOrgName}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge status={task.status} />
                    {task.status === 'in_progress' && (
                      <button
                        type="button"
                        disabled={busyId === task.id}
                        onClick={() => void handleComplete(task.id)}
                        className="px-3.5 py-1.5 text-xs font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-lg hover:brightness-110 cursor-pointer disabled:opacity-50"
                      >
                        Mark Completed
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-7 animate-fade-up">
      <div>
        <p className="text-xs font-medium text-[#42D9E8]">Volunteer Dispatch</p>
        <h2 className="text-2xl font-bold text-[#F8FAFC] mt-0.5">
          Ready to serve, {profile.displayName.split(' ')[0]}
        </h2>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Available Tasks" value={availableTasks.length} hint="Matched & ready" icon={HandHeart} accent="cyan" />
        <KpiCard label="In Progress" value={activeCount} hint="Assigned to you" icon={Truck} accent="teal" />
        <KpiCard label="Completed" value={completedCount} hint="Confirmed deliveries" icon={CheckCircle2} accent="emerald" />
        <KpiCard label="Availability" value={volAvailability} hint={`${volDistrict} zone`} icon={MapPin} accent="slate" />
      </div>

      {actionError && (
        <div role="alert" className="p-4 text-sm text-amber-200 bg-amber-500/12 border border-amber-400/30 rounded-xl">
          {actionError}
        </div>
      )}
      {actionMsg && (
        <div className="p-4 text-sm text-emerald-200 bg-emerald-500/12 border border-emerald-400/30 rounded-xl flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
          <span>{actionMsg}</span>
        </div>
      )}

      {myTasks.some((t) => t.status === 'in_progress') && (
        <section className="glass-panel rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[#F8FAFC]">Active Deliveries</h3>
              <p className="text-xs text-slate-400">Mark completed after resident handoff</p>
            </div>
            <PackageCheck className="w-5 h-5 text-[#42D9E8]" />
          </div>
          <div className="divide-y divide-white/[0.06]">
            {myTasks
              .filter((t) => t.status === 'in_progress')
              .map((task) => (
                <div
                  key={task.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-sm font-semibold text-[#F8FAFC]">{task.title}</p>
                    <p className="text-xs text-slate-400 mt-1">
                      {task.id} · {CATEGORY_LABELS[task.category]} · {task.district}
                      {task.area ? ` (${task.area})` : ''} · Household: {task.beneficiaryLabel} ({task.householdSize})
                    </p>
                    {task.matchedOrgName && (
                      <p className="text-xs text-[#2DD4BF] mt-1">Pickup: {task.matchedOrgName}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={busyId === task.id}
                    onClick={() => void handleComplete(task.id)}
                    className="px-4 py-2 text-xs font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-xl hover:brightness-110 transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {busyId === task.id ? 'Updating...' : 'Mark Completed'}
                  </button>
                </div>
              ))}
          </div>
        </section>
      )}

      <section className="glass-card rounded-2xl overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#F8FAFC]">Available Community Tasks</h3>
            <p className="text-xs text-slate-400">Human-verified requests awaiting pickup</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              className="px-3 py-1.5 text-xs text-slate-200 bg-[#081426]/80 border border-white/10 rounded-lg"
            >
              <option value="all">All Districts</option>
              {KARACHI_DISTRICTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-1.5 text-xs text-slate-200 bg-[#081426]/80 border border-white/10 rounded-lg"
            >
              <option value="all">All Categories</option>
              {ASSISTANCE_CATEGORY_LIST.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter tasks by urgency"
              value={urgencyFilter}
              onChange={(e) => setUrgencyFilter(e.target.value)}
              className="px-3 py-1.5 text-xs text-slate-200 bg-[#081426]/80 border border-white/10 rounded-lg"
            >
              <option value="all">All Urgencies</option>
              {(['critical', 'high', 'medium', 'low'] as UrgencyLevel[]).map((u) => (
                <option key={u} value={u}>
                  {URGENCY_LABELS[u]}
                </option>
              ))}
            </select>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-2.5 py-1.5 text-xs font-medium text-[#42D9E8] bg-[#42D9E8]/10 border border-[#42D9E8]/25 rounded-lg hover:bg-[#42D9E8]/20 cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2].map((i) => (
              <div key={i} className="h-36 bg-white/[0.04] rounded-xl animate-pulse" />
            ))}
          </div>
        ) : availableTasks.length === 0 ? (
          hasActiveFilters ? (
            <EmptyState
              icon={HandHeart}
              title="No matching tasks for your filters"
              description="No approved tasks match your selected district, category, or urgency filter. Requests still pending human approval stay hidden until matched."
              actionLabel="Reset Filters"
              onAction={resetFilters}
            />
          ) : hasMatchedTasks && declinedIds.length > 0 ? (
            <EmptyState
              icon={HandHeart}
              title="All open tasks hidden for this session"
              description="You declined or hid the currently available matched tasks for this session."
              actionLabel="Restore Hidden Tasks"
              onAction={() => setDeclinedIds([])}
            />
          ) : (
            <EmptyState
              icon={HandHeart}
              title="No open tasks right now"
              description="Requests still awaiting human review remain private and hidden from volunteers. Once an administrator or partner organization verifies and matches a request, it will appear here automatically."
            />
          )
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-5">
            {availableTasks.map((task) => (
              <article
                key={task.id}
                className="rounded-xl bg-[#081426]/65 border border-white/[0.08] p-5 flex flex-col justify-between hover:border-[#42D9E8]/30 transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-2">
                    <span className="font-mono">
                      {task.id} · {CATEGORY_LABELS[task.category]}
                    </span>
                    <UrgencyText urgency={task.urgency} />
                  </div>
                  <h4 className="text-sm font-semibold text-[#F8FAFC]">{task.title}</h4>
                  <p className="mt-1.5 text-xs text-slate-400 leading-relaxed line-clamp-2">
                    {task.description}
                  </p>
                  <div className="mt-3 flex items-center gap-1.5 text-xs text-slate-300">
                    <MapPin className="w-3.5 h-3.5 text-[#42D9E8] shrink-0" />
                    <span>
                      {task.district}
                      {task.area ? ` (${task.area})` : ''}
                      {task.matchedOrgName ? ` · ${task.matchedOrgName}` : ''}
                    </span>
                  </div>
                </div>

                <div className="mt-4 pt-3.5 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400 truncate">
                    {STATUS_LABELS[task.status]} · {task.beneficiaryLabel}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDeclineLocal(task.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-white/5 border border-white/10 rounded-lg hover:bg-white/10 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                      Decline
                    </button>
                    <button
                      type="button"
                      disabled={busyId === task.id}
                      onClick={() => void handleAccept(task.id)}
                      className="px-4 py-1.5 text-xs font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-lg hover:brightness-110 transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {busyId === task.id ? 'Assigning...' : 'Accept Task'}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
