// server.ts
import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import { z as z3 } from "zod";

// server/routes/intelligence.ts
import { Router } from "express";

// server/schemas.ts
import { z } from "zod";
var KARACHI_DISTRICTS = [
  "Korangi",
  "Lyari",
  "Orangi",
  "Malir",
  "Gulshan",
  "Saddar",
  "Central",
  "Keamari"
];
var ASSISTANCE_CATEGORIES = [
  "food",
  "medicine",
  "education",
  "shelter",
  "emergency"
];
var URGENCY_LEVELS = ["low", "medium", "high", "critical"];
var REQUEST_STATUSES = [
  "pending",
  "under_review",
  "matched",
  "in_progress",
  "completed",
  "needs_human_review",
  "waitlisted"
];
var SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
var DistrictSchema = z.enum(KARACHI_DISTRICTS);
var CategorySchema = z.enum(ASSISTANCE_CATEGORIES);
var UrgencySchema = z.enum(URGENCY_LEVELS);
var RequestStatusSchema = z.enum(REQUEST_STATUSES);
var SafeIdSchema = z.string().regex(SAFE_ID_REGEX);
var MatchRequestSchema = z.object({
  request: z.object({
    id: SafeIdSchema,
    category: CategorySchema,
    district: DistrictSchema,
    householdSize: z.number().int().min(1).max(20),
    urgency: UrgencySchema
  }),
  resources: z.array(
    z.object({
      id: SafeIdSchema,
      ownerId: SafeIdSchema,
      orgName: z.string().trim().min(2).max(120),
      name: z.string().trim().min(2).max(120),
      category: CategorySchema,
      district: DistrictSchema,
      quantity: z.number().int().min(0).max(1e6),
      unit: z.string().trim().min(1).max(40),
      lowStockThreshold: z.number().int().min(0).max(1e5),
      expiresAt: z.string().max(40).optional()
    })
  ).max(100),
  maxResults: z.number().int().min(1).max(10).default(5)
});
var DispatchRequestSchema = z.object({
  task: z.object({
    id: SafeIdSchema,
    category: CategorySchema,
    district: DistrictSchema,
    urgency: UrgencySchema,
    householdSize: z.number().int().min(1).max(20)
  }),
  volunteers: z.array(
    z.object({
      uid: SafeIdSchema,
      displayName: z.string().trim().min(2).max(100),
      district: DistrictSchema,
      skills: z.array(z.string().trim().max(60)).max(10),
      availability: z.enum(["available", "busy", "offline"]),
      hasVehicle: z.boolean(),
      completedTasksCount: z.number().int().min(0).max(1e5),
      activeAssignmentsCount: z.number().int().min(0).max(50).default(0)
    })
  ).max(100),
  maxResults: z.number().int().min(1).max(10).default(5)
});
var DuplicateScreenSchema = z.object({
  candidate: z.object({
    beneficiaryId: SafeIdSchema,
    category: CategorySchema,
    district: DistrictSchema,
    householdSize: z.number().int().min(1).max(20),
    title: z.string().trim().min(4).max(140),
    description: z.string().trim().min(10).max(1200),
    duplicateFingerprint: z.string().max(128).optional()
  }),
  existingRequests: z.array(
    z.object({
      id: SafeIdSchema,
      beneficiaryId: SafeIdSchema,
      category: CategorySchema,
      district: DistrictSchema,
      householdSize: z.number().int().min(1).max(20),
      title: z.string().trim().min(4).max(140),
      description: z.string().trim().min(10).max(1200),
      status: RequestStatusSchema,
      duplicateFingerprint: z.string().max(128).optional(),
      createdAtIso: z.string().max(40)
    })
  ).max(100)
});
var UnmetNeedsSchema = z.object({
  requests: z.array(
    z.object({
      category: CategorySchema,
      district: DistrictSchema,
      urgency: UrgencySchema,
      status: RequestStatusSchema,
      householdSize: z.number().int().min(1).max(20).default(1)
    })
  ).max(500),
  resources: z.array(
    z.object({
      category: CategorySchema,
      district: DistrictSchema,
      quantity: z.number().int().min(0).max(1e6)
    })
  ).max(500)
});
var ExpiryAlertsSchema = z.object({
  resources: z.array(
    z.object({
      id: SafeIdSchema,
      name: z.string().trim().min(2).max(120),
      orgName: z.string().trim().min(2).max(120),
      category: CategorySchema,
      district: DistrictSchema,
      quantity: z.number().int().min(0).max(1e6),
      unit: z.string().trim().min(1).max(40),
      lowStockThreshold: z.number().int().min(0).max(1e5),
      expiresAt: z.string().max(40).optional(),
      batchCode: z.string().max(64).optional()
    })
  ).max(500),
  waitingList: z.array(
    z.object({
      id: SafeIdSchema,
      requestId: SafeIdSchema,
      category: CategorySchema,
      district: DistrictSchema,
      urgency: UrgencySchema,
      priorityScore: z.number().int().min(0).max(100),
      status: z.enum(["waiting", "notified", "allocated", "closed"])
    })
  ).max(500).default([]),
  expiryWarningDays: z.number().int().min(1).max(180).default(30)
});
var ForecastRequestSchema = z.object({
  district: DistrictSchema,
  category: CategorySchema,
  historicalCounts: z.array(z.number().min(0).max(1e5)).min(1).max(52),
  horizonPeriods: z.number().int().min(1).max(12).default(4),
  periodUnit: z.enum(["week", "month"]).default("week")
});

// server/services/matchingEngine.ts
var DISTRICT_NEIGHBORS = {
  Korangi: ["Malir", "Saddar", "Gulshan"],
  Lyari: ["Saddar", "Keamari", "Central"],
  Orangi: ["Central", "Keamari"],
  Malir: ["Korangi", "Gulshan"],
  Gulshan: ["Central", "Saddar", "Korangi", "Malir"],
  Saddar: ["Lyari", "Keamari", "Central", "Gulshan", "Korangi"],
  Central: ["Orangi", "Gulshan", "Saddar", "Lyari"],
  Keamari: ["Lyari", "Saddar", "Orangi"]
};
var CATEGORY_SKILLS = {
  food: ["food", "ration", "logistics", "distribution", "delivery"],
  medicine: ["medical", "medicine", "pharmacy", "first aid", "health", "triage"],
  education: ["education", "tutoring", "books", "youth", "school"],
  shelter: ["shelter", "housing", "construction", "logistics", "relief"],
  emergency: ["emergency", "rescue", "first aid", "driver", "logistics", "medical"]
};
var URGENCY_WEIGHT = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4
};
function districtDistanceTier(a, b) {
  if (a === b) return 0;
  if (DISTRICT_NEIGHBORS[a].includes(b)) return 1;
  return 2;
}
function clampScore(value) {
  return Math.max(0, Math.min(100, Math.round(value)));
}
function daysUntil(isoDate, nowMs) {
  if (!isoDate) return null;
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return null;
  return Math.ceil((parsed - nowMs) / (1e3 * 60 * 60 * 24));
}
function rankResourceMatches(input) {
  const { request, resources, maxResults } = input;
  const nowMs = Date.now();
  const minUnitsNeeded = Math.max(1, Math.ceil(request.householdSize / 4));
  return resources.filter((item) => item.quantity > 0).filter((item) => {
    const days = daysUntil(item.expiresAt, nowMs);
    return days === null || days >= 0;
  }).map((item) => {
    const reasons = [];
    let score = 0;
    if (item.category === request.category) {
      score += 45;
      reasons.push("exact category match");
    } else if (request.category === "emergency" && (item.category === "food" || item.category === "medicine" || item.category === "shelter")) {
      score += 22;
      reasons.push("emergency-compatible supply");
    } else {
      score += 5;
      reasons.push("cross-category backup");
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
      reasons.push("healthy stock level");
    } else if (item.quantity >= minUnitsNeeded) {
      score += 12;
      reasons.push("stock covers need (near threshold)");
    } else {
      score += 4;
      reasons.push("partial quantity available");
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
      rationale: reasons.join(", ").slice(0, 400),
      requiresHumanApproval: true
    };
  }).sort((a, b) => b.matchScore - a.matchScore || b.availableQuantity - a.availableQuantity).slice(0, maxResults);
}
function rankVolunteerDispatch(input) {
  const { task, volunteers, maxResults } = input;
  const targetKeywords = CATEGORY_SKILLS[task.category];
  const benefitsFromVehicle = task.urgency === "critical" || task.category === "food" || task.category === "emergency" || task.householdSize >= 5;
  return volunteers.filter((vol) => vol.availability !== "offline").map((vol) => {
    const reasons = [];
    let score = 0;
    if (vol.availability === "available") {
      score += 30;
      reasons.push("available now");
    } else {
      score += 8;
      reasons.push("currently busy");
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
    const skillHits = lowerSkills.filter(
      (skill) => targetKeywords.some((kw) => skill.includes(kw))
    );
    if (skillHits.length > 0) {
      score += Math.min(20, 12 + skillHits.length * 4);
      reasons.push(`skill match (${skillHits.slice(0, 2).join(", ")})`);
    }
    if (vol.hasVehicle && benefitsFromVehicle) {
      score += 12;
      reasons.push("has vehicle for urgent/bulk delivery");
    } else if (vol.hasVehicle) {
      score += 6;
      reasons.push("vehicle available");
    }
    const loadPenalty = Math.min(18, vol.activeAssignmentsCount * 6);
    if (loadPenalty > 0) {
      score -= loadPenalty;
      reasons.push(`${vol.activeAssignmentsCount} active task(s)`);
    }
    score += Math.min(8, Math.floor(vol.completedTasksCount / 5));
    return {
      volunteerId: vol.uid,
      displayName: vol.displayName,
      district: vol.district,
      availability: vol.availability,
      hasVehicle: vol.hasVehicle,
      dispatchScore: clampScore(score),
      rationale: reasons.join(", ").slice(0, 400)
    };
  }).sort((a, b) => b.dispatchScore - a.dispatchScore).slice(0, maxResults);
}
var STOP_WORDS = /* @__PURE__ */ new Set([
  "the",
  "and",
  "for",
  "with",
  "this",
  "that",
  "from",
  "need",
  "help",
  "please",
  "very",
  "have",
  "our",
  "family",
  "urgent",
  "karachi",
  "bhai",
  "aur",
  "hai",
  "hain",
  "liye"
]);
function tokenize(text) {
  return new Set(
    text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((t) => t.length >= 3 && !STOP_WORDS.has(t))
  );
}
function jaccardSimilarity(a, b) {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}
function screenDuplicateRequest(input) {
  const { candidate, existingRequests } = input;
  const candidateTokens = tokenize(`${candidate.title} ${candidate.description}`);
  const activeStatuses = /* @__PURE__ */ new Set([
    "pending",
    "under_review",
    "matched",
    "in_progress",
    "needs_human_review",
    "waitlisted"
  ]);
  let highestScore = 0;
  const matchedRequestIds = [];
  const signals = /* @__PURE__ */ new Set();
  for (const prev of existingRequests) {
    if (!activeStatuses.has(prev.status)) continue;
    let pairScore = 0;
    const prevReasons = [];
    if (candidate.duplicateFingerprint && prev.duplicateFingerprint && candidate.duplicateFingerprint === prev.duplicateFingerprint) {
      pairScore += 55;
      prevReasons.push("matching duplicate fingerprint");
    }
    if (prev.beneficiaryId === candidate.beneficiaryId && prev.category === candidate.category) {
      pairScore += 35;
      prevReasons.push("same beneficiary with open request in same category");
    } else if (prev.beneficiaryId === candidate.beneficiaryId && prev.district === candidate.district) {
      pairScore += 18;
      prevReasons.push("same beneficiary with another active request in district");
    }
    const similarity = jaccardSimilarity(candidateTokens, tokenize(`${prev.title} ${prev.description}`));
    if (similarity >= 0.55) {
      pairScore += 35;
      prevReasons.push(`high text similarity (${Math.round(similarity * 100)}%)`);
    } else if (similarity >= 0.35) {
      pairScore += 18;
      prevReasons.push(`moderate text similarity (${Math.round(similarity * 100)}%)`);
    }
    if (pairScore > 0 && prev.district === candidate.district && prev.category === candidate.category && prev.householdSize === candidate.householdSize) {
      pairScore += 10;
      prevReasons.push("identical district, category, and household size");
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
    recommendedAction: flagged ? "needs_human_review" : "proceed_standard_review",
    requiresHumanReview: true,
    autoRejected: false,
    matchedRequestIds: matchedRequestIds.slice(0, 10),
    signals: Array.from(signals).slice(0, 6)
  };
}
function detectUnmetNeeds(input) {
  const buckets = /* @__PURE__ */ new Map();
  const ensureBucket = (district, category) => {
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
        weightedUrgency: 0
      };
      buckets.set(key, bucket);
    }
    return bucket;
  };
  for (const req of input.requests) {
    if (req.status === "completed") continue;
    const bucket = ensureBucket(req.district, req.category);
    bucket.openRequests += 1;
    if (req.status === "waitlisted") bucket.waitlistedRequests += 1;
    bucket.totalUnitsNeeded += Math.max(1, Math.ceil(req.householdSize / 4));
    bucket.weightedUrgency += URGENCY_WEIGHT[req.urgency];
  }
  for (const item of input.resources) {
    const bucket = ensureBucket(item.district, item.category);
    bucket.availableStock += item.quantity;
  }
  return Array.from(buckets.values()).map((b) => {
    const deficitUnits = Math.max(0, b.totalUnitsNeeded - b.availableStock);
    const urgencyIndex = b.openRequests > 0 ? Math.min(100, Math.round(b.weightedUrgency / (b.openRequests * 4) * 100)) : 0;
    let severity = "balanced";
    if (deficitUnits > 0 && (urgencyIndex >= 70 || b.waitlistedRequests >= 2)) {
      severity = "critical";
    } else if (deficitUnits > 0) {
      severity = "shortage";
    } else if (b.openRequests > 0 && b.availableStock <= b.totalUnitsNeeded * 1.25) {
      severity = "watch";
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
      severity
    };
  }).filter((entry) => entry.openRequests > 0 || entry.availableStock > 0).sort((a, b) => b.deficitUnits - a.deficitUnits || b.urgencyIndex - a.urgencyIndex);
}
function evaluateInventoryAlerts(input) {
  const nowMs = Date.now();
  const alerts = [];
  const activeWaiting = input.waitingList.filter((w) => w.status === "waiting");
  let expired = 0;
  let expiringSoon = 0;
  let lowStock = 0;
  for (const item of input.resources) {
    const days = daysUntil(item.expiresAt, nowMs);
    const matchingWaitIds = activeWaiting.filter((w) => w.category === item.category && districtDistanceTier(w.district, item.district) <= 1).sort((a, b) => b.priorityScore - a.priorityScore).slice(0, 5).map((w) => w.id);
    if (days !== null && days < 0) {
      expired += 1;
      alerts.push({
        resourceId: item.id,
        name: item.name,
        orgName: item.orgName,
        category: item.category,
        district: item.district,
        alertType: "expired",
        severity: "urgent",
        quantity: item.quantity,
        unit: item.unit,
        daysToExpiry: days,
        batchCode: item.batchCode,
        recommendedWaitingListIds: [],
        summary: `Batch expired ${Math.abs(days)} day(s) ago. Quarantine immediately and do not distribute.`
      });
    } else if (days !== null && days <= input.expiryWarningDays && item.quantity > 0) {
      expiringSoon += 1;
      alerts.push({
        resourceId: item.id,
        name: item.name,
        orgName: item.orgName,
        category: item.category,
        district: item.district,
        alertType: "expiring_soon",
        severity: days <= 7 ? "urgent" : "warning",
        quantity: item.quantity,
        unit: item.unit,
        daysToExpiry: days,
        batchCode: item.batchCode,
        recommendedWaitingListIds: matchingWaitIds,
        summary: matchingWaitIds.length > 0 ? `Expires in ${days} day(s). Route first to ${matchingWaitIds.length} prioritized waiting-list household(s).` : `Expires in ${days} day(s). Coordinate redistribution with nearby Karachi hubs.`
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
        alertType: "low_stock",
        severity: item.quantity === 0 ? "urgent" : "warning",
        quantity: item.quantity,
        unit: item.unit,
        daysToExpiry: days,
        batchCode: item.batchCode,
        recommendedWaitingListIds: item.quantity === 0 ? [] : matchingWaitIds,
        summary: item.quantity === 0 ? `Out of stock in ${item.district}. Trigger donor replenishment alert.` : `Below threshold (${item.quantity}/${item.lowStockThreshold} ${item.unit}). Plan restocking.`
      });
    }
  }
  const severityRank = { urgent: 0, warning: 1, info: 2 };
  alerts.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);
  return {
    alerts,
    summary: { expired, expiringSoon, lowStock }
  };
}

// server/services/forecastService.ts
import { z as z2 } from "zod";
var MlResponseSchema = z2.object({
  predictions: z2.array(
    z2.object({
      periodLabel: z2.string().min(1).max(40),
      predictedDemand: z2.number().int().min(0).max(1e6),
      confidence: z2.number().int().min(0).max(100)
    })
  ).min(1).max(12),
  modelVersion: z2.string().min(1).max(40)
});
function isSafeExternalMlUrl(raw) {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    const host = parsed.hostname.toLowerCase();
    if (host === "169.254.169.254" || host === "metadata.google.internal" || host.startsWith("169.254.") || host.endsWith(".internal")) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
function buildBaselineForecast(input, notice, mlServiceConfigured) {
  const { district, category, historicalCounts, horizonPeriods, periodUnit } = input;
  const window = historicalCounts.slice(-6);
  const weightSum = window.reduce((acc, _v, idx) => acc + (idx + 1), 0);
  const weightedAvg = weightSum > 0 ? window.reduce((acc, v, idx) => acc + v * (idx + 1), 0) / weightSum : 0;
  let slope = 0;
  if (window.length >= 2) {
    slope = (window[window.length - 1] - window[0]) / (window.length - 1);
    slope = Math.max(-weightedAvg * 0.25, Math.min(weightedAvg * 0.25, slope * 0.45));
  }
  const mean = window.reduce((a, b) => a + b, 0) / Math.max(1, window.length);
  const variance = window.reduce((acc, v) => acc + (v - mean) ** 2, 0) / Math.max(1, window.length);
  const cv = mean > 0 ? Math.sqrt(variance) / mean : 1;
  const baseConfidence = Math.max(30, Math.min(82, Math.round(78 - cv * 28 + Math.min(10, historicalCounts.length))));
  const prefix = periodUnit === "month" ? "Month" : "Week";
  const predictions = Array.from({ length: horizonPeriods }, (_, i) => {
    const step = i + 1;
    const predicted = Math.max(0, Math.round(weightedAvg + slope * step));
    const confidence = Math.max(25, baseConfidence - i * 4);
    return {
      periodLabel: `${prefix} +${step}`,
      predictedDemand: predicted,
      confidence
    };
  });
  return {
    district,
    category,
    method: "baseline_moving_average",
    modelVersion: "baseline-v1.0",
    mlServiceConfigured,
    notice,
    predictions
  };
}
async function generateDemandForecast(input) {
  const configuredUrl = process.env.ML_SERVICE_URL?.trim();
  if (!configuredUrl) {
    return buildBaselineForecast(
      input,
      "ML_SERVICE_URL is not configured. Returning a transparent weighted moving-average baseline estimate (not a trained ML model).",
      false
    );
  }
  const baseUrl = isSafeExternalMlUrl(configuredUrl);
  if (!baseUrl) {
    return buildBaselineForecast(
      input,
      "Configured ML_SERVICE_URL was rejected by URL safety validation. Using baseline moving average instead.",
      true
    );
  }
  const endpoint = new URL("/predict", baseUrl.toString().replace(/\/+$/, "") + "/").toString();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5e3);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal: controller.signal
    });
    if (!response.ok) {
      throw new Error(`ML service responded with HTTP ${response.status}`);
    }
    const json = await response.json();
    const parsed = MlResponseSchema.safeParse(json);
    if (!parsed.success) {
      throw new Error("ML service returned an unexpected payload format.");
    }
    return {
      district: input.district,
      category: input.category,
      method: "sklearn_ml_service",
      modelVersion: parsed.data.modelVersion,
      mlServiceConfigured: true,
      notice: "Forecast generated by external Python/scikit-learn ML microservice.",
      predictions: parsed.data.predictions
    };
  } catch (err) {
    console.warn(
      "ML forecast proxy fallback:",
      err instanceof Error ? err.message : "Unknown error"
    );
    return buildBaselineForecast(
      input,
      "External Python ML service could not be reached. Returned a transparent moving-average baseline estimate.",
      true
    );
  } finally {
    clearTimeout(timeout);
  }
}

// server/routes/intelligence.ts
var intelligenceRouter = Router();
intelligenceRouter.get("/capabilities", (_req, res) => {
  res.json({
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    mlServiceConfigured: Boolean(process.env.ML_SERVICE_URL?.trim()),
    humanReviewEnforced: true,
    engines: {
      urduAssistant: Boolean(process.env.GEMINI_API_KEY?.trim()),
      resourceMatching: true,
      volunteerDispatch: true,
      duplicateScreening: true,
      unmetNeedsDetection: true,
      expiryAndWaitingListAlerts: true,
      demandForecastingMode: process.env.ML_SERVICE_URL?.trim() ? "sklearn_ml_service_with_baseline_fallback" : "baseline_moving_average",
      gisHeatmapMode: "schematic_district_coordinates"
    }
  });
});
intelligenceRouter.post("/match", (req, res) => {
  const parsed = MatchRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid resource matching payload." });
    return;
  }
  const matches = rankResourceMatches(parsed.data);
  res.json({ matches, requiresHumanApproval: true });
});
intelligenceRouter.post("/dispatch", (req, res) => {
  const parsed = DispatchRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid volunteer dispatch payload." });
    return;
  }
  const candidates = rankVolunteerDispatch(parsed.data);
  res.json({ candidates });
});
intelligenceRouter.post("/screen-duplicate", (req, res) => {
  const parsed = DuplicateScreenSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid duplicate screening payload." });
    return;
  }
  const screening = screenDuplicateRequest(parsed.data);
  res.json(screening);
});
intelligenceRouter.post("/unmet-needs", (req, res) => {
  const parsed = UnmetNeedsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid unmet-needs payload." });
    return;
  }
  const insights = detectUnmetNeeds(parsed.data);
  res.json({ insights });
});
intelligenceRouter.post("/expiry-alerts", (req, res) => {
  const parsed = ExpiryAlertsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid expiry alerts payload." });
    return;
  }
  const result = evaluateInventoryAlerts(parsed.data);
  res.json(result);
});
intelligenceRouter.post("/forecast", async (req, res) => {
  const parsed = ForecastRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid demand forecast payload." });
    return;
  }
  const forecast = await generateDemandForecast(parsed.data);
  res.json(forecast);
});

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var PORT = Number(process.env.PORT) || 3e3;
var IS_PROD = process.env.NODE_ENV === "production";
var app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(express.json({ limit: "128kb" }));
var RATE_LIMIT_WINDOW_MS = 6e4;
var RATE_LIMIT_MAX_REQUESTS = 120;
var rateBuckets = /* @__PURE__ */ new Map();
function apiRateLimiter(req, res, next) {
  if (req.path === "/health") {
    next();
    return;
  }
  const now = Date.now();
  const key = req.ip || "unknown";
  let bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.windowStart >= RATE_LIMIT_WINDOW_MS) {
    bucket = { count: 1, windowStart: now };
    rateBuckets.set(key, bucket);
  } else {
    bucket.count += 1;
  }
  if (rateBuckets.size > 1e3) {
    for (const [k, v] of rateBuckets) {
      if (now - v.windowStart >= RATE_LIMIT_WINDOW_MS) {
        rateBuckets.delete(k);
      }
    }
  }
  if (bucket.count > RATE_LIMIT_MAX_REQUESTS) {
    res.status(429).json({
      error: "Too many requests. Please wait a minute and try again."
    });
    return;
  }
  next();
}
app.use("/api", apiRateLimiter);
app.use("/api/intelligence", intelligenceRouter);
var getGeminiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });
};
var AssistantRequestSchema = z3.object({
  message: z3.string().trim().min(1).max(1200),
  language: z3.enum(["auto", "en", "ur", "roman_ur"]).default("auto"),
  role: z3.enum(["beneficiary", "volunteer", "organization", "admin"]).default("beneficiary"),
  history: z3.array(
    z3.object({
      sender: z3.enum(["user", "assistant"]),
      text: z3.string().max(1500)
    })
  ).max(10).optional()
});
var TriageRequestSchema = z3.object({
  category: z3.enum(["food", "medicine", "education", "shelter", "emergency"]),
  title: z3.string().trim().min(3).max(140),
  description: z3.string().trim().min(10).max(1200),
  district: z3.enum(KARACHI_DISTRICTS),
  householdSize: z3.number().int().min(1).max(20)
});
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "khidmat-ai" });
});
app.post("/api/assistant", async (req, res) => {
  const parsed = AssistantRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Please enter a valid message (under 1,200 characters)."
    });
    return;
  }
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: "The AI Welfare Assistant is not configured yet. Please check your GEMINI_API_KEY in Settings > Secrets."
    });
    return;
  }
  const { message, language, role, history } = parsed.data;
  const languageRule = language === "ur" ? "Respond clearly in polite, natural Urdu script (\u0627\u0631\u062F\u0648)." : language === "roman_ur" ? "Respond clearly in respectful, easy-to-read Roman Urdu." : language === "en" ? "Respond clearly in warm, plain English." : "Detect the language of the user message (English, Urdu script, or Roman Urdu) and reply in the same language.";
  const systemInstruction = [
    "You are the Khidmat AI Welfare Assistant for Karachi, Pakistan.",
    `You are assisting a user with role: ${role}.`,
    languageRule,
    "Your purpose is to help Karachi residents and welfare teams navigate Food, Medicine, Education, Shelter, and Emergency assistance, explain how requests are matched to verified organizations, and protect beneficiary dignity and privacy.",
    "STRICT POLICY: You must NEVER reject, deny, or disqualify any assistance request. Always state that sensitive eligibility and final approval decisions are reviewed by verified human caseworkers.",
    "PRIVACY: Never ask users for CNIC numbers, bank details, passwords, or private home addresses in chat.",
    "Keep answers practical, concise (2\u20134 short paragraphs or bullet points), and locally relevant to Karachi districts (Korangi, Lyari, Orangi, Malir, Gulshan, Saddar, Central, Keamari)."
  ].join("\n");
  const priorContext = history && history.length > 0 ? history.slice(-6).map((turn) => `${turn.sender === "user" ? "User" : "Assistant"}: ${turn.text}`).join("\n") : "";
  const fullInput = priorContext ? `Recent conversation:
${priorContext}

Latest user message:
${message}` : message;
  try {
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: fullInput,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: "low" },
      store: false
    });
    const reply = interaction.output_text?.trim();
    if (!reply) {
      res.status(502).json({
        error: "The assistant returned an empty response. Please try again."
      });
      return;
    }
    res.json({ reply });
  } catch (err) {
    console.error("Assistant error:", err instanceof Error ? err.message : "Unknown error");
    res.status(502).json({
      error: "Unable to reach the AI Welfare Assistant right now. Please try again in a moment."
    });
  }
});
app.post("/api/triage", async (req, res) => {
  const parsed = TriageRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid assistance request payload." });
    return;
  }
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: "AI triage service is unavailable until GEMINI_API_KEY is configured."
    });
    return;
  }
  const { category, title, description, district, householdSize } = parsed.data;
  const prompt = [
    "Prepare a brief, compassionate human-review intake note for a Karachi community welfare request.",
    "Do NOT reject or judge the applicant. Always set requiresHumanVerification to true.",
    `Category: ${category}`,
    `District: ${district}`,
    `Household Size: ${householdSize}`,
    `Title: ${title}`,
    `Description: ${description}`
  ].join("\n");
  try {
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: prompt,
      system_instruction: "You are an assistive intake coordinator for Khidmat AI in Karachi. Produce structured guidance to help human caseworkers route requests faster. Never deny or disqualify any request.",
      generation_config: { thinking_level: "low" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            suggestedUrgency: {
              type: "string",
              enum: ["low", "medium", "high", "critical"]
            },
            summaryNote: {
              type: "string",
              description: "Concise 1-2 sentence intake note for the human caseworker."
            },
            recommendedResourceType: {
              type: "string",
              description: "Recommended kit or service type (e.g., Monthly Family Ration)."
            },
            requiresHumanVerification: {
              type: "boolean"
            }
          },
          required: [
            "suggestedUrgency",
            "summaryNote",
            "recommendedResourceType",
            "requiresHumanVerification"
          ]
        }
      }
    });
    const raw = interaction.output_text?.trim();
    if (!raw) {
      res.status(502).json({ error: "Empty triage response." });
      return;
    }
    const result = JSON.parse(raw);
    result.requiresHumanVerification = true;
    res.json(result);
  } catch (err) {
    console.error("Triage error:", err instanceof Error ? err.message : "Unknown error");
    res.status(502).json({ error: "Unable to generate intake note right now." });
  }
});
async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.use("/src/assets", express.static(path.resolve(distDir, "src/assets")));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Khidmat AI server running on http://localhost:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
