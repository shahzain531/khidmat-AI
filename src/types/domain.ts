/**
 * Domain types & validation constants synced verbatim with firebase-blueprint.json
 * and firestore.rules for all 17 canonical Firestore collections.
 */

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
export type KarachiDistrict = (typeof KARACHI_DISTRICTS)[number];

export const ASSISTANCE_CATEGORIES = [
  'food',
  'medicine',
  'education',
  'shelter',
  'financial',
  'emergency',
] as const;
export type AssistanceCategory = (typeof ASSISTANCE_CATEGORIES)[number];

export const USER_ROLES = ['beneficiary', 'volunteer', 'organization', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const URGENCY_LEVELS = ['low', 'medium', 'high', 'critical'] as const;
export type UrgencyLevel = (typeof URGENCY_LEVELS)[number];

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
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const FIELD_LIMITS = {
  idMax: 128,
  idPattern: /^[a-zA-Z0-9_-]+$/,
  displayName: { min: 2, max: 100 },
  maskedLabel: { min: 2, max: 60 },
  email: { min: 5, max: 160 },
  phoneMax: 24,
  helplineMax: 32,
  orgName: { min: 2, max: 120 },
  title: { min: 4, max: 140 },
  description: { min: 10, max: 1200 },
  noteMax: 400,
  reviewNote: { min: 4, max: 800 },
  alertMessage: { min: 10, max: 800 },
  resourceName: { min: 2, max: 120 },
  unit: { min: 1, max: 40 },
  batchCodeMax: 64,
  referenceCode: { min: 3, max: 80 },
  expiresAtMax: 40,
  householdMin: 1,
  householdMax: 20,
  quantityMax: 1_000_000,
  lowStockMax: 100_000,
  amountPkrMax: 100_000_000,
  skillsMax: 10,
} as const;

export interface PageCursor {
  sortValue: string | number;
  docId: string;
}

export interface PaginatedResult<T> {
  items: T[];
  nextCursor: PageCursor | null;
  hasMore: boolean;
}

// ---------- Allowed State Transitions ----------
export const ALLOWED_REQUEST_TRANSITIONS: Record<RequestStatus, readonly RequestStatus[]> = {
  pending: ['under_review', 'needs_human_review', 'waitlisted', 'matched', 'cancelled', 'rejected'],
  under_review: ['needs_human_review', 'waitlisted', 'matched', 'rejected'],
  needs_human_review: ['under_review', 'waitlisted', 'matched', 'rejected'],
  waitlisted: ['under_review', 'matched', 'cancelled', 'rejected'],
  matched: ['in_progress', 'waitlisted', 'rejected'],
  in_progress: ['completed'],
  completed: [],
  cancelled: [],
  rejected: ['under_review'],
};

export function canTransitionRequestStatus(from: RequestStatus, to: RequestStatus): boolean {
  if (from === to) return true;
  return ALLOWED_REQUEST_TRANSITIONS[from].includes(to);
}

export function assertValidRequestTransition(from: RequestStatus, to: RequestStatus): void {
  if (!canTransitionRequestStatus(from, to)) {
    throw new Error(`Invalid assistance request transition from "${from}" to "${to}".`);
  }
}

export type DonationStatus = 'pledged' | 'received' | 'allocated' | 'cancelled';

export const ALLOWED_DONATION_TRANSITIONS: Record<DonationStatus, readonly DonationStatus[]> = {
  pledged: ['received', 'cancelled'],
  received: ['allocated', 'cancelled'],
  allocated: [],
  cancelled: [],
};

export function assertValidDonationTransition(from: DonationStatus, to: DonationStatus): void {
  if (from === to) return;
  if (!ALLOWED_DONATION_TRANSITIONS[from].includes(to)) {
    throw new Error(`Invalid donation status transition from "${from}" to "${to}".`);
  }
}

// ---------- 17 Canonical Collection Models ----------
export interface UserProfileRecord {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  district: KarachiDistrict;
  phone?: string;
  organizationName?: string;
  verified: boolean;
  isDemo?: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface BeneficiaryRecord {
  uid: string;
  maskedLabel: string;
  district: KarachiDistrict;
  householdSize: number;
  preferredLanguage: 'en' | 'ur' | 'roman_ur';
  vulnerabilityNote?: string;
  caseVerified: boolean;
  isDemo?: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface VolunteerRecord {
  uid: string;
  displayName: string;
  district: KarachiDistrict;
  skills: string[];
  availability: 'available' | 'busy' | 'offline';
  hasVehicle: boolean;
  completedTasksCount: number;
  verified: boolean;
  isDemo?: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface OrganizationRecord {
  uid: string;
  name: string;
  primaryDistrict: KarachiDistrict;
  districtsServed: KarachiDistrict[];
  categories: AssistanceCategory[];
  helpline?: string;
  activeCapacity: number;
  verified: boolean;
  isDemo?: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface AssistanceRequestRecord {
  id: string;
  beneficiaryId: string;
  beneficiaryLabel: string;
  category: AssistanceCategory;
  title: string;
  description: string;
  district: KarachiDistrict;
  householdSize: number;
  urgency: UrgencyLevel;
  status: RequestStatus;
  matchedOrgId?: string;
  matchedOrgName?: string;
  assignedVolunteerId?: string;
  assignedVolunteerLabel?: string;
  humanVerified: boolean;
  aiTriageNote?: string;
  duplicateFingerprint?: string;
  isDemo?: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface ResourceInventoryRecord {
  id: string;
  ownerId: string;
  orgName: string;
  name: string;
  category: AssistanceCategory;
  district: KarachiDistrict;
  quantity: number;
  unit: string;
  lowStockThreshold: number;
  expiresAt?: string;
  batchCode?: string;
  isDemo?: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface ResourceMatchRecord {
  id: string;
  requestId: string;
  resourceId: string;
  orgId: string;
  beneficiaryId: string;
  matchScore: number;
  rationale?: string;
  status: 'proposed' | 'approved' | 'fulfilled' | 'released';
  humanApproved: boolean;
  isDemo?: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface VolunteerAssignmentRecord {
  id: string;
  requestId: string;
  volunteerId: string;
  orgId: string;
  beneficiaryId: string;
  district: KarachiDistrict;
  status: 'assigned' | 'accepted' | 'en_route' | 'completed' | 'cancelled';
  dispatchScore?: number;
  notes?: string;
  isDemo?: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface DonationRecord {
  id: string;
  donorId: string;
  donorLabel: string;
  orgId: string;
  type: 'monetary' | 'in_kind';
  category: AssistanceCategory;
  district: KarachiDistrict;
  amountPkr: number;
  itemDescription?: string;
  status: DonationStatus;
  isDemo?: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface DonationTransactionRecord {
  id: string;
  donationId: string;
  orgId: string;
  recordedBy: string;
  amountPkr: number;
  referenceCode: string;
  entryType: 'receipt' | 'allocation' | 'refund';
  notes?: string;
  isDemo?: boolean;
  createdAtIso: string;
}

export interface DistributionRecord {
  id: string;
  requestId: string;
  orgId: string;
  beneficiaryId: string;
  volunteerId?: string;
  category: AssistanceCategory;
  district: KarachiDistrict;
  quantityDelivered: number;
  unit: string;
  status: 'scheduled' | 'delivered' | 'confirmed';
  isDemo?: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface NotificationRecord {
  id: string;
  recipientId: string;
  title: string;
  body: string;
  type: 'request' | 'match' | 'dispatch' | 'alert' | 'review' | 'expiry';
  read: boolean;
  relatedEntityId?: string;
  isDemo?: boolean;
  createdAtIso: string;
}

export interface CommunityAlertRecord {
  id: string;
  authorId: string;
  title: string;
  message: string;
  district: KarachiDistrict | 'All';
  severity: 'info' | 'warning' | 'urgent';
  category: AssistanceCategory;
  active: boolean;
  isDemo?: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface ApplicationReviewRecord {
  id: string;
  requestId: string;
  reviewerId: string;
  decision: 'needs_info' | 'flagged_duplicate' | 'verified_eligible' | 'escalated';
  duplicateScore?: number;
  notes: string;
  humanReviewed: true;
  isDemo?: boolean;
  createdAtIso: string;
}

export interface DemandPredictionRecord {
  id: string;
  createdBy: string;
  district: KarachiDistrict;
  category: AssistanceCategory;
  periodLabel: string;
  predictedDemand: number;
  confidence: number;
  method: 'baseline_moving_average' | 'sklearn_ml_service';
  modelVersion: string;
  isDemo?: boolean;
  createdAtIso: string;
}

export interface AuditLogRecord {
  id: string;
  actorId: string;
  actorRole: UserRole;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  createdAtIso: string;
}

export interface WaitingListEntryRecord {
  id: string;
  requestId: string;
  beneficiaryId: string;
  category: AssistanceCategory;
  district: KarachiDistrict;
  urgency: UrgencyLevel;
  priorityScore: number;
  status: 'waiting' | 'notified' | 'allocated' | 'closed';
  isDemo?: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}
