import { useState, type FormEvent } from 'react';
import {
  HandHeart,
  Info,
  Package,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import {
  ASSISTANCE_CATEGORY_LIST,
  CATEGORY_LABELS,
  KARACHI_DISTRICTS,
  type AssistanceCategory,
  type KarachiDistrict,
  type ResourceItem,
  type UserProfile,
} from '../types/khidmat';
import type { DonationRecord, DonationStatus } from '../types/domain';
import { GlassCard, Reveal } from './ui/MotionPrimitives';

interface DonationsPanelProps {
  profile: UserProfile;
  donations: DonationRecord[];
  resources: ResourceItem[];
  onCreateDonation: (payload: {
    orgId: string;
    type: 'monetary' | 'in_kind';
    category: AssistanceCategory;
    district: KarachiDistrict;
    amountPkr: number;
    itemDescription?: string;
  }) => Promise<void>;
  onUpdateDonationStatus: (donationId: string, status: DonationStatus) => Promise<void>;
}

const DONATION_STATUS_BADGE: Record<DonationStatus, string> = {
  pledged: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
  received: 'bg-[#42D9E8]/15 text-[#42D9E8] border-[#42D9E8]/30',
  allocated: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
  cancelled: 'bg-slate-500/15 text-slate-300 border-slate-400/30',
};

export function DonationsPanel({
  profile,
  donations,
  resources,
  onCreateDonation,
  onUpdateDonationStatus,
}: DonationsPanelProps) {
  const [type, setType] = useState<'monetary' | 'in_kind'>('monetary');
  const [category, setCategory] = useState<AssistanceCategory>('food');
  const [district, setDistrict] = useState<KarachiDistrict>(profile.district);
  const [amountPkr, setAmountPkr] = useState('5000');
  const [itemDescription, setItemDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const totalPledgedPkr = donations
    .filter((d) => d.status !== 'cancelled')
    .reduce((sum, d) => sum + d.amountPkr, 0);
  const totalReceivedPkr = donations
    .filter((d) => d.status === 'received' || d.status === 'allocated')
    .reduce((sum, d) => sum + d.amountPkr, 0);
  const totalAllocatedPkr = donations
    .filter((d) => d.status === 'allocated')
    .reduce((sum, d) => sum + d.amountPkr, 0);
  const utilizationPct =
    totalPledgedPkr > 0 ? Math.round((totalAllocatedPkr / totalPledgedPkr) * 100) : null;
  const totalInventoryUnits = resources.reduce((sum, r) => sum + r.quantity, 0);

  const orgInventorySummary = Array.from(
    resources
      .reduce(
        (acc, item) => {
          const key = item.orgName || 'Partner Hub';
          const prev = acc.get(key) ?? {
            orgName: key,
            lots: 0,
            totalUnits: 0,
            lowStockLots: 0,
            expiringLots: 0,
          };
          prev.lots += 1;
          prev.totalUnits += item.quantity;
          if (item.quantity <= item.lowStockThreshold) prev.lowStockLots += 1;
          if (item.expiresAt) {
            const ms = Date.parse(item.expiresAt) - Date.now();
            if (!Number.isNaN(ms) && ms <= 30 * 24 * 60 * 60 * 1000) {
              prev.expiringLots += 1;
            }
          }
          acc.set(key, prev);
          return acc;
        },
        new Map<
          string,
          { orgName: string; lots: number; totalUnits: number; lowStockLots: number; expiringLots: number }
        >(),
      )
      .values(),
  ).sort((a, b) => b.totalUnits - a.totalUnits);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const parsedAmount = Number(amountPkr);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setError('Enter a valid estimated PKR amount (0 or higher).');
      return;
    }
    if (type === 'in_kind' && itemDescription.trim().length < 3) {
      setError('Please describe the in-kind items pledged.');
      return;
    }
    setSubmitting(true);
    try {
      await onCreateDonation({
        orgId: profile.uid,
        type,
        category,
        district,
        amountPkr: Math.round(parsedAmount),
        itemDescription: itemDescription.trim() || undefined,
      });
      setItemDescription('');
      setAmountPkr('5000');
      setFeedback('Pledge recorded transparently. Payment must be verified offline.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record donation.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatus = async (id: string, next: DonationStatus) => {
    setBusyId(id);
    setError(null);
    try {
      await onUpdateDonationStatus(id, next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update donation status.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <Reveal>
        <div>
          <h1 className="text-2xl font-bold text-[#F8FAFC]">
            Donations & Resource Transparency
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Track pledged, received, and allocated support alongside verified supply inventory.
          </p>
        </div>
      </Reveal>

      <div className="p-3.5 rounded-xl bg-[#42D9E8]/8 border border-[#42D9E8]/25 flex items-start gap-2.5 text-xs text-[#CBD5E1]">
        <Info className="w-4 h-4 text-[#42D9E8] shrink-0 mt-0.5" />
        <span>
          <strong className="text-[#F8FAFC]">No live payment gateway connected:</strong> entries below represent manual pledges or verified offline transfers. KHIDMAT AI does not collect card details or confirm online payments.
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <GlassCard className="p-5">
          <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
            <HandHeart className="w-4 h-4 text-[#42D9E8]" />
            Recorded Pledges
          </div>
          <p className="text-2xl font-bold text-[#F8FAFC] mt-2">
            PKR {totalPledgedPkr.toLocaleString()}
          </p>
          <p className="text-xs text-[#94A3B8] mt-1">
            {donations.filter((d) => d.status !== 'cancelled').length} active entries
          </p>
        </GlassCard>

        <GlassCard className="p-5">
          <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
            <ShieldCheck className="w-4 h-4 text-[#12B8A6]" />
            Verified Received
          </div>
          <p className="text-2xl font-bold text-[#F8FAFC] mt-2">
            PKR {totalReceivedPkr.toLocaleString()}
          </p>
          <p className="text-xs text-[#94A3B8] mt-1">Confirmed offline receipts</p>
        </GlassCard>

        <GlassCard className="p-5">
          <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
            <ShieldCheck className="w-4 h-4 text-emerald-300" />
            Allocated & Utilization
          </div>
          <p className="text-2xl font-bold text-[#F8FAFC] mt-2">
            PKR {totalAllocatedPkr.toLocaleString()}
          </p>
          <p className="text-xs text-[#94A3B8] mt-1">
            {utilizationPct === null ? 'No pledges recorded yet' : `${utilizationPct}% of pledged value allocated`}
          </p>
        </GlassCard>

        <GlassCard className="p-5">
          <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
            <Package className="w-4 h-4 text-[#12B8A6]" />
            Inventory Units
          </div>
          <p className="text-2xl font-bold text-[#F8FAFC] mt-2">
            {totalInventoryUnits.toLocaleString()}
          </p>
          <p className="text-xs text-[#94A3B8] mt-1">{resources.length} tracked supply lots</p>
        </GlassCard>
      </div>

      <GlassCard className="p-5 sm:p-6">
        <h2 className="text-base font-semibold text-[#F8FAFC] mb-1">
          Organization-wise Inventory Summary
        </h2>
        <p className="text-xs text-[#94A3B8] mb-4">
          Live breakdown of supply lots, units, low-stock flags, and near-expiry alerts (≤30 days)
        </p>
        {orgInventorySummary.length === 0 ? (
          <div className="p-5 text-center text-sm text-[#94A3B8] border border-dashed border-white/10 rounded-xl">
            No inventory lots recorded in Cloud Firestore yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-slate-400">
                  <th className="py-2.5 pr-4">Organization</th>
                  <th className="py-2.5 px-3 text-right">Lots</th>
                  <th className="py-2.5 px-3 text-right">Total Units</th>
                  <th className="py-2.5 px-3 text-right">Low Stock</th>
                  <th className="py-2.5 pl-3 text-right">Expiring ≤30d</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {orgInventorySummary.map((row) => (
                  <tr key={row.orgName} className="hover:bg-white/[0.03]">
                    <td className="py-2.5 pr-4 font-medium text-[#F8FAFC]">{row.orgName}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-200">{row.lots}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#42D9E8]">
                      {row.totalUnits.toLocaleString()}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono ${
                        row.lowStockLots > 0 ? 'text-amber-300' : 'text-slate-400'
                      }`}
                    >
                      {row.lowStockLots}
                    </td>
                    <td
                      className={`py-2.5 pl-3 text-right font-mono ${
                        row.expiringLots > 0 ? 'text-rose-300' : 'text-slate-400'
                      }`}
                    >
                      {row.expiringLots}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>

      {(profile.role === 'organization' || profile.role === 'admin') && (
        <GlassCard className="p-5 sm:p-6">
          <h2 className="text-base font-semibold text-[#F8FAFC] mb-1">
            Log New Pledge / Offline Transfer
          </h2>
          <p className="text-xs text-[#94A3B8] mb-4">
            Every entry starts as &ldquo;pledged&rdquo; until staff confirm receipt and allocation.
          </p>
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">Type</label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as 'monetary' | 'in_kind')}
                  className="w-full px-3 py-2.5 text-sm bg-[#081426] border border-white/12 rounded-xl text-[#F8FAFC] focus:outline-none focus:border-[#12B8A6]"
                >
                  <option value="monetary">Monetary (Offline Transfer)</option>
                  <option value="in_kind">In-Kind Goods</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">Category</label>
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
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">District</label>
                <select
                  value={district}
                  onChange={(e) => setDistrict(e.target.value as KarachiDistrict)}
                  className="w-full px-3 py-2.5 text-sm bg-[#081426] border border-white/12 rounded-xl text-[#F8FAFC] focus:outline-none focus:border-[#12B8A6]"
                >
                  {KARACHI_DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                  Value (PKR)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100000000}
                  value={amountPkr}
                  onChange={(e) => setAmountPkr(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-[#081426] border border-white/12 rounded-xl text-[#F8FAFC] focus:outline-none focus:border-[#12B8A6]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Item / Purpose Notes {type === 'in_kind' ? '(Required)' : '(Optional)'}
              </label>
              <input
                type="text"
                maxLength={240}
                value={itemDescription}
                onChange={(e) => setItemDescription(e.target.value)}
                placeholder="e.g., 25 family ration packs or offline bank transfer note"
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
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-xl hover:brightness-110 cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              {submitting ? 'Recording...' : 'Record Pledge'}
            </button>
          </form>
        </GlassCard>
      )}

      <GlassCard className="p-5 sm:p-6">
        <h2 className="text-base font-semibold text-[#F8FAFC] mb-4">Donation Ledger</h2>
        {donations.length === 0 ? (
          <div className="p-6 text-center text-sm text-[#94A3B8] border border-dashed border-white/10 rounded-xl">
            No donation records yet. Pledged monetary or in-kind support will appear here.
          </div>
        ) : (
          <div className="space-y-3">
            {donations.map((d) => (
              <div
                key={d.id}
                className="p-4 rounded-xl bg-[#081426]/60 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#F8FAFC]">
                      PKR {d.amountPkr.toLocaleString()} · {CATEGORY_LABELS[d.category]}
                    </span>
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 border rounded-full ${
                        DONATION_STATUS_BADGE[d.status]
                      }`}
                    >
                      {d.status}
                    </span>
                    {d.isDemo && (
                      <span className="text-[10px] font-semibold uppercase text-amber-300 bg-amber-500/15 border border-amber-400/25 px-1.5 py-0.5 rounded">
                        Demo
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#94A3B8] mt-1">
                    {d.type === 'in_kind' ? 'In-kind' : 'Monetary'} · {d.district} · By{' '}
                    {d.donorLabel}
                  </p>
                  {d.itemDescription && (
                    <p className="text-xs text-[#CBD5E1] mt-1 break-words">{d.itemDescription}</p>
                  )}
                </div>

                {(profile.role === 'admin' || d.orgId === profile.uid) && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {d.status === 'pledged' && (
                      <button
                        type="button"
                        disabled={busyId === d.id}
                        onClick={() => void handleStatus(d.id, 'received')}
                        className="px-3 py-1.5 text-xs font-medium text-[#42D9E8] bg-[#42D9E8]/10 border border-[#42D9E8]/30 rounded-lg hover:bg-[#42D9E8]/20 cursor-pointer disabled:opacity-50"
                      >
                        Mark Received
                      </button>
                    )}
                    {d.status === 'received' && (
                      <button
                        type="button"
                        disabled={busyId === d.id}
                        onClick={() => void handleStatus(d.id, 'allocated')}
                        className="px-3 py-1.5 text-xs font-medium text-emerald-300 bg-emerald-500/12 border border-emerald-400/30 rounded-lg hover:bg-emerald-500/20 cursor-pointer disabled:opacity-50"
                      >
                        Mark Allocated
                      </button>
                    )}
                    {(d.status === 'pledged' || d.status === 'received') && (
                      <button
                        type="button"
                        disabled={busyId === d.id}
                        onClick={() => void handleStatus(d.id, 'cancelled')}
                        className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-white/5 border border-white/10 rounded-lg hover:bg-white/10 cursor-pointer disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
