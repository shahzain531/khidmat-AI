import { useMemo, useState } from 'react';
import { MapPin, Package } from 'lucide-react';
import { KARACHI_DISTRICT_STATS } from '../data/demoData';
import {
  ASSISTANCE_CATEGORY_LIST,
  CATEGORY_LABELS,
  KARACHI_DISTRICTS,
  URGENCY_LABELS,
  type AssistanceCategory,
  type AssistanceRequest,
  type DistrictNeedStat,
  type KarachiDistrict,
  type ResourceItem,
  type UrgencyLevel,
} from '../types/khidmat';

interface KarachiNeedsMapProps {
  requests?: AssistanceRequest[];
  resources?: ResourceItem[];
  onSelectDistrict?: (stat: DistrictNeedStat) => void;
}

function fillForIntensity(intensity: number): string {
  if (intensity >= 85) return '#42D9E8';
  if (intensity >= 70) return '#12B8A6';
  if (intensity >= 55) return '#0E9486';
  if (intensity > 0) return '#1B5E73';
  return '#17304D';
}

export function KarachiNeedsMap({
  requests = [],
  resources = [],
  onSelectDistrict,
}: KarachiNeedsMapProps) {
  const [dataMode, setDataMode] = useState<'live' | 'baseline'>(
    requests.length > 0 ? 'live' : 'baseline',
  );
  const [categoryFilter, setCategoryFilter] = useState<'all' | AssistanceCategory>('all');
  const [urgencyFilter, setUrgencyFilter] = useState<'all' | UrgencyLevel>('all');
  const [districtFilter, setDistrictFilter] = useState<'all' | KarachiDistrict>('all');
  const [selectedDistrictName, setSelectedDistrictName] = useState<string>(
    KARACHI_DISTRICT_STATS[6].district,
  );

  const computedStats = useMemo(() => {
    if (dataMode === 'baseline') {
      return KARACHI_DISTRICT_STATS.map((base) => {
        const hubStock = resources
          .filter(
            (r) =>
              r.district === base.district &&
              (categoryFilter === 'all' || r.category === categoryFilter),
          )
          .reduce((sum, r) => sum + r.quantity, 0);
        return {
          ...base,
          urgentCount: 0,
          categoryBreakdown: [] as { category: AssistanceCategory; count: number }[],
          hubStock,
          matchesCategory:
            (categoryFilter === 'all' || base.primaryNeed === categoryFilter) &&
            (districtFilter === 'all' || base.district === districtFilter),
        };
      });
    }

    const filteredReqs = requests.filter((r) => {
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (urgencyFilter !== 'all' && r.urgency !== urgencyFilter) return false;
      return true;
    });

    const maxActive = Math.max(
      1,
      ...KARACHI_DISTRICT_STATS.map((base) =>
        filteredReqs.filter(
          (r) =>
            r.district === base.district &&
            r.status !== 'completed' &&
            r.status !== 'cancelled' &&
            r.status !== 'rejected',
        ).length,
      ),
    );

    return KARACHI_DISTRICT_STATS.map((base) => {
      const districtReqs = filteredReqs.filter((r) => r.district === base.district);
      const activeReqs = districtReqs.filter(
        (r) => r.status !== 'completed' && r.status !== 'cancelled' && r.status !== 'rejected',
      );
      const fulfilled = districtReqs.filter((r) => r.status === 'completed').length;

      const catCounts = new Map<AssistanceCategory, number>();
      activeReqs.forEach((r) => {
        catCounts.set(r.category, (catCounts.get(r.category) || 0) + 1);
      });
      let primaryNeed: AssistanceCategory = base.primaryNeed;
      let maxCat = -1;
      catCounts.forEach((count, cat) => {
        if (count > maxCat) {
          maxCat = count;
          primaryNeed = cat;
        }
      });

      const intensity =
        activeReqs.length === 0 ? 0 : Math.min(100, Math.round((activeReqs.length / maxActive) * 100));

      const hubStock = resources
        .filter(
          (r) =>
            r.district === base.district &&
            (categoryFilter === 'all' || r.category === categoryFilter),
        )
        .reduce((sum, r) => sum + r.quantity, 0);

      return {
        ...base,
        activeRequests: activeReqs.length,
        fulfilledThisMonth: fulfilled,
        urgentCount: activeReqs.filter((r) => r.urgency === 'critical' || r.urgency === 'high').length,
        categoryBreakdown: ASSISTANCE_CATEGORY_LIST.map((c) => ({
          category: c,
          count: activeReqs.filter((r) => r.category === c).length,
        })).filter((entry) => entry.count > 0),
        primaryNeed,
        intensity,
        hubStock,
        matchesCategory: districtFilter === 'all' || base.district === districtFilter,
      };
    });
  }, [dataMode, requests, resources, categoryFilter, urgencyFilter, districtFilter]);

  const selected =
    computedStats.find((s) => s.district === selectedDistrictName) || computedStats[0];

  const handleSelect = (stat: DistrictNeedStat) => {
    setSelectedDistrictName(stat.district);
    onSelectDistrict?.(stat);
  };

  return (
    <div className="space-y-4">
      <div className="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-[#081426] border border-white/10 rounded-xl">
          <button
            type="button"
            onClick={() => setDataMode('live')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer transition-colors ${
              dataMode === 'live'
                ? 'bg-[#12B8A6]/20 text-[#42D9E8] border border-[#42D9E8]/30'
                : 'text-slate-400 hover:text-white border border-transparent'
            }`}
          >
            Live Firestore ({requests.length})
          </button>
          <button
            type="button"
            onClick={() => setDataMode('baseline')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer transition-colors ${
              dataMode === 'baseline'
                ? 'bg-[#12B8A6]/20 text-[#42D9E8] border border-[#42D9E8]/30'
                : 'text-slate-400 hover:text-white border border-transparent'
            }`}
          >
            Illustrative Baseline
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter map by district"
            value={districtFilter}
            onChange={(e) => {
              const next = e.target.value as 'all' | KarachiDistrict;
              setDistrictFilter(next);
              if (next !== 'all') setSelectedDistrictName(next);
            }}
            className="px-3 py-1.5 text-xs bg-[#081426] border border-white/12 rounded-xl text-[#F8FAFC] focus:outline-none focus:border-[#12B8A6]"
          >
            <option value="all">All Districts</option>
            {KARACHI_DISTRICTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter map by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | AssistanceCategory)}
            className="px-3 py-1.5 text-xs bg-[#081426] border border-white/12 rounded-xl text-[#F8FAFC] focus:outline-none focus:border-[#12B8A6]"
          >
            <option value="all">All Categories</option>
            {ASSISTANCE_CATEGORY_LIST.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>

          {dataMode === 'live' && (
            <select
              aria-label="Filter map by urgency"
              value={urgencyFilter}
              onChange={(e) => setUrgencyFilter(e.target.value as 'all' | UrgencyLevel)}
              className="px-3 py-1.5 text-xs bg-[#081426] border border-white/12 rounded-xl text-[#F8FAFC] focus:outline-none focus:border-[#12B8A6]"
            >
              <option value="all">All Urgencies</option>
              {(['critical', 'high', 'medium', 'low'] as UrgencyLevel[]).map((u) => (
                <option key={u} value={u}>
                  {URGENCY_LABELS[u]}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 glass-card rounded-2xl p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-[#F8FAFC]">
                Karachi District Needs Heatmap
              </h3>
              <p className="text-xs text-slate-400">
                {dataMode === 'live'
                  ? 'Aggregated district counts only — beneficiary home locations are never exposed.'
                  : 'Illustrative baseline demand view for Karachi planning.'}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#1B5E73]" /> Moderate
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#12B8A6]" /> High
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#42D9E8]" /> Critical
              </span>
            </div>
          </div>

          <div className="rounded-xl overflow-hidden bg-[#06101E] border border-white/[0.07]">
            <svg
              viewBox="0 0 660 360"
              className="w-full h-auto block"
              role="img"
              aria-label="Interactive Karachi district welfare demand map"
            >
              {[80, 160, 240, 320, 400, 480, 560].map((x) => (
                <line
                  key={`vx-${x}`}
                  x1={x}
                  y1={0}
                  x2={x}
                  y2={360}
                  stroke="rgba(255,255,255,0.04)"
                  strokeWidth="1"
                />
              ))}
              {[60, 120, 180, 240, 300].map((y) => (
                <line
                  key={`hy-${y}`}
                  x1={0}
                  y1={y}
                  x2={660}
                  y2={y}
                  stroke="rgba(255,255,255,0.04)"
                  strokeWidth="1"
                />
              ))}

              <path
                d="M 40,300 L 110,275 L 185,295 L 250,310 L 315,320 L 390,305 L 470,320 L 580,295 L 660,310 L 660,360 L 0,360 L 0,295 Z"
                fill="#0A2540"
                opacity="0.85"
              />
              <path
                d="M 75,180 Q 130,85 260,72 Q 405,65 540,120 Q 615,155 625,245 Q 520,298 400,296 Q 280,312 165,278 Q 95,255 75,180 Z"
                fill="#10243D"
                stroke="rgba(66,217,232,0.22)"
                strokeWidth="1.5"
              />

              <path
                d="M 150,230 L 262,245 L 335,260 L 448,266 L 545,198"
                fill="none"
                stroke="rgba(66,217,232,0.2)"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />
              <path
                d="M 205,120 L 320,128 L 430,162 L 545,198"
                fill="none"
                stroke="rgba(66,217,232,0.2)"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />
              <path
                d="M 262,245 L 320,128"
                fill="none"
                stroke="rgba(66,217,232,0.2)"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />

              <text x="295" y="343" fill="#42D9E8" fontSize="11" fontWeight="500" opacity="0.55">
                Arabian Sea Coastline
              </text>

              {computedStats.map((stat) => {
                const isSelected = selected.district === stat.district;
                const fill = fillForIntensity(stat.intensity);
                const darkLabel = stat.intensity >= 85;
                return (
                  <g
                    key={stat.district}
                    onClick={() => handleSelect(stat)}
                    className="cursor-pointer transition-opacity"
                    style={{ opacity: stat.matchesCategory ? 1 : 0.35 }}
                    role="button"
                    tabIndex={0}
                    aria-label={`${stat.district}: ${stat.activeRequests} active requests`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelect(stat);
                      }
                    }}
                  >
                    {isSelected && (
                      <circle
                        cx={stat.x}
                        cy={stat.y}
                        r={stat.r + 8}
                        fill="none"
                        stroke="#42D9E8"
                        strokeWidth="2"
                        opacity="0.9"
                      />
                    )}
                    <circle
                      cx={stat.x}
                      cy={stat.y}
                      r={stat.r}
                      fill={fill}
                      opacity={isSelected ? 0.96 : 0.8}
                    />
                    <text
                      x={stat.x}
                      y={stat.y - 3}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="600"
                      fill={darkLabel ? '#081426' : '#F8FAFC'}
                    >
                      {stat.district}
                    </text>
                    <text
                      x={stat.x}
                      y={stat.y + 12}
                      textAnchor="middle"
                      fontSize="10"
                      fontFamily="IBM Plex Mono, monospace"
                      fill={darkLabel ? '#081426' : '#CCFBF1'}
                    >
                      {stat.activeRequests}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        <div className="lg:col-span-4 glass-card rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#42D9E8]">
              <MapPin className="w-3.5 h-3.5" />
              <span>Selected District Hub</span>
            </div>
            <h4 className="mt-2 text-2xl font-bold text-[#F8FAFC]">{selected.district}</h4>
            <p className="mt-1 text-xs text-slate-400">
              Primary need · {CATEGORY_LABELS[selected.primaryNeed]}
            </p>

            <dl className="mt-6 space-y-4">
              <div className="flex items-baseline justify-between pb-3 border-b border-white/[0.08]">
                <dt className="text-sm text-slate-400">
                  {dataMode === 'live' ? 'Open Live Requests' : 'Baseline Active'}
                </dt>
                <dd className="font-mono text-lg font-semibold text-[#F8FAFC] tabular-nums">
                  {selected.activeRequests}
                </dd>
              </div>
              <div className="flex items-baseline justify-between pb-3 border-b border-white/[0.08]">
                <dt className="text-sm text-slate-400">
                  {dataMode === 'live' ? 'Completed Requests' : 'Fulfilled (Baseline)'}
                </dt>
                <dd className="font-mono text-lg font-semibold text-[#2DD4BF] tabular-nums">
                  {selected.fulfilledThisMonth}
                </dd>
              </div>
              <div className="flex items-baseline justify-between pb-3 border-b border-white/[0.08]">
                <dt className="text-sm text-slate-400 flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-[#42D9E8]" />
                  Hub Stock Units
                </dt>
                <dd className="font-mono text-lg font-semibold text-[#F8FAFC] tabular-nums">
                  {selected.hubStock}
                </dd>
              </div>
              {dataMode === 'live' && (
                <div className="flex items-baseline justify-between pb-3 border-b border-white/[0.08]">
                  <dt className="text-sm text-slate-400">Unmet Need Gap</dt>
                  <dd
                    className={`font-mono text-sm font-semibold tabular-nums ${
                      selected.activeRequests > selected.hubStock
                        ? 'text-rose-300'
                        : 'text-emerald-300'
                    }`}
                  >
                    {selected.activeRequests > selected.hubStock
                      ? `${selected.activeRequests - selected.hubStock} unit(s) short`
                      : selected.activeRequests === 0
                        ? 'No open demand'
                        : 'Covered'}
                  </dd>
                </div>
              )}
              {dataMode === 'live' && selected.urgentCount > 0 && (
                <div className="flex items-baseline justify-between pb-3 border-b border-white/[0.08]">
                  <dt className="text-sm text-slate-400">High / Critical Priority</dt>
                  <dd className="font-mono text-sm font-semibold text-amber-300 tabular-nums">
                    {selected.urgentCount}
                  </dd>
                </div>
              )}
              <div>
                <div className="flex items-baseline justify-between text-xs text-slate-400 mb-2">
                  <span>Demand Intensity</span>
                  <span className="font-mono font-semibold text-[#42D9E8] tabular-nums">
                    {selected.intensity}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300 bg-gradient-to-r from-[#12B8A6] to-[#42D9E8]"
                    style={{ width: `${selected.intensity}%` }}
                  />
                </div>
              </div>
            </dl>

            {dataMode === 'live' && selected.categoryBreakdown.length > 0 && (
              <div className="mt-5 pt-4 border-t border-white/[0.08]">
                <p className="text-[11px] font-medium text-slate-400 mb-2">
                  Active Requests by Category
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {selected.categoryBreakdown.map((entry) => (
                    <span
                      key={entry.category}
                      className="text-[11px] px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-slate-200"
                    >
                      {CATEGORY_LABELS[entry.category]}: <strong className="text-[#42D9E8]">{entry.count}</strong>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <p className="mt-6 text-[11px] text-slate-500 leading-relaxed">
            {dataMode === 'live'
              ? 'Privacy-safe district aggregation from Cloud Firestore. No exact household coordinates are stored or displayed.'
              : 'Illustrative baseline demand view. Switch to Live Firestore to inspect active records.'}
          </p>
        </div>
      </div>
    </div>
  );
}
