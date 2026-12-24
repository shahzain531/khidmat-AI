import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  Database,
  Loader2,
  PackageX,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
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
import { seedDemoEcosystemData } from '../services/seedService';
import { GlassCard, Reveal } from './ui/MotionPrimitives';

interface ForecastPoint {
  periodLabel: string;
  predictedDemand: number;
  confidence: number;
}

interface ForecastResult {
  district: KarachiDistrict;
  category: AssistanceCategory;
  method: 'baseline_moving_average' | 'sklearn_ml_service';
  modelVersion: string;
  notice?: string;
  predictions: ForecastPoint[];
}

interface UnmetNeed {
  district: KarachiDistrict;
  category: AssistanceCategory;
  openRequests: number;
  waitlistedRequests: number;
  totalHouseholdsUnits: number;
  availableStock: number;
  deficitUnits: number;
  urgencyIndex: number;
  severity: 'balanced' | 'watch' | 'shortage' | 'critical';
}

interface ExpiryAlert {
  resourceId: string;
  name: string;
  district: KarachiDistrict;
  quantity: number;
  unit: string;
  alertType: 'expired' | 'expiring_soon' | 'low_stock';
  severity: 'info' | 'warning' | 'urgent';
  daysToExpiry: number | null;
  summary: string;
}

interface ForecastPanelProps {
  profile: UserProfile;
  requests: AssistanceRequest[];
  resources: ResourceItem[];
  onDataSeeded?: () => void;
}

const ILLUSTRATIVE_BASELINE: Record<AssistanceCategory, number[]> = {
  food: [22, 26, 28, 31, 35, 34, 39, 44],
  medicine: [14, 16, 15, 19, 21, 20, 23, 25],
  education: [8, 9, 11, 10, 12, 14, 13, 15],
  shelter: [5, 7, 6, 8, 9, 8, 10, 11],
  financial: [12, 14, 16, 15, 18, 20, 19, 22],
  emergency: [4, 6, 5, 9, 7, 6, 8, 10],
};

function getIsoWeekKey(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function buildWeeklyHistory(
  rows: AssistanceRequest[],
): { labels: string[]; counts: number[] } {
  const bucket = new Map<string, number>();
  rows.forEach((r) => {
    const key = getIsoWeekKey(r.createdAtIso);
    if (!key) return;
    bucket.set(key, (bucket.get(key) || 0) + 1);
  });
  const sorted = Array.from(bucket.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  return {
    labels: sorted.map(([k]) => k.replace(/^\d{4}-/, '')),
    counts: sorted.map(([, v]) => v),
  };
}

export function ForecastPanel({
  profile,
  requests,
  resources,
  onDataSeeded,
}: ForecastPanelProps) {
  const [district, setDistrict] = useState<'All' | KarachiDistrict>('All');
  const [category, setCategory] = useState<AssistanceCategory>('food');
  const [showBaselinePreview, setShowBaselinePreview] = useState(false);
  const [forecast, setForecast] = useState<ForecastResult | null>(null);
  const [unmetNeeds, setUnmetNeeds] = useState<UnmetNeed[]>([]);
  const [expiryAlerts, setExpiryAlerts] = useState<ExpiryAlert[]>([]);
  const [mlConfigured, setMlConfigured] = useState<boolean>(false);
  const [loading, setLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [seedMessage, setSeedMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sliceRequests = useMemo(
    () =>
      requests.filter(
        (r) =>
          (district === 'All' || r.district === district) && r.category === category,
      ),
    [requests, district, category],
  );

  const liveWeeklyHistory = useMemo(() => buildWeeklyHistory(sliceRequests), [sliceRequests]);
  const hasSufficientLiveHistory = sliceRequests.length >= 2 && liveWeeklyHistory.counts.length >= 1;
  const usingBaselinePreview = showBaselinePreview && !hasSufficientLiveHistory;

  const districtRadar = useMemo(() => {
    return KARACHI_DISTRICTS.map((dist) => {
      const distReqs = requests.filter(
        (r) =>
          r.district === dist &&
          r.status !== 'completed' &&
          r.status !== 'cancelled' &&
          r.status !== 'rejected',
      );
      const urgentCount = distReqs.filter(
        (r) => r.urgency === 'critical' || r.urgency === 'high',
      ).length;
      const stock = resources
        .filter((res) => res.district === dist)
        .reduce((sum, res) => sum + res.quantity, 0);
      const deficit = Math.max(0, distReqs.length - stock);
      return {
        district: dist,
        openRequests: distReqs.length,
        urgentCount,
        stock,
        deficit,
      };
    }).sort((a, b) => b.deficit - a.deficit || b.openRequests - a.openRequests);
  }, [requests, resources]);

  const runAnalytics = async () => {
    setLoading(true);
    setError(null);
    try {
      const capRes = await fetch('/api/intelligence/capabilities');
      if (capRes.ok) {
        const cap = (await capRes.json()) as { mlServiceConfigured?: boolean };
        setMlConfigured(Boolean(cap.mlServiceConfigured));
      }

      const targetDistrictForApi: KarachiDistrict = district === 'All' ? 'Korangi' : district;

      const forecastPromise =
        hasSufficientLiveHistory || usingBaselinePreview
          ? fetch('/api/intelligence/forecast', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                district: targetDistrictForApi,
                category,
                historicalCounts: hasSufficientLiveHistory
                  ? liveWeeklyHistory.counts
                  : ILLUSTRATIVE_BASELINE[category],
                horizonPeriods: 4,
                periodUnit: 'week',
              }),
            })
          : Promise.resolve(null);

      const [fRes, uRes, eRes] = await Promise.all([
        forecastPromise,
        fetch('/api/intelligence/unmet-needs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requests: requests.map((r) => ({
              district: r.district,
              category: r.category,
              urgency: r.urgency,
              status: r.status,
              householdSize: r.householdSize,
            })),
            resources: resources.map((r) => ({
              district: r.district,
              category: r.category,
              quantity: r.quantity,
            })),
          }),
        }),
        fetch('/api/intelligence/expiry-alerts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            resources: resources.map((r) => ({
              id: r.id,
              name: r.name,
              orgName: r.orgName.length >= 2 ? r.orgName : 'Partner Hub',
              category: r.category,
              district: r.district,
              quantity: r.quantity,
              unit: r.unit,
              lowStockThreshold: r.lowStockThreshold,
              expiresAt: r.expiresAt,
              batchCode: r.batchCode,
            })),
            expiryWarningDays: 30,
          }),
        }),
      ]);

      if (fRes) {
        if (!fRes.ok) throw new Error('Forecast endpoint returned an error.');
        const fData = (await fRes.json()) as ForecastResult;
        setForecast(fData);
      } else {
        setForecast(null);
      }

      if (uRes.ok) {
        const uData = (await uRes.json()) as { insights?: UnmetNeed[] };
        setUnmetNeeds(
          Array.isArray(uData.insights)
            ? uData.insights.filter((x) => x.deficitUnits > 0 || x.severity !== 'balanced')
            : [],
        );
      }
      if (eRes.ok) {
        const eData = (await eRes.json()) as { alerts?: ExpiryAlert[] };
        setExpiryAlerts(Array.isArray(eData.alerts) ? eData.alerts : []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to compute demand analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runAnalytics();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [district, category, requests.length, resources.length, showBaselinePreview]);

  const combinedChartData = useMemo(() => {
    if (!forecast) return [];
    const histLabels = hasSufficientLiveHistory
      ? liveWeeklyHistory.labels
      : ILLUSTRATIVE_BASELINE[category].map((_, i) => `Base W-${ILLUSTRATIVE_BASELINE[category].length - i}`);
    const histCounts = hasSufficientLiveHistory
      ? liveWeeklyHistory.counts
      : ILLUSTRATIVE_BASELINE[category];

    const points: {
      period: string;
      historical: number | null;
      predicted: number | null;
      confidence?: number;
    }[] = histLabels.map((lbl, idx) => ({
      period: lbl,
      historical: histCounts[idx],
      predicted: idx === histLabels.length - 1 ? histCounts[idx] : null,
    }));

    forecast.predictions.forEach((p) => {
      points.push({
        period: p.periodLabel,
        historical: null,
        predicted: p.predictedDemand,
        confidence: p.confidence,
      });
    });

    return points;
  }, [forecast, hasSufficientLiveHistory, liveWeeklyHistory, category]);

  const handleSeedDemo = async () => {
    setSeeding(true);
    setSeedMessage(null);
    setError(null);
    try {
      const res = await seedDemoEcosystemData(profile.uid);
      if (res.seeded) {
        setSeedMessage(
          `Seeded ${res.counts.alerts} demo alerts, ${res.counts.inventory} inventory lots, ${res.counts.requests} request, and ${res.counts.predictions} forecast record (all tagged isDemo: true).`,
        );
        onDataSeeded?.();
      } else {
        setSeedMessage(res.reason || 'Demo dataset already exists.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to seed demo data.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <Reveal>
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#42D9E8]">Predictive Crisis Radar</p>
            <h1 className="text-2xl font-bold text-[#F8FAFC] mt-0.5">
              Demand Forecasting & Shortage Intelligence
            </h1>
            <p className="text-sm text-[#94A3B8] mt-1">
              Forecast future welfare demand strictly from real Firestore history, spot underserved Karachi districts, and monitor expiring stock.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`text-xs font-medium px-3 py-1.5 rounded-full border ${
                mlConfigured
                  ? 'bg-emerald-500/12 text-emerald-300 border-emerald-400/30'
                  : 'bg-[#42D9E8]/10 text-[#42D9E8] border-[#42D9E8]/25'
              }`}
            >
              {mlConfigured
                ? 'Engine: Trained ML Service (ML_SERVICE_URL)'
                : 'Engine: Baseline Moving Average'}
            </span>
            <button
              type="button"
              disabled={loading}
              onClick={() => void runAnalytics()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#F8FAFC] bg-white/8 border border-white/12 rounded-xl hover:bg-white/14 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>
      </Reveal>

      <GlassCard className="p-5 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#12B8A6]/15 border border-[#12B8A6]/30 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4 text-[#42D9E8]" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#F8FAFC]">
                Historical vs Predicted 4-Week Demand
              </h2>
              <p className="text-xs text-[#94A3B8]">
                {hasSufficientLiveHistory
                  ? `Derived from ${sliceRequests.length} live Firestore record(s) across ${liveWeeklyHistory.counts.length} week(s).`
                  : usingBaselinePreview
                    ? 'Previewing illustrative seasonal baseline only (not live Firestore data).'
                    : `Insufficient live data: ${sliceRequests.length} record(s) found for ${district === 'All' ? 'All Karachi' : district} · ${CATEGORY_LABELS[category]}.`}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 w-full md:w-auto">
            <select
              aria-label="Forecast district filter"
              value={district}
              onChange={(e) => setDistrict(e.target.value as 'All' | KarachiDistrict)}
              className="px-3 py-2 text-xs font-medium bg-[#081426] border border-white/12 rounded-xl text-[#F8FAFC] focus:outline-none focus:border-[#12B8A6]"
            >
              <option value="All">All Karachi</option>
              {KARACHI_DISTRICTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select
              aria-label="Forecast category filter"
              value={category}
              onChange={(e) => setCategory(e.target.value as AssistanceCategory)}
              className="px-3 py-2 text-xs font-medium bg-[#081426] border border-white/12 rounded-xl text-[#F8FAFC] focus:outline-none focus:border-[#12B8A6]"
            >
              {ASSISTANCE_CATEGORY_LIST.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 text-xs text-rose-200 bg-rose-500/12 border border-rose-400/30 rounded-xl">
            {error}
          </div>
        )}

        {!hasSufficientLiveHistory && (
          <div className="mb-5 p-4 rounded-xl bg-amber-500/8 border border-amber-400/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-amber-200">
                Insufficient Live History for Statistical Forecasting
              </p>
              <p className="text-xs text-slate-300 mt-0.5">
                At least 2 real Firestore requests are required in this district/category slice before generating a live forecast. Found {sliceRequests.length}.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-200 shrink-0 cursor-pointer">
              <input
                type="checkbox"
                checked={showBaselinePreview}
                onChange={(e) => setShowBaselinePreview(e.target.checked)}
                className="accent-[#12B8A6]"
              />
              Preview illustrative baseline
            </label>
          </div>
        )}

        {loading && !forecast && (hasSufficientLiveHistory || usingBaselinePreview) ? (
          <div className="py-12 flex items-center justify-center text-[#94A3B8] text-sm gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#42D9E8]" />
            Computing forecast...
          </div>
        ) : forecast && combinedChartData.length > 0 ? (
          <div className="space-y-5">
            {usingBaselinePreview && (
              <p className="text-[11px] font-medium uppercase tracking-wide text-amber-300">
                Illustrative Baseline Preview — Not Actual Firestore Data
              </p>
            )}

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={combinedChartData}>
                  <defs>
                    <linearGradient id="histDemandGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#12B8A6" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#12B8A6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(255,255,255,0.06)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="period"
                    tick={{ fontSize: 11, fill: '#94A3B8' }}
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
                  <Area
                    type="monotone"
                    dataKey="historical"
                    name={hasSufficientLiveHistory ? 'Historical (Live)' : 'Illustrative History'}
                    stroke="#12B8A6"
                    fill="url(#histDemandGrad)"
                    strokeWidth={2}
                    connectNulls={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="predicted"
                    name="Predicted (4-Week)"
                    stroke="#42D9E8"
                    strokeWidth={2.5}
                    strokeDasharray="5 5"
                    dot={{ r: 4, fill: '#42D9E8' }}
                    connectNulls={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {forecast.predictions.map((pt) => (
                <div
                  key={pt.periodLabel}
                  className="p-3.5 rounded-xl bg-[#081426]/65 border border-white/10"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#94A3B8]">{pt.periodLabel}</span>
                    <span className="text-[11px] text-[#42D9E8]">{pt.confidence}% conf.</span>
                  </div>
                  <p className="text-2xl font-bold text-[#F8FAFC] mt-1.5">
                    {pt.predictedDemand}
                    <span className="text-xs font-normal text-[#94A3B8] ml-1">req.</span>
                  </p>
                </div>
              ))}
            </div>

            <p className="text-[11px] text-[#94A3B8]">
              Engine: <span className="text-[#CBD5E1]">{forecast.method}</span> · Version:{' '}
              <span className="text-[#CBD5E1]">{forecast.modelVersion}</span>
              {forecast.notice ? ` · ${forecast.notice}` : ''}
            </p>
          </div>
        ) : null}
      </GlassCard>

      <GlassCard className="p-5 sm:p-6">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-[#F8FAFC]">
            Underserved Karachi Districts Radar
          </h2>
          <p className="text-xs text-[#94A3B8]">
            Live ranking of all 8 districts by open assistance requests, high/critical urgency share, and reported stock
          </p>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-center">
          <div className="xl:col-span-6 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={districtRadar}>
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
                <Bar dataKey="openRequests" name="Open Requests" fill="#42D9E8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="urgentCount" name="High / Critical" fill="#F59E0B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="xl:col-span-6 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-slate-400">
                  <th className="py-2 pr-3">District</th>
                  <th className="py-2 px-2 text-right">Open</th>
                  <th className="py-2 px-2 text-right">Urgent</th>
                  <th className="py-2 px-2 text-right">Stock</th>
                  <th className="py-2 pl-2 text-right">Gap</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {districtRadar.map((row) => (
                  <tr key={row.district} className="hover:bg-white/[0.03]">
                    <td className="py-2 pr-3 font-medium text-[#F8FAFC]">{row.district}</td>
                    <td className="py-2 px-2 text-right font-mono text-slate-200">
                      {row.openRequests}
                    </td>
                    <td className="py-2 px-2 text-right font-mono text-amber-300">
                      {row.urgentCount}
                    </td>
                    <td className="py-2 px-2 text-right font-mono text-[#42D9E8]">{row.stock}</td>
                    <td
                      className={`py-2 pl-2 text-right font-mono font-semibold ${
                        row.deficit > 0 ? 'text-rose-300' : 'text-emerald-300'
                      }`}
                    >
                      {row.deficit > 0 ? row.deficit : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </GlassCard>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <GlassCard className="p-5 sm:p-6">
          <div className="flex items-center gap-2.5 mb-4">
            <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-400/30 flex items-center justify-center">
              <PackageX className="w-4 h-4 text-rose-300" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#F8FAFC]">Unmet Needs & Supply Gaps</h2>
              <p className="text-xs text-[#94A3B8]">Live comparison of open requests vs stock units</p>
            </div>
          </div>

          {unmetNeeds.length === 0 ? (
            <div className="p-5 text-center text-sm text-[#94A3B8] border border-dashed border-white/10 rounded-xl">
              No supply deficits detected across live requests and inventory.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[320px] overflow-y-auto pr-1">
              {unmetNeeds.map((item, idx) => (
                <div
                  key={`${item.district}-${item.category}-${idx}`}
                  className="p-3.5 rounded-xl bg-[#081426]/60 border border-white/10"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[#F8FAFC]">
                      {item.district} · {CATEGORY_LABELS[item.category]}
                    </p>
                    <span className="text-xs font-semibold text-rose-300 bg-rose-500/15 border border-rose-400/30 px-2 py-0.5 rounded-full">
                      Deficit: {item.deficitUnits}
                    </span>
                  </div>
                  <p className="text-xs text-[#94A3B8] mt-1">
                    {item.openRequests} open request(s) · {item.availableStock} stock unit(s) · Severity: {item.severity}
                  </p>
                </div>
              ))}
            </div>
          )}
        </GlassCard>

        <GlassCard className="p-5 sm:p-6">
          <div className="flex items-center gap-2.5 mb-4">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-400/30 flex items-center justify-center">
              <AlertTriangle className="w-4 h-4 text-amber-300" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#F8FAFC]">Low-Stock & Expiry Alerts</h2>
              <p className="text-xs text-[#94A3B8]">Items expiring within 30 days or below threshold</p>
            </div>
          </div>

          {expiryAlerts.length === 0 ? (
            <div className="p-5 text-center text-sm text-[#94A3B8] border border-dashed border-white/10 rounded-xl">
              No low-stock or near-expiry items flagged in current inventory.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[320px] overflow-y-auto pr-1">
              {expiryAlerts.map((item, idx) => (
                <div
                  key={`${item.resourceId}-${item.alertType}-${idx}`}
                  className="p-3.5 rounded-xl bg-[#081426]/60 border border-amber-400/20"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[#F8FAFC] break-words">{item.name}</p>
                    <span className="text-xs font-medium text-amber-300 shrink-0">
                      {item.quantity} {item.unit}
                    </span>
                  </div>
                  <p className="text-xs text-[#94A3B8] mt-1">
                    {item.district} · {item.alertType.replace(/_/g, ' ')}
                    {item.daysToExpiry !== null ? ` (${item.daysToExpiry}d)` : ''}
                  </p>
                  <p className="text-xs text-[#CBD5E1] mt-1.5">{item.summary}</p>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      </div>

      {profile.role === 'admin' && (
        <GlassCard className="p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#42D9E8]/12 border border-[#42D9E8]/25 flex items-center justify-center shrink-0">
                <Database className="w-4 h-4 text-[#42D9E8]" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#F8FAFC]">
                  Optional Fictional Demo Records (isDemo: true)
                </h2>
                <p className="text-xs text-[#94A3B8] mt-0.5">
                  Admin-only manual button to seed explicitly labeled demo records. Never triggered automatically.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={seeding}
              onClick={() => void handleSeedDemo()}
              className="shrink-0 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-xl hover:brightness-110 cursor-pointer disabled:opacity-60"
            >
              <Activity className="w-3.5 h-3.5" />
              {seeding ? 'Seeding...' : 'Seed Demo Records'}
            </button>
          </div>
          {seedMessage && (
            <p className="text-xs text-emerald-300 mt-3 p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-400/25">
              {seedMessage}
            </p>
          )}
        </GlassCard>
      )}
    </div>
  );
}
