import { z } from 'zod';

export const KARACHI_DISTRICTS = [
  'Korangi',
  'Lyari',
  'Orangi',
  'Malir',
  'Gulshan',
  'Saddar',
  'Central',
  'Keamari',
] as const;

export const ASSISTANCE_CATEGORIES = [
  'food',
  'medicine',
  'education',
  'shelter',
  'financial',
  'emergency',
] as const;

export const URGENCY_LEVELS = ['low', 'medium', 'high', 'critical'] as const;

export const REQUEST_STATUSES = [
  'pending',
  'under_review',
  'matched',
  'in_progress',
  'completed',
  'needs_human_review',
  'waitlisted',
  'cancelled',
  'rejected',
] as const;

export const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export const DistrictSchema = z.enum(KARACHI_DISTRICTS);
export const CategorySchema = z.enum(ASSISTANCE_CATEGORIES);
export const UrgencySchema = z.enum(URGENCY_LEVELS);
export const RequestStatusSchema = z.enum(REQUEST_STATUSES);
export const SafeIdSchema = z.string().regex(SAFE_ID_REGEX);

export const MatchRequestSchema = z.object({
  request: z.object({
    id: SafeIdSchema,
    category: CategorySchema,
    district: DistrictSchema,
    householdSize: z.number().int().min(1).max(20),
    urgency: UrgencySchema,
  }),
  resources: z
    .array(
      z.object({
        id: SafeIdSchema,
        ownerId: SafeIdSchema,
        orgName: z.string().trim().min(2).max(120),
        name: z.string().trim().min(2).max(120),
        category: CategorySchema,
        district: DistrictSchema,
        quantity: z.number().int().min(0).max(1_000_000),
        unit: z.string().trim().min(1).max(40),
        lowStockThreshold: z.number().int().min(0).max(100_000),
        expiresAt: z.string().max(40).optional(),
      }),
    )
    .max(100),
  maxResults: z.number().int().min(1).max(10).default(5),
});

export const DispatchRequestSchema = z.object({
  task: z.object({
    id: SafeIdSchema,
    category: CategorySchema,
    district: DistrictSchema,
    urgency: UrgencySchema,
    householdSize: z.number().int().min(1).max(20),
  }),
  volunteers: z
    .array(
      z.object({
        uid: SafeIdSchema,
        displayName: z.string().trim().min(2).max(100),
        district: DistrictSchema,
        skills: z.array(z.string().trim().max(60)).max(10),
        availability: z.enum(['available', 'busy', 'offline']),
        hasVehicle: z.boolean(),
        completedTasksCount: z.number().int().min(0).max(100_000),
        activeAssignmentsCount: z.number().int().min(0).max(50).default(0),
      }),
    )
    .max(100),
  maxResults: z.number().int().min(1).max(10).default(5),
});

export const DuplicateScreenSchema = z.object({
  candidate: z.object({
    beneficiaryId: SafeIdSchema,
    category: CategorySchema,
    district: DistrictSchema,
    householdSize: z.number().int().min(1).max(20),
    title: z.string().trim().min(4).max(140),
    description: z.string().trim().min(10).max(1200),
    duplicateFingerprint: z.string().max(128).optional(),
  }),
  existingRequests: z
    .array(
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
        createdAtIso: z.string().max(40),
      }),
    )
    .max(100),
});

export const UnmetNeedsSchema = z.object({
  requests: z
    .array(
      z.object({
        category: CategorySchema,
        district: DistrictSchema,
        urgency: UrgencySchema,
        status: RequestStatusSchema,
        householdSize: z.number().int().min(1).max(20).default(1),
      }),
    )
    .max(500),
  resources: z
    .array(
      z.object({
        category: CategorySchema,
        district: DistrictSchema,
        quantity: z.number().int().min(0).max(1_000_000),
      }),
    )
    .max(500),
});

export const ExpiryAlertsSchema = z.object({
  resources: z
    .array(
      z.object({
        id: SafeIdSchema,
        name: z.string().trim().min(2).max(120),
        orgName: z.string().trim().min(2).max(120),
        category: CategorySchema,
        district: DistrictSchema,
        quantity: z.number().int().min(0).max(1_000_000),
        unit: z.string().trim().min(1).max(40),
        lowStockThreshold: z.number().int().min(0).max(100_000),
        expiresAt: z.string().max(40).optional(),
        batchCode: z.string().max(64).optional(),
      }),
    )
    .max(500),
  waitingList: z
    .array(
      z.object({
        id: SafeIdSchema,
        requestId: SafeIdSchema,
        category: CategorySchema,
        district: DistrictSchema,
        urgency: UrgencySchema,
        priorityScore: z.number().int().min(0).max(100),
        status: z.enum(['waiting', 'notified', 'allocated', 'closed']),
      }),
    )
    .max(500)
    .default([]),
  expiryWarningDays: z.number().int().min(1).max(180).default(30),
});

export const ForecastRequestSchema = z.object({
  district: DistrictSchema,
  category: CategorySchema,
  historicalCounts: z
    .array(z.number().min(0).max(100_000))
    .min(1)
    .max(52),
  horizonPeriods: z.number().int().min(1).max(12).default(4),
  periodUnit: z.enum(['week', 'month']).default('week'),
});

export type KarachiDistrict = z.infer<typeof DistrictSchema>;
export type AssistanceCategory = z.infer<typeof CategorySchema>;
export type UrgencyLevel = z.infer<typeof UrgencySchema>;
