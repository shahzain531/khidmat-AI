import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentData,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  assertValidDonationTransition,
  FIELD_LIMITS,
  type AssistanceCategory,
  type DonationRecord,
  type DonationStatus,
  type DonationTransactionRecord,
  type KarachiDistrict,
  type PageCursor,
  type PaginatedResult,
} from '../types/domain';
import {
  assertValidId,
  buildPaginationConstraints,
  clampInt,
  generateEntityId,
  isoFromTimestamp,
  trimBounded,
} from './firestoreHelpers';

function mapDonation(id: string, data: DocumentData): DonationRecord {
  return {
    id,
    donorId: String(data.donorId),
    donorLabel: String(data.donorLabel),
    orgId: String(data.orgId),
    type: data.type as DonationRecord['type'],
    category: data.category as AssistanceCategory,
    district: data.district as KarachiDistrict,
    amountPkr: Number(data.amountPkr),
    itemDescription: data.itemDescription ? String(data.itemDescription) : undefined,
    status: data.status as DonationStatus,
    isDemo: data.isDemo ? true : undefined,
    createdAtIso: isoFromTimestamp(data.createdAt),
    updatedAtIso: isoFromTimestamp(data.updatedAt),
  };
}

export async function createDonationPledge(params: {
  donorId: string;
  donorLabel: string;
  orgId: string;
  type: 'monetary' | 'in_kind';
  category: AssistanceCategory;
  district: KarachiDistrict;
  amountPkr: number;
  itemDescription?: string;
  isDemo?: boolean;
}): Promise<DonationRecord> {
  const id = generateEntityId('DON');
  const donorId = assertValidId(params.donorId, 'donor UID');
  const orgId = assertValidId(params.orgId, 'organization UID');
  const donorLabel = trimBounded(params.donorLabel, FIELD_LIMITS.displayName.max);
  const amountPkr = clampInt(params.amountPkr, 0, FIELD_LIMITS.amountPkrMax);

  const payload: Record<string, unknown> = {
    donorId,
    donorLabel,
    orgId,
    type: params.type,
    category: params.category,
    district: params.district,
    amountPkr,
    status: 'pledged',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.itemDescription?.trim()) {
    payload.itemDescription = trimBounded(params.itemDescription, 240);
  }
  if (params.isDemo) payload.isDemo = true;

  try {
    await setDoc(doc(db, 'donations', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `donations/${id}`);
  }

  const nowIso = new Date().toISOString();
  return {
    id,
    donorId,
    donorLabel,
    orgId,
    type: params.type,
    category: params.category,
    district: params.district,
    amountPkr,
    itemDescription: params.itemDescription,
    status: 'pledged',
    isDemo: params.isDemo,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
}

export async function updateDonationStatus(
  donationId: string,
  nextStatus: DonationStatus,
): Promise<void> {
  const safeId = assertValidId(donationId, 'donation ID');
  const ref = doc(db, 'donations', safeId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new Error('Donation record not found.');
    }
    assertValidDonationTransition(snap.data().status as DonationStatus, nextStatus);
    await updateDoc(ref, {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `donations/${safeId}`);
  }
}

export async function listPaginatedDonations(params: {
  orgId?: string;
  donorId?: string;
  pageSize?: number;
  cursor?: PageCursor | null;
}): Promise<PaginatedResult<DonationRecord>> {
  const pageSize = clampInt(params.pageSize ?? 20, 1, 50);
  const filters = [];
  if (params.orgId) filters.push(where('orgId', '==', assertValidId(params.orgId, 'org UID')));
  if (params.donorId) filters.push(where('donorId', '==', assertValidId(params.donorId, 'donor UID')));

  try {
    const q = query(
      collection(db, 'donations'),
      ...filters,
      ...buildPaginationConstraints({
        orderField: 'createdAt',
        direction: 'desc',
        pageSize,
        cursor: params.cursor,
      }),
    );
    const snap = await getDocs(q);
    const hasMore = snap.docs.length > pageSize;
    const docs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    const lastDoc = docs[docs.length - 1];
    return {
      items: docs.map((d) => mapDonation(d.id, d.data())),
      nextCursor: hasMore && lastDoc ? { sortValue: lastDoc.data().createdAt, docId: lastDoc.id } : null,
      hasMore,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'donations');
  }
}

/**
 * Append-only immutable donation ledger transaction.
 */
export async function appendDonationTransaction(params: {
  donationId: string;
  orgId: string;
  recordedBy: string;
  amountPkr: number;
  referenceCode: string;
  entryType: 'receipt' | 'allocation' | 'refund';
  notes?: string;
  isDemo?: boolean;
}): Promise<DonationTransactionRecord> {
  const id = generateEntityId('TX');
  const referenceCode = trimBounded(params.referenceCode, FIELD_LIMITS.referenceCode.max);
  if (referenceCode.length < FIELD_LIMITS.referenceCode.min) {
    throw new Error('Reference code must be at least 3 characters.');
  }
  const amountPkr = clampInt(params.amountPkr, 0, FIELD_LIMITS.amountPkrMax);

  const payload: Record<string, unknown> = {
    donationId: assertValidId(params.donationId, 'donation ID'),
    orgId: assertValidId(params.orgId, 'organization UID'),
    recordedBy: assertValidId(params.recordedBy, 'recorder UID'),
    amountPkr,
    referenceCode,
    entryType: params.entryType,
    createdAt: serverTimestamp(),
  };
  if (params.notes?.trim()) payload.notes = trimBounded(params.notes, 300);
  if (params.isDemo) payload.isDemo = true;

  try {
    await setDoc(doc(db, 'donation_transactions', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `donation_transactions/${id}`);
  }

  return {
    id,
    donationId: params.donationId,
    orgId: params.orgId,
    recordedBy: params.recordedBy,
    amountPkr,
    referenceCode,
    entryType: params.entryType,
    notes: params.notes,
    isDemo: params.isDemo,
    createdAtIso: new Date().toISOString(),
  };
}
