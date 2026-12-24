export type UserRole = 'beneficiary' | 'volunteer' | 'organization' | 'admin';

export type AssistanceCategory =
  | 'food'
  | 'medicine'
  | 'education'
  | 'shelter'
  | 'financial'
  | 'emergency';

export type UrgencyLevel = 'low' | 'medium' | 'high' | 'critical';

export type RequestStatus =
  | 'pending'
  | 'under_review'
  | 'matched'
  | 'in_progress'
  | 'completed'
  | 'needs_human_review'
  | 'waitlisted'
  | 'cancelled'
  | 'rejected';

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

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  district: KarachiDistrict;
  phone?: string;
  organizationName?: string;
  verified: boolean;
}

export interface AssistanceRequest {
  id: string;
  beneficiaryId: string;
  beneficiaryLabel: string;
  category: AssistanceCategory;
  title: string;
  description: string;
  district: KarachiDistrict;
  area?: string;
  householdSize: number;
  urgency: UrgencyLevel;
  status: RequestStatus;
  matchedOrgId?: string;
  matchedOrgName?: string;
  assignedVolunteerId?: string;
  assignedVolunteerLabel?: string;
  humanVerified: boolean;
  aiTriageNote?: string;
  rejectionReason?: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface ResourceItem {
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
  updatedAtIso: string;
}

export interface WelfareOrganization {
  id: string;
  name: string;
  districtsServed: KarachiDistrict[];
  categories: AssistanceCategory[];
  activeCapacity: number;
  helpline: string;
  verified: boolean;
  avgResponseHours: number;
}

export interface AssistantRequestDraft {
  category: AssistanceCategory;
  title: string;
  description: string;
  district: KarachiDistrict;
  area?: string;
  householdSize: number;
  urgency: UrgencyLevel;
  missingFields: string[];
  readyToSubmit: boolean;
}

export interface AssistantMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  isUrdu?: boolean;
  requestDraft?: AssistantRequestDraft;
}

export interface DistrictNeedStat {
  district: KarachiDistrict;
  activeRequests: number;
  fulfilledThisMonth: number;
  volunteersActive: number;
  primaryNeed: AssistanceCategory;
  intensity: number; // 0..100 for GIS heatmap shading
  x: number;
  y: number;
  r: number;
}

export const ASSISTANCE_CATEGORY_LIST: AssistanceCategory[] = [
  'food',
  'medicine',
  'education',
  'shelter',
  'financial',
  'emergency',
];

export const CATEGORY_LABELS: Record<AssistanceCategory, string> = {
  food: 'Food',
  medicine: 'Medical',
  education: 'Education',
  shelter: 'Shelter',
  financial: 'Financial Assistance',
  emergency: 'Emergency',
};

export const STATUS_LABELS: Record<RequestStatus, string> = {
  pending: 'Pending Review',
  under_review: 'Under Human Review',
  matched: 'Matched to Organization',
  in_progress: 'Volunteer Assigned',
  completed: 'Completed',
  needs_human_review: 'Caseworker Review',
  waitlisted: 'Waitlisted',
  cancelled: 'Cancelled',
  rejected: 'Declined (Human Review)',
};

export const URGENCY_LABELS: Record<UrgencyLevel, string> = {
  low: 'Routine',
  medium: 'Standard',
  high: 'Urgent',
  critical: 'Critical',
};

export const ROLE_LABELS: Record<UserRole, string> = {
  beneficiary: 'Beneficiary',
  volunteer: 'Volunteer',
  organization: 'Welfare Organization',
  admin: 'Administrator',
};

export const ADMIN_EMAIL = 'mr.salmanmemon32@gmail.com';

