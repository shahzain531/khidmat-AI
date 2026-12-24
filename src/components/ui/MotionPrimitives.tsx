import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  CheckCircle2,
  Clock,
  Handshake,
  ShieldAlert,
  Truck,
  type LucideIcon,
} from 'lucide-react';
import { STATUS_LABELS, type RequestStatus, type UrgencyLevel } from '../../types/khidmat';

interface AnimatedCounterProps {
  value: number;
  suffix?: string;
  durationMs?: number;
  className?: string;
}

/**
 * Smooth GPU-friendly tabular number counter that respects prefers-reduced-motion.
 */
export function AnimatedCounter({
  value,
  suffix = '',
  durationMs = 900,
  className = '',
}: AnimatedCounterProps) {
  const [display, setDisplay] = useState<number>(value);
  const hasAnimated = useRef(false);
  const ref = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || value === 0) {
      setDisplay(value);
      return;
    }

    const animate = () => {
      const start = performance.now();
      const from = hasAnimated.current ? display : 0;
      hasAnimated.current = true;
      let rafId = 0;

      const tick = (now: number) => {
        const elapsed = now - start;
        const progress = Math.min(1, elapsed / durationMs);
        const eased = 1 - Math.pow(1 - progress, 3);
        const current = Math.round(from + (value - from) * eased);
        setDisplay(current);
        if (progress < 1) {
          rafId = requestAnimationFrame(tick);
        }
      };

      rafId = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(rafId);
    };

    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      return animate();
    }

    let cleanup: (() => void) | undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          cleanup = animate();
          observer.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    observer.observe(node);

    return () => {
      observer.disconnect();
      cleanup?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, durationMs]);

  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      {display.toLocaleString()}
      {suffix}
    </span>
  );
}

interface RevealProps {
  children: ReactNode;
  delayMs?: number;
  className?: string;
}

/**
 * Lightweight compositor-only scroll reveal. Defaults to visible after short mount
 * if IntersectionObserver isn't triggered, preventing trapped hidden content.
 */
export function Reveal({ children, delayMs = 0, className = '' }: RevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const node = ref.current;
    if (!node) {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' },
    );
    observer.observe(node);

    // Fallback safety timer so above-the-fold sections never stay dimmed
    const timer = window.setTimeout(() => setVisible(true), 700);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, []);

  return (
    <div
      ref={ref}
      className={className}
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? 'translate3d(0, 0, 0)' : 'translate3d(0, 14px, 0)',
        transition: `opacity 420ms cubic-bezier(0.16, 1, 0.3, 1) ${delayMs}ms, transform 420ms cubic-bezier(0.16, 1, 0.3, 1) ${delayMs}ms`,
      }}
    >
      {children}
    </div>
  );
}

export function GlassCard({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`glass-card rounded-2xl ${className}`}>{children}</div>;
}

const STATUS_CONFIG: Record<
  RequestStatus,
  { color: string; bg: string; icon: LucideIcon }
> = {
  pending: {
    color: 'text-amber-300',
    bg: 'bg-amber-500/12 border-amber-400/25',
    icon: Clock,
  },
  under_review: {
    color: 'text-amber-300',
    bg: 'bg-amber-500/12 border-amber-400/25',
    icon: Clock,
  },
  needs_human_review: {
    color: 'text-orange-300',
    bg: 'bg-orange-500/12 border-orange-400/25',
    icon: ShieldAlert,
  },
  matched: {
    color: 'text-teal-300',
    bg: 'bg-teal-500/12 border-teal-400/30',
    icon: Handshake,
  },
  in_progress: {
    color: 'text-cyan-300',
    bg: 'bg-cyan-500/12 border-cyan-400/30',
    icon: Truck,
  },
  completed: {
    color: 'text-emerald-300',
    bg: 'bg-emerald-500/12 border-emerald-400/30',
    icon: CheckCircle2,
  },
  waitlisted: {
    color: 'text-indigo-300',
    bg: 'bg-indigo-500/12 border-indigo-400/30',
    icon: Clock,
  },
  cancelled: {
    color: 'text-slate-300',
    bg: 'bg-slate-500/12 border-slate-400/25',
    icon: ShieldAlert,
  },
  rejected: {
    color: 'text-rose-300',
    bg: 'bg-rose-500/12 border-rose-400/30',
    icon: ShieldAlert,
  },
};

export function StatusBadge({ status }: { status: RequestStatus }) {
  const cfg = STATUS_CONFIG[status];
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium whitespace-nowrap ${cfg.bg} ${cfg.color}`}
    >
      <Icon className="w-3 h-3 shrink-0" />
      <span>{STATUS_LABELS[status]}</span>
    </span>
  );
}

export function UrgencyText({ urgency }: { urgency: UrgencyLevel }) {
  const styles: Record<UrgencyLevel, string> = {
    low: 'text-slate-400',
    medium: 'text-sky-300',
    high: 'text-amber-300',
    critical: 'text-rose-300 font-semibold',
  };
  const labels: Record<UrgencyLevel, string> = {
    low: 'Low',
    medium: 'Medium',
    high: 'High',
    critical: 'Critical',
  };
  return <span className={`text-xs ${styles[urgency]}`}>{labels[urgency]}</span>;
}

interface KpiCardProps {
  label: string;
  value: number | string;
  hint: string;
  icon: LucideIcon;
  accent?: 'teal' | 'cyan' | 'amber' | 'emerald' | 'slate';
}

const ACCENT_ICON_MAP: Record<NonNullable<KpiCardProps['accent']>, string> = {
  teal: 'bg-teal-500/15 text-[#2DD4BF] border-teal-400/25',
  cyan: 'bg-cyan-500/15 text-[#42D9E8] border-cyan-400/25',
  amber: 'bg-amber-500/15 text-amber-300 border-amber-400/25',
  emerald: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25',
  slate: 'bg-slate-400/15 text-slate-200 border-white/15',
};

export function KpiCard({
  label,
  value,
  hint,
  icon: Icon,
  accent = 'teal',
}: KpiCardProps) {
  return (
    <div className="glass-card glass-card-interactive rounded-2xl p-5 flex flex-col justify-between relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-12 -right-12 w-28 h-28 rounded-full bg-gradient-to-br from-[#12B8A6]/18 to-transparent blur-2xl"
      />
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium text-slate-400 leading-snug">{label}</p>
        <div
          className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${ACCENT_ICON_MAP[accent]}`}
        >
          <Icon className="w-4 h-4" />
        </div>
      </div>
      <div className="mt-4">
        <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#F8FAFC] tabular-nums tracking-tight truncate">
          {typeof value === 'number' ? <AnimatedCounter value={value} /> : value}
        </p>
        <p className="mt-1 text-[11px] text-slate-400 truncate">{hint}</p>
      </div>
    </div>
  );
}

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="py-14 px-6 text-center flex flex-col items-center">
      <div className="w-12 h-12 rounded-2xl bg-[#10243D] border border-white/10 flex items-center justify-center text-[#42D9E8] mb-4">
        <Icon className="w-5 h-5" />
      </div>
      <h3 className="text-sm font-semibold text-[#F8FAFC]">{title}</h3>
      <p className="mt-1.5 text-xs text-slate-400 max-w-sm leading-relaxed">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 px-4 py-2 text-xs font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-lg hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
