import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentData,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  assertValidRequestTransition,
  FIELD_LIMITS,
  type AssistanceCategory,
  type AssistanceRequestRecord,
  type DistributionRecord,
  type KarachiDistrict,
  type PageCursor,
  type PaginatedResult,
  type RequestStatus,
  type ResourceInventoryRecord,
  type ResourceMatchRecord,
  type UrgencyLevel,
  type VolunteerAssignmentRecord,
  type WaitingListEntryRecord,
} from '../types/domain';
import {
  assertValidId,
  buildPaginationConstraints,
  clampInt,
  computeDuplicateFingerprint,
  generateEntityId,
  isoFromTimestamp,
  trimBounded,
} from './firestoreHelpers';

function mapRequest(id: string, data: DocumentData): AssistanceRequestRecord {
  return {
    id,
    beneficiaryId: String(data.beneficiaryId),
    beneficiaryLabel: String(data.beneficiaryLabel),
    category: data.category as AssistanceCategory,
    title: String(data.title),
    description: String(data.description),
    district: data.district as KarachiDistrict,
    householdSize: Number(data.householdSize),
    urgency: data.urgency as UrgencyLevel,
    status: data.status as RequestStatus,
    matchedOrgId: data.matchedOrgId ? String(data.matchedOrgId) : undefined,
    matchedOrgName: data.matchedOrgName ? String(data.matchedOrgName) : undefined,
    assignedVolunteerId: data.assignedVolunteerId ? String(data.assignedVolunteerId) : undefined,
    assignedVolunteerLabel: data.assignedVolunteerLabel
      ? String(data.assignedVolunteerLabel)
      : undefined,
    humanVerified: Boolean(data.humanVerified),
    aiTriageNote: data.aiTriageNote ? String(data.aiTriageNote) : undefined,
    duplicateFingerprint: data.duplicateFingerprint ? String(data.duplicateFingerprint) : undefined,
    isDemo: data.isDemo ? true : undefined,
    createdAtIso: isoFromTimestamp(data.createdAt),
    updatedAtIso: isoFromTimestamp(data.updatedAt),
  };
}

/**
 * Checks whether the beneficiary already submitted an identical request today.
 */
export async function findDuplicateFingerprintMatches(
  beneficiaryId: string,
  fingerprint: string,
): Promise<AssistanceRequestRecord[]> {
  const safeUid = assertValidId(beneficiaryId, 'beneficiary UID');
  try {
    const snap = await getDocs(
      query(
        collection(db, 'assistance_requests'),
        where('beneficiaryId', '==', safeUid),
        where('duplicateFingerprint', '==', fingerprint),
        limit(5),
      ),
    );
    return snap.docs.map((d) => mapRequest(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'assistance_requests');
  }
}

export async function createCanonicalAssistanceRequest(params: {
  beneficiaryId: string;
  beneficiaryLabel: string;
  category: AssistanceCategory;
  title: string;
  description: string;
  district: KarachiDistrict;
  householdSize: number;
  urgency: UrgencyLevel;
  aiTriageNote?: string;
  allowDuplicateOverride?: boolean;
  isDemo?: boolean;
}): Promise<AssistanceRequestRecord> {
  const safeUid = assertValidId(params.beneficiaryId, 'beneficiary UID');
  const title = trimBounded(params.title, FIELD_LIMITS.title.max);
  const description = trimBounded(params.description, FIELD_LIMITS.description.max);
  const beneficiaryLabel = trimBounded(params.beneficiaryLabel, FIELD_LIMITS.maskedLabel.max);
  const householdSize = clampInt(
    params.householdSize,
    FIELD_LIMITS.householdMin,
    FIELD_LIMITS.householdMax,
  );
  const fingerprint = computeDuplicateFingerprint({
    beneficiaryId: safeUid,
    category: params.category,
    district: params.district,
    householdSize,
    title,
  });

  if (!params.allowDuplicateOverride && !params.isDemo) {
    const existingDupes = await findDuplicateFingerprintMatches(safeUid, fingerprint);
    if (existingDupes.length > 0) {
      throw new Error(
        'A very similar request was already submitted today. Please track your existing request or contact a caseworker.',
      );
    }
  }

  const id = generateEntityId('REQ');
  const payload: Record<string, unknown> = {
    beneficiaryId: safeUid,
    beneficiaryLabel,
    category: params.category,
    title,
    description,
    district: params.district,
    householdSize,
    urgency: params.urgency,
    status: 'pending',
    humanVerified: false,
    duplicateFingerprint: fingerprint,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.aiTriageNote?.trim()) {
    payload.aiTriageNote = trimBounded(params.aiTriageNote, FIELD_LIMITS.noteMax);
  }
  if (params.isDemo) payload.isDemo = true;

  try {
    await setDoc(doc(db, 'assistance_requests', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `assistance_requests/${id}`);
  }

  const nowIso = new Date().toISOString();
  return {
    id,
    beneficiaryId: safeUid,
    beneficiaryLabel,
    category: params.category,
    title,
    description,
    district: params.district,
    householdSize,
    urgency: params.urgency,
    status: 'pending',
    humanVerified: false,
    aiTriageNote: params.aiTriageNote ? trimBounded(params.aiTriageNote, FIELD_LIMITS.noteMax) : undefined,
    duplicateFingerprint: fingerprint,
    isDemo: params.isDemo,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
}

export async function listPaginatedAssistanceRequests(params: {
  beneficiaryId?: string;
  district?: KarachiDistrict;
  status?: RequestStatus;
  pageSize?: number;
  cursor?: PageCursor | null;
}): Promise<PaginatedResult<AssistanceRequestRecord>> {
  const pageSize = clampInt(params.pageSize ?? 20, 1, 50);
  const filters = [];
  if (params.beneficiaryId) {
    filters.push(where('beneficiaryId', '==', assertValidId(params.beneficiaryId, 'beneficiary UID')));
  }
  if (params.district) filters.push(where('district', '==', params.district));
  if (params.status) filters.push(where('status', '==', params.status));

  try {
    const q = query(
      collection(db, 'assistance_requests'),
      ...filters,
      ...buildPaginationConstraints({
        orderField: 'updatedAt',
        direction: 'desc',
        pageSize,
        cursor: params.cursor,
      }),
    );
    const snap = await getDocs(q);
    const hasMore = snap.docs.length > pageSize;
    const docs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    const items = docs.map((d) => mapRequest(d.id, d.data()));
    const lastDoc = docs[docs.length - 1];
    const nextCursor: PageCursor | null =
      hasMore && lastDoc
        ? { sortValue: lastDoc.data().updatedAt, docId: lastDoc.id }
        : null;

    return { items, nextCursor, hasMore };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'assistance_requests');
  }
}

export async function transitionAssistanceRequestStatus(params: {
  requestId: string;
  nextStatus: RequestStatus;
  matchedOrgId?: string;
  matchedOrgName?: string;
  assignedVolunteerId?: string;
  assignedVolunteerLabel?: string;
  humanVerified?: boolean;
}): Promise<void> {
  const safeId = assertValidId(params.requestId, 'request ID');
  const ref = doc(db, 'assistance_requests', safeId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new Error('Assistance request not found.');
    }
    const currentStatus = snap.data().status as RequestStatus;
    assertValidRequestTransition(currentStatus, params.nextStatus);

    const patch: Record<string, unknown> = {
      status: params.nextStatus,
      updatedAt: serverTimestamp(),
    };
    if (params.matchedOrgId !== undefined) patch.matchedOrgId = assertValidId(params.matchedOrgId, 'org ID');
    if (params.matchedOrgName !== undefined) {
      patch.matchedOrgName = trimBounded(params.matchedOrgName, FIELD_LIMITS.orgName.max);
    }
    if (params.assignedVolunteerId !== undefined) {
      patch.assignedVolunteerId = assertValidId(params.assignedVolunteerId, 'volunteer ID');
    }
    if (params.assignedVolunteerLabel !== undefined) {
      patch.assignedVolunteerLabel = trimBounded(params.assignedVolunteerLabel, 80);
    }
    if (params.humanVerified !== undefined) patch.humanVerified = params.humanVerified;

    await updateDoc(ref, patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `assistance_requests/${safeId}`);
  }
}

export async function createResourceInventoryItem(params: {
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
}): Promise<ResourceInventoryRecord> {
  const id = generateEntityId('INV');
  const ownerId = assertValidId(params.ownerId, 'owner UID');
  const orgName = trimBounded(params.orgName, FIELD_LIMITS.orgName.max);
  const name = trimBounded(params.name, FIELD_LIMITS.resourceName.max);
  const unit = trimBounded(params.unit, FIELD_LIMITS.unit.max);
  const quantity = clampInt(params.quantity, 0, FIELD_LIMITS.quantityMax);
  const lowStockThreshold = clampInt(params.lowStockThreshold, 0, FIELD_LIMITS.lowStockMax);

  const payload: Record<string, unknown> = {
    ownerId,
    orgName,
    name,
    category: params.category,
    district: params.district,
    quantity,
    unit,
    lowStockThreshold,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.expiresAt) payload.expiresAt = trimBounded(params.expiresAt, FIELD_LIMITS.expiresAtMax);
  if (params.batchCode) payload.batchCode = trimBounded(params.batchCode, FIELD_LIMITS.batchCodeMax);
  if (params.isDemo) payload.isDemo = true;

  try {
    await setDoc(doc(db, 'resource_inventory', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `resource_inventory/${id}`);
  }

  const nowIso = new Date().toISOString();
  return {
    id,
    ownerId,
    orgName,
    name,
    category: params.category,
    district: params.district,
    quantity,
    unit,
    lowStockThreshold,
    expiresAt: params.expiresAt,
    batchCode: params.batchCode,
    isDemo: params.isDemo,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
}

export async function recordResourceMatch(params: {
  requestId: string;
  resourceId: string;
  orgId: string;
  beneficiaryId: string;
  matchScore: number;
  rationale?: string;
  humanApproved?: boolean;
  isDemo?: boolean;
}): Promise<ResourceMatchRecord> {
  const id = generateEntityId('MAT');
  const matchScore = clampInt(params.matchScore, 0, 100);
  const status = params.humanApproved ? 'approved' : 'proposed';

  const payload: Record<string, unknown> = {
    requestId: assertValidId(params.requestId, 'request ID'),
    resourceId: assertValidId(params.resourceId, 'resource ID'),
    orgId: assertValidId(params.orgId, 'org ID'),
    beneficiaryId: assertValidId(params.beneficiaryId, 'beneficiary ID'),
    matchScore,
    status,
    humanApproved: Boolean(params.humanApproved),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.rationale) payload.rationale = trimBounded(params.rationale, FIELD_LIMITS.noteMax);
  if (params.isDemo) payload.isDemo = true;

  try {
    await setDoc(doc(db, 'resource_matches', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `resource_matches/${id}`);
  }

  const nowIso = new Date().toISOString();
  return {
    id,
    requestId: params.requestId,
    resourceId: params.resourceId,
    orgId: params.orgId,
    beneficiaryId: params.beneficiaryId,
    matchScore,
    rationale: params.rationale,
    status,
    humanApproved: Boolean(params.humanApproved),
    isDemo: params.isDemo,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
}

export async function createVolunteerAssignment(params: {
  requestId: string;
  volunteerId: string;
  orgId: string;
  beneficiaryId: string;
  district: KarachiDistrict;
  dispatchScore?: number;
  notes?: string;
  isDemo?: boolean;
}): Promise<VolunteerAssignmentRecord> {
  const id = generateEntityId('ASN');
  const payload: Record<string, unknown> = {
    requestId: assertValidId(params.requestId, 'request ID'),
    volunteerId: assertValidId(params.volunteerId, 'volunteer ID'),
    orgId: assertValidId(params.orgId, 'org ID'),
    beneficiaryId: assertValidId(params.beneficiaryId, 'beneficiary ID'),
    district: params.district,
    status: 'assigned',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.dispatchScore !== undefined) {
    payload.dispatchScore = clampInt(params.dispatchScore, 0, 100);
  }
  if (params.notes) payload.notes = trimBounded(params.notes, FIELD_LIMITS.noteMax);
  if (params.isDemo) payload.isDemo = true;

  try {
    await setDoc(doc(db, 'volunteer_assignments', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `volunteer_assignments/${id}`);
  }

  const nowIso = new Date().toISOString();
  return {
    id,
    requestId: params.requestId,
    volunteerId: params.volunteerId,
    orgId: params.orgId,
    beneficiaryId: params.beneficiaryId,
    district: params.district,
    status: 'assigned',
    dispatchScore: params.dispatchScore !== undefined ? clampInt(params.dispatchScore, 0, 100) : undefined,
    notes: params.notes,
    isDemo: params.isDemo,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
}

export async function recordDistribution(params: {
  requestId: string;
  orgId: string;
  beneficiaryId: string;
  volunteerId?: string;
  category: AssistanceCategory;
  district: KarachiDistrict;
  quantityDelivered: number;
  unit: string;
  status?: 'scheduled' | 'delivered' | 'confirmed';
  isDemo?: boolean;
}): Promise<DistributionRecord> {
  const id = generateEntityId('DST');
  const quantityDelivered = clampInt(params.quantityDelivered, 1, FIELD_LIMITS.lowStockMax);
  const unit = trimBounded(params.unit, FIELD_LIMITS.unit.max);
  const status = params.status ?? 'scheduled';

  const payload: Record<string, unknown> = {
    requestId: assertValidId(params.requestId, 'request ID'),
    orgId: assertValidId(params.orgId, 'org ID'),
    beneficiaryId: assertValidId(params.beneficiaryId, 'beneficiary ID'),
    category: params.category,
    district: params.district,
    quantityDelivered,
    unit,
    status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.volunteerId) payload.volunteerId = assertValidId(params.volunteerId, 'volunteer ID');
  if (params.isDemo) payload.isDemo = true;

  try {
    await setDoc(doc(db, 'distributions', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `distributions/${id}`);
  }

  const nowIso = new Date().toISOString();
  return {
    id,
    requestId: params.requestId,
    orgId: params.orgId,
    beneficiaryId: params.beneficiaryId,
    volunteerId: params.volunteerId,
    category: params.category,
    district: params.district,
    quantityDelivered,
    unit,
    status,
    isDemo: params.isDemo,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
}

export async function addWaitingListEntry(params: {
  requestId: string;
  beneficiaryId: string;
  category: AssistanceCategory;
  district: KarachiDistrict;
  urgency: UrgencyLevel;
  priorityScore: number;
  isDemo?: boolean;
}): Promise<WaitingListEntryRecord> {
  const id = generateEntityId('WL');
  const priorityScore = clampInt(params.priorityScore, 0, 100);
  const payload: Record<string, unknown> = {
    requestId: assertValidId(params.requestId, 'request ID'),
    beneficiaryId: assertValidId(params.beneficiaryId, 'beneficiary ID'),
    category: params.category,
    district: params.district,
    urgency: params.urgency,
    priorityScore,
    status: 'waiting',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.isDemo) payload.isDemo = true;

  try {
    await setDoc(doc(db, 'waiting_lists', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `waiting_lists/${id}`);
  }

  const nowIso = new Date().toISOString();
  return {
    id,
    requestId: params.requestId,
    beneficiaryId: params.beneficiaryId,
    category: params.category,
    district: params.district,
    urgency: params.urgency,
    priorityScore,
    status: 'waiting',
    isDemo: params.isDemo,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
}
