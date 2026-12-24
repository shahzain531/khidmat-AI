import type { z } from 'zod';
import type {
  AssistanceCategory,
  DispatchRequestSchema,
  DuplicateScreenSchema,
  ExpiryAlertsSchema,
  KarachiDistrict,
  MatchRequestSchema,
  UnmetNeedsSchema,
  UrgencyLevel,
} from '../schemas.js';

// Approximate inter-district adjacency map for Karachi routing (0 = same, 1 = adjacent, 2 = cross-city)
const DISTRICT_NEIGHBORS: Record<KarachiDistrict, KarachiDistrict[]> = {
  Korangi: ['Malir', 'Saddar', 'Gulshan'],
  Lyari: ['Saddar', 'Keamari', 'Central'],
  Orangi: ['Central', 'Keamari'],
  Malir: ['Korangi', 'Gulshan'],
  Gulshan: ['Central', 'Saddar', 'Korangi', 'Malir'],
  Saddar: ['Lyari', 'Keamari', 'Central', 'Gulshan', 'Korangi'],
  Central: ['Orangi', 'Gulshan', 'Saddar', 'Lyari'],
  Keamari: ['Lyari', 'Saddar', 'Orangi'],
};

const CATEGORY_SKILLS: Record<AssistanceCategory, string[]> = {
  food: ['food', 'ration', 'logistics', 'distribution', 'delivery'],
  medicine: ['medical', 'medicine', 'pharmacy', 'first aid', 'health', 'triage'],
  education: ['education', 'tutoring', 'books', 'youth', 'school'],
  shelter: ['shelter', 'housing', 'construction', 'logistics', 'relief'],
  financial: ['caseworker', 'finance', 'assessment', 'welfare', 'outreach'],
  emergency: ['emergency', 'rescue', 'first aid', 'driver', 'logistics', 'medical'],
};

const URGENCY_WEIGHT: Record<UrgencyLevel, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

function districtDistanceTier(a: KarachiDistrict, b: KarachiDistrict): 0 | 1 | 2 {
  if (a === b) return 0;
  if (DISTRICT_NEIGHBORS[a].includes(b)) return 1;
  return 2;
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function daysUntil(isoDate: string | undefined, nowMs: number): number | null {
  if (!isoDate) return null;
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return null;
  return Math.ceil((parsed - nowMs) / (1000 * 60 * 60 * 24));
}

export interface RankedResourceMatch {
  resourceId: string;
  orgId: string;
  orgName: string;
  resourceName: string;
  district: KarachiDistrict;
  availableQuantity: number;
  unit: string;
  matchScore: number;
  daysToExpiry: number | null;
  rationale: string;
  requiresHumanApproval: true;
}

export function rankResourceMatches(
  input: z.infer<typeof MatchRequestSchema>,
): RankedResourceMatch[] {
  const { request, resources, maxResults } = input;
  const nowMs = Date.now();
  const minUnitsNeeded = Math.max(1, Math.ceil(request.householdSize / 4));

  return resources
    .filter((item) => item.quantity > 0)
    .filter((item) => {
      const days = daysUntil(item.expiresAt, nowMs);
      return days === null || days >= 0; // Never match already-expired supplies
    })
    .map((item) => {
      const reasons: string[] = [];
      let score = 0;

      if (item.category === request.category) {
        score += 45;
        reasons.push('exact category match');
      } else if (
        request.category === 'emergency' &&
        (item.category === 'food' || item.category === 'medicine' || item.category === 'shelter')
      ) {
        score += 22;
        reasons.push('emergency-compatible supply');
      } else {
        score += 5;
        reasons.push('cross-category backup');
      }

      const distTier = districtDistanceTier(request.district, item.district);
      if (distTier === 0) {
        score += 25;
        reasons.push(`same district (${item.district})`);
      } else if (distTier === 1) {
        score += 15;
        reasons.push(`adjacent district (${item.district})`);
      } else {
        score += 6;
        reasons.push(`cross-city transfer (${item.district})`);
      }

      if (item.quantity >= minUnitsNeeded && item.quantity > item.lowStockThreshold) {
        score += 20;
        reasons.push('healthy stock level');
      } else if (item.quantity >= minUnitsNeeded) {
        score += 12;
        reasons.push('stock covers need (near threshold)');
      } else {
        score += 4;
        reasons.push('partial quantity available');
      }

      const days = daysUntil(item.expiresAt, nowMs);
      if (days !== null && days <= 30) {
        score += 10;
        reasons.push(`prioritized FEFO (expires in ${days}d)`);
      } else if (days !== null && days <= 60) {
        score += 4;
        reasons.push(`expires in ${days}d`);
      }

      return {
        resourceId: item.id,
        orgId: item.ownerId,
        orgName: item.orgName,
        resourceName: item.name,
        district: item.district,
        availableQuantity: item.quantity,
        unit: item.unit,
        matchScore: clampScore(score),
        daysToExpiry: days,
        rationale: reasons.join(', ').slice(0, 400),
        requiresHumanApproval: true as const,
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore || b.availableQuantity - a.availableQuantity)
    .slice(0, maxResults);
}

export interface RankedVolunteerDispatch {
  volunteerId: string;
  displayName: string;
  district: KarachiDistrict;
  availability: 'available' | 'busy' | 'offline';
  hasVehicle: boolean;
  dispatchScore: number;
  rationale: string;
}

export function rankVolunteerDispatch(
  input: z.infer<typeof DispatchRequestSchema>,
): RankedVolunteerDispatch[] {
  const { task, volunteers, maxResults } = input;
  const targetKeywords = CATEGORY_SKILLS[task.category];
  const benefitsFromVehicle =
    task.urgency === 'critical' ||
    task.category === 'food' ||
    task.category === 'emergency' ||
    task.householdSize >= 5;

  return volunteers
    .filter((vol) => vol.availability !== 'offline')
    .map((vol) => {
      const reasons: string[] = [];
      let score = 0;

      if (vol.availability === 'available') {
        score += 30;
        reasons.push('available now');
      } else {
        score += 8;
        reasons.push('currently busy');
      }

      const distTier = districtDistanceTier(task.district, vol.district);
      if (distTier === 0) {
        score += 30;
        reasons.push(`stationed in ${vol.district}`);
      } else if (distTier === 1) {
        score += 18;
        reasons.push(`adjacent district (${vol.district})`);
      } else {
        score += 6;
        reasons.push(`remote district (${vol.district})`);
      }

      const lowerSkills = vol.skills.map((s) => s.toLowerCase());
      const skillHits = lowerSkills.filter((skill) =>
        targetKeywords.some((kw) => skill.includes(kw)),
      );
      if (skillHits.length > 0) {
        score += Math.min(20, 12 + skillHits.length * 4);
        reasons.push(`skill match (${skillHits.slice(0, 2).join(', ')})`);
      }

      if (vol.hasVehicle && benefitsFromVehicle) {
        score += 12;
        reasons.push('has vehicle for urgent/bulk delivery');
      } else if (vol.hasVehicle) {
        score += 6;
        reasons.push('vehicle available');
      }

      // Mild fairness adjustment for active workload
      const loadPenalty = Math.min(18, vol.activeAssignmentsCount * 6);
      if (loadPenalty > 0) {
        score -= loadPenalty;
        reasons.push(`${vol.activeAssignmentsCount} active task(s)`);
      }

      // Small experience bonus
      score += Math.min(8, Math.floor(vol.completedTasksCount / 5));

      return {
        volunteerId: vol.uid,
        displayName: vol.displayName,
        district: vol.district,
        availability: vol.availability,
        hasVehicle: vol.hasVehicle,
        dispatchScore: clampScore(score),
        rationale: reasons.join(', ').slice(0, 400),
      };
    })
    .sort((a, b) => b.dispatchScore - a.dispatchScore)
    .slice(0, maxResults);
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'this',
  'that',
  'from',
  'need',
  'help',
  'please',
  'very',
  'have',
  'our',
  'family',
  'urgent',
  'karachi',
  'bhai',
  'aur',
  'hai',
  'hain',
  'liye',
]);

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !STOP_WORDS.has(t)),
  );
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export interface DuplicateScreeningResult {
  riskScore: number;
  flagged: boolean;
  recommendedAction: 'proceed_standard_review' | 'needs_human_review';
  requiresHumanReview: true;
  autoRejected: false;
  matchedRequestIds: string[];
  signals: string[];
}

export function screenDuplicateRequest(
  input: z.infer<typeof DuplicateScreenSchema>,
): DuplicateScreeningResult {
  const { candidate, existingRequests } = input;
  const candidateTokens = tokenize(`${candidate.title} ${candidate.description}`);
  const activeStatuses = new Set([
    'pending',
    'under_review',
    'matched',
    'in_progress',
    'needs_human_review',
    'waitlisted',
  ]);

  let highestScore = 0;
  const matchedRequestIds: string[] = [];
  const signals = new Set<string>();

  for (const prev of existingRequests) {
    if (!activeStatuses.has(prev.status)) continue;

    let pairScore = 0;
    const prevReasons: string[] = [];

    if (
      candidate.duplicateFingerprint &&
      prev.duplicateFingerprint &&
      candidate.duplicateFingerprint === prev.duplicateFingerprint
    ) {
      pairScore += 55;
      prevReasons.push('matching duplicate fingerprint');
    }

    if (prev.beneficiaryId === candidate.beneficiaryId && prev.category === candidate.category) {
      pairScore += 35;
      prevReasons.push('same beneficiary with open request in same category');
    } else if (
      prev.beneficiaryId === candidate.beneficiaryId &&
      prev.district === candidate.district
    ) {
      pairScore += 18;
      prevReasons.push('same beneficiary with another active request in district');
    }

    const similarity = jaccardSimilarity(candidateTokens, tokenize(`${prev.title} ${prev.description}`));
    if (similarity >= 0.55) {
      pairScore += 35;
      prevReasons.push(`high text similarity (${Math.round(similarity * 100)}%)`);
    } else if (similarity >= 0.35) {
      pairScore += 18;
      prevReasons.push(`moderate text similarity (${Math.round(similarity * 100)}%)`);
    }

    if (
      pairScore > 0 &&
      prev.district === candidate.district &&
      prev.category === candidate.category &&
      prev.householdSize === candidate.householdSize
    ) {
      pairScore += 10;
      prevReasons.push('identical district, category, and household size');
    }

    if (pairScore >= 40) {
      matchedRequestIds.push(prev.id);
      prevReasons.forEach((r) => signals.add(r));
    }

    if (pairScore > highestScore) {
      highestScore = pairScore;
    }
  }

  const riskScore = clampScore(highestScore);
  const flagged = riskScore >= 50;

  return {
    riskScore,
    flagged,
    // Strict policy: AI never auto-rejects; flagged cases always go to human caseworkers.
    recommendedAction: flagged ? 'needs_human_review' : 'proceed_standard_review',
    requiresHumanReview: true,
    autoRejected: false,
    matchedRequestIds: matchedRequestIds.slice(0, 10),
    signals: Array.from(signals).slice(0, 6),
  };
}

export interface UnmetNeedSummary {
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

export function detectUnmetNeeds(
  input: z.infer<typeof UnmetNeedsSchema>,
): UnmetNeedSummary[] {
  const buckets = new Map<
    string,
    {
      district: KarachiDistrict;
      category: AssistanceCategory;
      openRequests: number;
      waitlistedRequests: number;
      totalUnitsNeeded: number;
      availableStock: number;
      weightedUrgency: number;
    }
  >();

  const ensureBucket = (district: KarachiDistrict, category: AssistanceCategory) => {
    const key = `${district}::${category}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        district,
        category,
        openRequests: 0,
        waitlistedRequests: 0,
        totalUnitsNeeded: 0,
        availableStock: 0,
        weightedUrgency: 0,
      };
      buckets.set(key, bucket);
    }
    return bucket;
  };

  for (const req of input.requests) {
    if (req.status === 'completed') continue;
    const bucket = ensureBucket(req.district, req.category);
    bucket.openRequests += 1;
    if (req.status === 'waitlisted') bucket.waitlistedRequests += 1;
    bucket.totalUnitsNeeded += Math.max(1, Math.ceil(req.householdSize / 4));
    bucket.weightedUrgency += URGENCY_WEIGHT[req.urgency];
  }

  for (const item of input.resources) {
    const bucket = ensureBucket(item.district, item.category);
    bucket.availableStock += item.quantity;
  }

  return Array.from(buckets.values())
    .map((b) => {
      const deficitUnits = Math.max(0, b.totalUnitsNeeded - b.availableStock);
      const urgencyIndex =
        b.openRequests > 0 ? Math.min(100, Math.round((b.weightedUrgency / (b.openRequests * 4)) * 100)) : 0;

      let severity: UnmetNeedSummary['severity'] = 'balanced';
      if (deficitUnits > 0 && (urgencyIndex >= 70 || b.waitlistedRequests >= 2)) {
        severity = 'critical';
      } else if (deficitUnits > 0) {
        severity = 'shortage';
      } else if (b.openRequests > 0 && b.availableStock <= b.totalUnitsNeeded * 1.25) {
        severity = 'watch';
      }

      return {
        district: b.district,
        category: b.category,
        openRequests: b.openRequests,
        waitlistedRequests: b.waitlistedRequests,
        totalHouseholdsUnits: b.totalUnitsNeeded,
        availableStock: b.availableStock,
        deficitUnits,
        urgencyIndex,
        severity,
      };
    })
    .filter((entry) => entry.openRequests > 0 || entry.availableStock > 0)
    .sort((a, b) => b.deficitUnits - a.deficitUnits || b.urgencyIndex - a.urgencyIndex);
}

export interface InventoryAlertItem {
  resourceId: string;
  name: string;
  orgName: string;
  category: AssistanceCategory;
  district: KarachiDistrict;
  alertType: 'expired' | 'expiring_soon' | 'low_stock';
  severity: 'info' | 'warning' | 'urgent';
  quantity: number;
  unit: string;
  daysToExpiry: number | null;
  batchCode?: string;
  recommendedWaitingListIds: string[];
  summary: string;
}

export function evaluateInventoryAlerts(
  input: z.infer<typeof ExpiryAlertsSchema>,
): { alerts: InventoryAlertItem[]; summary: { expired: number; expiringSoon: number; lowStock: number } } {
  const nowMs = Date.now();
  const alerts: InventoryAlertItem[] = [];
  const activeWaiting = input.waitingList.filter((w) => w.status === 'waiting');

  let expired = 0;
  let expiringSoon = 0;
  let lowStock = 0;

  for (const item of input.resources) {
    const days = daysUntil(item.expiresAt, nowMs);
    const matchingWaitIds = activeWaiting
      .filter((w) => w.category === item.category && districtDistanceTier(w.district, item.district) <= 1)
      .sort((a, b) => b.priorityScore - a.priorityScore)
      .slice(0, 5)
      .map((w) => w.id);

    if (days !== null && days < 0) {
      expired += 1;
      alerts.push({
        resourceId: item.id,
        name: item.name,
        orgName: item.orgName,
        category: item.category,
        district: item.district,
        alertType: 'expired',
        severity: 'urgent',
        quantity: item.quantity,
        unit: item.unit,
        daysToExpiry: days,
        batchCode: item.batchCode,
        recommendedWaitingListIds: [],
        summary: `Batch expired ${Math.abs(days)} day(s) ago. Quarantine immediately and do not distribute.`,
      });
    } else if (days !== null && days <= input.expiryWarningDays && item.quantity > 0) {
      expiringSoon += 1;
      alerts.push({
        resourceId: item.id,
        name: item.name,
        orgName: item.orgName,
        category: item.category,
        district: item.district,
        alertType: 'expiring_soon',
        severity: days <= 7 ? 'urgent' : 'warning',
        quantity: item.quantity,
        unit: item.unit,
        daysToExpiry: days,
        batchCode: item.batchCode,
        recommendedWaitingListIds: matchingWaitIds,
        summary:
          matchingWaitIds.length > 0
            ? `Expires in ${days} day(s). Route first to ${matchingWaitIds.length} prioritized waiting-list household(s).`
            : `Expires in ${days} day(s). Coordinate redistribution with nearby Karachi hubs.`,
      });
    }

    if (item.quantity <= item.lowStockThreshold) {
      lowStock += 1;
      alerts.push({
        resourceId: item.id,
        name: item.name,
        orgName: item.orgName,
        category: item.category,
        district: item.district,
        alertType: 'low_stock',
        severity: item.quantity === 0 ? 'urgent' : 'warning',
        quantity: item.quantity,
        unit: item.unit,
        daysToExpiry: days,
        batchCode: item.batchCode,
        recommendedWaitingListIds: item.quantity === 0 ? [] : matchingWaitIds,
        summary:
          item.quantity === 0
            ? `Out of stock in ${item.district}. Trigger donor replenishment alert.`
            : `Below threshold (${item.quantity}/${item.lowStockThreshold} ${item.unit}). Plan restocking.`,
      });
    }
  }

  const severityRank = { urgent: 0, warning: 1, info: 2 };
  alerts.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

  return {
    alerts,
    summary: { expired, expiringSoon, lowStock },
  };
}
