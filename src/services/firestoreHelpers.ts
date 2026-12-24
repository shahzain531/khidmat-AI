import {
  documentId,
  limit,
  orderBy,
  startAfter,
  type QueryConstraint,
} from 'firebase/firestore';
import { FIELD_LIMITS, type AssistanceCategory, type KarachiDistrict, type PageCursor } from '../types/domain';

export function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, FIELD_LIMITS.idMax);
}

export function assertValidId(id: string, label = 'document ID'): string {
  if (!id || id.length > FIELD_LIMITS.idMax || !FIELD_LIMITS.idPattern.test(id)) {
    throw new Error(`Invalid ${label}: must be 1–128 alphanumeric, underscore, or hyphen characters.`);
  }
  return id;
}

export function generateEntityId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || 'ID';
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${cleanPrefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

export function trimBounded(value: string, max: number): string {
  return value.trim().slice(0, max);
}

export function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function isoFromTimestamp(value: unknown): string {
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

export function computeDuplicateFingerprint(params: {
  beneficiaryId: string;
  category: AssistanceCategory;
  district: KarachiDistrict;
  householdSize: number;
  title: string;
}): string {
  const normalizedTitle = params.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 24);
  const dayBucket = new Date().toISOString().slice(0, 10);
  const raw = `${params.beneficiaryId}|${params.category}|${params.district}|${params.householdSize}|${normalizedTitle}|${dayBucket}`;
  // Deterministic non-cryptographic FNV-1a hex fingerprint for duplicate detection queries
  let hash = 0x811c9dc5;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `FP-${params.category}-${(hash >>> 0).toString(16).padStart(8, '0')}`.slice(0, 128);
}

export function buildPaginationConstraints(params: {
  orderField: string;
  direction?: 'asc' | 'desc';
  pageSize?: number;
  cursor?: PageCursor | null;
}): QueryConstraint[] {
  const boundedSize = clampInt(params.pageSize ?? 20, 1, 50);
  const dir = params.direction ?? 'desc';
  const constraints: QueryConstraint[] = [
    orderBy(params.orderField, dir),
    orderBy(documentId(), dir),
  ];
  if (params.cursor) {
    constraints.push(startAfter(params.cursor.sortValue, params.cursor.docId));
  }
  // Fetch one extra document to detect whether another page exists
  constraints.push(limit(boundedSize + 1));
  return constraints;
}
