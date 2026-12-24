import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  FIELD_LIMITS,
  type ApplicationReviewRecord,
  type AssistanceCategory,
  type AuditLogRecord,
  type CommunityAlertRecord,
  type DemandPredictionRecord,
  type KarachiDistrict,
  type NotificationRecord,
  type PageCursor,
  type PaginatedResult,
  type UserRole,
} from '../types/domain';
import {
  assertValidId,
  buildPaginationConstraints,
  clampInt,
  generateEntityId,
  isoFromTimestamp,
  trimBounded,
} from './firestoreHelpers';

export async function createNotification(params: {
  recipientId: string;
  title: string;
  body: string;
  type: NotificationRecord['type'];
  relatedEntityId?: string;
  isDemo?: boolean;
}): Promise<NotificationRecord> {
  const id = generateEntityId('NTF');
  const title = trimBounded(params.title, 120);
  const body = trimBounded(params.body, 400);
  const payload: Record<string, unknown> = {
    recipientId: assertValidId(params.recipientId, 'recipient UID'),
    title,
    body,
    type: params.type,
    read: false,
    createdAt: serverTimestamp(),
  };
  if (params.relatedEntityId) {
    payload.relatedEntityId = assertValidId(params.relatedEntityId, 'related entity ID');
  }
  if (params.isDemo) payload.isDemo = true;

  try {
    await setDoc(doc(db, 'notifications', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `notifications/${id}`);
  }

  return {
    id,
    recipientId: params.recipientId,
    title,
    body,
    type: params.type,
    read: false,
    relatedEntityId: params.relatedEntityId,
    isDemo: params.isDemo,
    createdAtIso: new Date().toISOString(),
  };
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const safeId = assertValidId(notificationId, 'notification ID');
  try {
    await updateDoc(doc(db, 'notifications', safeId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${safeId}`);
  }
}

export async function listActiveCommunityAlerts(
  district?: KarachiDistrict,
  maxCount = 20,
): Promise<CommunityAlertRecord[]> {
  try {
    const constraints = district
      ? [
          where('active', '==', true),
          where('district', 'in', ['All', district]),
          limit(clampInt(maxCount, 1, 50)),
        ]
      : [where('active', '==', true), limit(clampInt(maxCount, 1, 50))];
    const snap = await getDocs(query(collection(db, 'community_alerts'), ...constraints));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        authorId: String(data.authorId),
        title: String(data.title),
        message: String(data.message),
        district: data.district as CommunityAlertRecord['district'],
        severity: data.severity as CommunityAlertRecord['severity'],
        category: data.category as AssistanceCategory,
        active: Boolean(data.active),
        isDemo: data.isDemo ? true : undefined,
        createdAtIso: isoFromTimestamp(data.createdAt),
        updatedAtIso: isoFromTimestamp(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'community_alerts');
  }
}

export async function publishCommunityAlert(params: {
  authorId: string;
  title: string;
  message: string;
  district: KarachiDistrict | 'All';
  severity: 'info' | 'warning' | 'urgent';
  category: AssistanceCategory;
  isDemo?: boolean;
}): Promise<CommunityAlertRecord> {
  const id = generateEntityId('ALT');
  const title = trimBounded(params.title, FIELD_LIMITS.title.max);
  const message = trimBounded(params.message, FIELD_LIMITS.alertMessage.max);

  const payload: Record<string, unknown> = {
    authorId: assertValidId(params.authorId, 'author UID'),
    title,
    message,
    district: params.district,
    severity: params.severity,
    category: params.category,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.isDemo) payload.isDemo = true;

  try {
    await setDoc(doc(db, 'community_alerts', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `community_alerts/${id}`);
  }

  const nowIso = new Date().toISOString();
  return {
    id,
    authorId: params.authorId,
    title,
    message,
    district: params.district,
    severity: params.severity,
    category: params.category,
    active: true,
    isDemo: params.isDemo,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
}

/**
 * Records a mandatory human caseworker review. AI cannot auto-reject requests.
 */
export async function recordApplicationReview(params: {
  requestId: string;
  reviewerId: string;
  decision: ApplicationReviewRecord['decision'];
  duplicateScore?: number;
  notes: string;
  isDemo?: boolean;
}): Promise<ApplicationReviewRecord> {
  const id = generateEntityId('REV');
  const notes = trimBounded(params.notes, FIELD_LIMITS.reviewNote.max);
  if (notes.length < FIELD_LIMITS.reviewNote.min) {
    throw new Error('Review notes must be at least 4 characters.');
  }

  const payload: Record<string, unknown> = {
    requestId: assertValidId(params.requestId, 'request ID'),
    reviewerId: assertValidId(params.reviewerId, 'reviewer UID'),
    decision: params.decision,
    notes,
    humanReviewed: true,
    createdAt: serverTimestamp(),
  };
  if (params.duplicateScore !== undefined) {
    payload.duplicateScore = clampInt(params.duplicateScore, 0, 100);
  }
  if (params.isDemo) payload.isDemo = true;

  try {
    await setDoc(doc(db, 'application_reviews', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `application_reviews/${id}`);
  }

  return {
    id,
    requestId: params.requestId,
    reviewerId: params.reviewerId,
    decision: params.decision,
    duplicateScore:
      params.duplicateScore !== undefined ? clampInt(params.duplicateScore, 0, 100) : undefined,
    notes,
    humanReviewed: true,
    isDemo: params.isDemo,
    createdAtIso: new Date().toISOString(),
  };
}

export async function saveDemandPrediction(params: {
  createdBy: string;
  district: KarachiDistrict;
  category: AssistanceCategory;
  periodLabel: string;
  predictedDemand: number;
  confidence: number;
  method: 'baseline_moving_average' | 'sklearn_ml_service';
  modelVersion: string;
  isDemo?: boolean;
}): Promise<DemandPredictionRecord> {
  const id = generateEntityId('PRD');
  const periodLabel = trimBounded(params.periodLabel, 40);
  const predictedDemand = clampInt(params.predictedDemand, 0, FIELD_LIMITS.quantityMax);
  const confidence = clampInt(params.confidence, 0, 100);
  const modelVersion = trimBounded(params.modelVersion, 40);

  const payload: Record<string, unknown> = {
    createdBy: assertValidId(params.createdBy, 'creator UID'),
    district: params.district,
    category: params.category,
    periodLabel,
    predictedDemand,
    confidence,
    method: params.method,
    modelVersion,
    createdAt: serverTimestamp(),
  };
  if (params.isDemo) payload.isDemo = true;

  try {
    await setDoc(doc(db, 'demand_predictions', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `demand_predictions/${id}`);
  }

  return {
    id,
    createdBy: params.createdBy,
    district: params.district,
    category: params.category,
    periodLabel,
    predictedDemand,
    confidence,
    method: params.method,
    modelVersion,
    isDemo: params.isDemo,
    createdAtIso: new Date().toISOString(),
  };
}

/**
 * Append-only security & workflow audit log writer.
 */
export async function logAuditEvent(params: {
  actorId: string;
  actorRole: UserRole;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
}): Promise<AuditLogRecord> {
  const id = generateEntityId('AUD');
  const action = trimBounded(params.action, 80);
  const targetCollection = trimBounded(params.targetCollection, 64);
  const targetId = trimBounded(params.targetId, 128);
  const summary = trimBounded(params.summary, 400);

  try {
    await setDoc(doc(db, 'audit_logs', id), {
      actorId: assertValidId(params.actorId, 'actor UID'),
      actorRole: params.actorRole,
      action,
      targetCollection,
      targetId,
      summary,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `audit_logs/${id}`);
  }

  return {
    id,
    actorId: params.actorId,
    actorRole: params.actorRole,
    action,
    targetCollection,
    targetId,
    summary,
    createdAtIso: new Date().toISOString(),
  };
}

export async function listPaginatedAuditLogs(params: {
  pageSize?: number;
  cursor?: PageCursor | null;
}): Promise<PaginatedResult<AuditLogRecord>> {
  const pageSize = clampInt(params.pageSize ?? 25, 1, 50);
  try {
    const q = query(
      collection(db, 'audit_logs'),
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
      items: docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          actorId: String(data.actorId),
          actorRole: data.actorRole as UserRole,
          action: String(data.action),
          targetCollection: String(data.targetCollection),
          targetId: String(data.targetId),
          summary: String(data.summary),
          createdAtIso: isoFromTimestamp(data.createdAt),
        };
      }),
      nextCursor: hasMore && lastDoc ? { sortValue: lastDoc.data().createdAt, docId: lastDoc.id } : null,
      hasMore,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'audit_logs');
  }
}
