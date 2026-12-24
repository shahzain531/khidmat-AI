import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  Info,
  Megaphone,
  Power,
  Send,
  ShieldAlert,
} from 'lucide-react';
import {
  ASSISTANCE_CATEGORY_LIST,
  CATEGORY_LABELS,
  KARACHI_DISTRICTS,
  type AssistanceCategory,
  type KarachiDistrict,
  type UserProfile,
} from '../types/khidmat';
import type { CommunityAlertRecord, NotificationRecord } from '../types/domain';
import { GlassCard, Reveal } from './ui/MotionPrimitives';

interface AlertsPanelProps {
  profile: UserProfile;
  notifications: NotificationRecord[];
  alerts: CommunityAlertRecord[];
  canPublishAlerts: boolean;
  onMarkRead: (notificationId: string) => Promise<void>;
  onPublishAlert: (payload: {
    title: string;
    message: string;
    district: KarachiDistrict | 'All';
    severity: 'info' | 'warning' | 'urgent';
    category: AssistanceCategory;
  }) => Promise<void>;
  onToggleAlert?: (alertId: string, active: boolean) => Promise<void>;
}

const SEVERITY_STYLES: Record<
  CommunityAlertRecord['severity'],
  { label: string; badge: string; icon: typeof Info }
> = {
  info: {
    label: 'Advisory',
    badge: 'bg-[#42D9E8]/12 text-[#42D9E8] border-[#42D9E8]/30',
    icon: Info,
  },
  warning: {
    label: 'Notice',
    badge: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
    icon: AlertTriangle,
  },
  urgent: {
    label: 'Urgent Advisory',
    badge: 'bg-rose-500/15 text-rose-300 border-rose-400/30',
    icon: ShieldAlert,
  },
};

export function AlertsPanel({
  profile,
  notifications,
  alerts,
  canPublishAlerts,
  onMarkRead,
  onPublishAlert,
  onToggleAlert,
}: AlertsPanelProps) {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [district, setDistrict] = useState<KarachiDistrict | 'All'>('All');
  const [severity, setSeverity] = useState<'info' | 'warning' | 'urgent'>('info');
  const [category, setCategory] = useState<AssistanceCategory>('food');
  const [publishing, setPublishing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handlePublish = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (title.trim().length < 4) {
      setError('Alert title must be at least 4 characters.');
      return;
    }
    if (message.trim().length < 10) {
      setError('Alert message must be at least 10 characters.');
      return;
    }
    setPublishing(true);
    try {
      await onPublishAlert({
        title: title.trim(),
        message: message.trim(),
        district,
        severity,
        category,
      });
      setTitle('');
      setMessage('');
      setFeedback('Community advisory published to Cloud Firestore.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish alert.');
    } finally {
      setPublishing(false);
    }
  };

  const handleMark = async (id: string) => {
    setBusyId(id);
    try {
      await onMarkRead(id);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggle = async (id: string, next: boolean) => {
    if (!onToggleAlert) return;
    setBusyId(id);
    try {
      await onToggleAlert(id, next);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <Reveal>
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[#F8FAFC]">
              Notifications & Community Alerts
            </h1>
            <p className="text-sm text-[#94A3B8] mt-1">
              In-app updates scoped to your account plus verified Karachi welfare advisories.
            </p>
          </div>
          <span className="text-xs font-medium text-[#42D9E8] bg-[#42D9E8]/10 border border-[#42D9E8]/25 px-3 py-1.5 rounded-full self-start sm:self-auto">
            {unreadCount} unread notification{unreadCount === 1 ? '' : 's'}
          </span>
        </div>
      </Reveal>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <GlassCard className="p-5 sm:p-6">
          <div className="flex items-center gap-2.5 mb-4">
            <div className="w-8 h-8 rounded-lg bg-[#12B8A6]/15 border border-[#12B8A6]/30 flex items-center justify-center">
              <Bell className="w-4 h-4 text-[#42D9E8]" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#F8FAFC]">Personal Notifications</h2>
              <p className="text-xs text-[#94A3B8]">Private updates for {profile.displayName}</p>
            </div>
          </div>

          {notifications.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#94A3B8] border border-dashed border-white/10 rounded-xl">
              No personal notifications yet. Updates about requests, matches, and assignments will appear here.
            </div>
          ) : (
            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-4 rounded-xl border transition-colors ${
                    n.read
                      ? 'bg-[#081426]/55 border-white/8'
                      : 'bg-[#12B8A6]/8 border-[#12B8A6]/30'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {!n.read && (
                          <span className="w-2 h-2 rounded-full bg-[#42D9E8] shrink-0" />
                        )}
                        <p className="text-sm font-semibold text-[#F8FAFC] break-words">
                          {n.title}
                        </p>
                      </div>
                      <p className="text-xs text-[#CBD5E1] mt-1 leading-relaxed break-words">
                        {n.body}
                      </p>
                      <p className="text-[11px] text-[#64748B] mt-2">
                        {new Date(n.createdAtIso).toLocaleString()}
                      </p>
                    </div>
                    {!n.read && (
                      <button
                        type="button"
                        disabled={busyId === n.id}
                        onClick={() => void handleMark(n.id)}
                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#42D9E8] bg-[#42D9E8]/10 border border-[#42D9E8]/25 rounded-lg hover:bg-[#42D9E8]/20 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        Mark read
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>

        <GlassCard className="p-5 sm:p-6">
          <div className="flex items-center gap-2.5 mb-4">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-400/30 flex items-center justify-center">
              <Megaphone className="w-4 h-4 text-amber-300" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#F8FAFC]">Karachi Community Advisories</h2>
              <p className="text-xs text-[#94A3B8]">
                Published announcements only — not automated emergency telemetry
              </p>
            </div>
          </div>

          {alerts.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#94A3B8] border border-dashed border-white/10 rounded-xl">
              No active community advisories published right now.
            </div>
          ) : (
            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {alerts.map((alert) => {
                const style = SEVERITY_STYLES[alert.severity] || SEVERITY_STYLES.info;
                const SevIcon = style.icon;
                const canManage =
                  onToggleAlert && (profile.role === 'admin' || alert.authorId === profile.uid);
                return (
                  <div
                    key={alert.id}
                    className={`p-4 rounded-xl border ${
                      alert.active
                        ? 'bg-[#081426]/60 border-white/10'
                        : 'bg-[#081426]/30 border-white/5 opacity-70'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium border rounded-full ${style.badge}`}
                        >
                          <SevIcon className="w-3 h-3" />
                          {style.label}
                        </span>
                        <span className="text-[11px] text-[#94A3B8]">
                          {alert.district === 'All' ? 'All Karachi' : alert.district} ·{' '}
                          {CATEGORY_LABELS[alert.category]}
                        </span>
                        {alert.isDemo && (
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-300 bg-amber-500/15 border border-amber-400/25 px-1.5 py-0.5 rounded">
                            Demo
                          </span>
                        )}
                      </div>
                      {canManage && (
                        <button
                          type="button"
                          disabled={busyId === alert.id}
                          onClick={() => void handleToggle(alert.id, !alert.active)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#CBD5E1] bg-white/5 border border-white/10 rounded-lg hover:bg-white/10 cursor-pointer disabled:opacity-50"
                        >
                          <Power className="w-3 h-3" />
                          {alert.active ? 'Archive' : 'Reactivate'}
                        </button>
                      )}
                    </div>
                    <h3 className="text-sm font-semibold text-[#F8FAFC] mt-2 break-words">
                      {alert.title}
                    </h3>
                    <p className="text-xs text-[#CBD5E1] mt-1 leading-relaxed break-words">
                      {alert.message}
                    </p>
                    <p className="text-[11px] text-[#64748B] mt-2">
                      {new Date(alert.createdAtIso).toLocaleString()}
                      {!alert.active && ' · Archived'}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </GlassCard>
      </div>

      {canPublishAlerts && (
        <GlassCard className="p-5 sm:p-6">
          <h2 className="text-base font-semibold text-[#F8FAFC] mb-1">
            Publish Community Advisory
          </h2>
          <p className="text-xs text-[#94A3B8] mb-4">
            Share verified camp schedules, distribution notices, or shortage advisories. Only publish factual information.
          </p>

          <form onSubmit={(e) => void handlePublish(e)} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                  Target District
                </label>
                <select
                  value={district}
                  onChange={(e) => setDistrict(e.target.value as KarachiDistrict | 'All')}
                  className="w-full px-3 py-2.5 text-sm bg-[#081426] border border-white/12 rounded-xl text-[#F8FAFC] focus:outline-none focus:border-[#12B8A6]"
                >
                  <option value="All">All Karachi Districts</option>
                  {KARACHI_DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                  Severity
                </label>
                <select
                  value={severity}
                  onChange={(e) =>
                    setSeverity(e.target.value as 'info' | 'warning' | 'urgent')
                  }
                  className="w-full px-3 py-2.5 text-sm bg-[#081426] border border-white/12 rounded-xl text-[#F8FAFC] focus:outline-none focus:border-[#12B8A6]"
                >
                  <option value="info">Advisory (Info)</option>
                  <option value="warning">Notice (Warning)</option>
                  <option value="urgent">Urgent Advisory</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as AssistanceCategory)}
                  className="w-full px-3 py-2.5 text-sm bg-[#081426] border border-white/12 rounded-xl text-[#F8FAFC] focus:outline-none focus:border-[#12B8A6]"
                >
                  {ASSISTANCE_CATEGORY_LIST.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Headline
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={140}
                placeholder="e.g., Ration distribution schedule — Korangi Sector 32"
                className="w-full px-3.5 py-2.5 text-sm bg-[#081426] border border-white/12 rounded-xl text-[#F8FAFC] placeholder-[#64748B] focus:outline-none focus:border-[#12B8A6]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Message
              </label>
              <textarea
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                maxLength={800}
                placeholder="Include verified location, timing, items available, and contact instructions."
                className="w-full px-3.5 py-2.5 text-sm bg-[#081426] border border-white/12 rounded-xl text-[#F8FAFC] placeholder-[#64748B] focus:outline-none focus:border-[#12B8A6]"
              />
            </div>

            {error && (
              <div className="p-3 text-xs text-rose-200 bg-rose-500/12 border border-rose-400/30 rounded-xl">
                {error}
              </div>
            )}
            {feedback && (
              <div className="p-3 text-xs text-emerald-200 bg-emerald-500/12 border border-emerald-400/30 rounded-xl">
                {feedback}
              </div>
            )}

            <button
              type="submit"
              disabled={publishing}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-xl hover:brightness-110 transition-all cursor-pointer disabled:opacity-60"
            >
              <Send className="w-4 h-4" />
              {publishing ? 'Publishing...' : 'Publish Advisory'}
            </button>
          </form>
        </GlassCard>
      )}
    </div>
  );
}
