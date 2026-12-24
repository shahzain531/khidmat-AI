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
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AssistanceCategory,
  AssistanceRequest,
  KarachiDistrict,
  RequestStatus,
  ResourceItem,
  UrgencyLevel,
  UserProfile,
  UserRole,
} from '../types/khidmat';
import type {
  AuditLogRecord,
  CommunityAlertRecord,
  DonationRecord,
  DonationStatus,
  NotificationRecord,
  OrganizationRecord,
  VolunteerRecord,
} from '../types/domain';

export interface PublicDirectoryEntry {
  uid: string;
  displayName: string;
  role: UserRole;
  district: KarachiDistrict;
  organizationName?: string;
  verified: boolean;
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

function isoFromTimestamp(value: unknown): string {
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

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}`;
  try {
    const snap = await getDoc(doc(db, 'users', safeUid));
    if (!snap.exists()) return null;
    const data = snap.data() as DocumentData;
    return {
      uid: String(data.uid),
      displayName: String(data.displayName),
      email: String(data.email),
      role: data.role as UserRole,
      district: data.district as KarachiDistrict,
      phone: data.phone ? String(data.phone) : undefined,
      organizationName: data.organizationName ? String(data.organizationName) : undefined,
      verified: Boolean(data.verified),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createUserProfileRecord(params: {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  district: KarachiDistrict;
  phone?: string;
  organizationName?: string;
  isBootstrappedAdmin?: boolean;
}): Promise<UserProfile> {
  const safeUid = sanitizeId(params.uid);
  const assignedRole: UserRole = params.isBootstrappedAdmin
    ? 'admin'
    : params.role === 'admin'
      ? 'beneficiary'
      : params.role;

  const rawName = params.displayName.trim();
  const displayName = (rawName.length >= 2 ? rawName : 'Karachi Member').slice(0, 100);
  const email = params.email.trim().slice(0, 160);
  const phone = params.phone?.trim().slice(0, 24);
  const organizationName = params.organizationName?.trim().slice(0, 120);

  const userPayload: Record<string, unknown> = {
    uid: safeUid,
    displayName,
    email,
    role: assignedRole,
    district: params.district,
    verified: Boolean(params.isBootstrappedAdmin),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (phone) userPayload.phone = phone;
  if (organizationName) userPayload.organizationName = organizationName;

  const publicPayload: Record<string, unknown> = {
    uid: safeUid,
    displayName,
    role: assignedRole,
    district: params.district,
    verified: Boolean(params.isBootstrappedAdmin),
    updatedAt: serverTimestamp(),
  };
  if (organizationName) publicPayload.organizationName = organizationName;

  try {
    await setDoc(doc(db, 'users', safeUid), userPayload);
    await setDoc(doc(db, 'publicProfiles', safeUid), publicPayload);
    if (assignedRole === 'organization') {
      const orgName = (organizationName && organizationName.length >= 2
        ? organizationName
        : displayName
      ).slice(0, 120);
      const orgPayload: Record<string, unknown> = {
        uid: safeUid,
        name: orgName,
        primaryDistrict: params.district,
        districtsServed: [params.district],
        categories: ['food'],
        activeCapacity: 0,
        verified: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (phone) orgPayload.helpline = phone.slice(0, 32);
      await setDoc(doc(db, 'organizations', safeUid), orgPayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${safeUid}`);
  }

  return {
    uid: safeUid,
    displayName,
    email,
    role: assignedRole,
    district: params.district,
    phone,
    organizationName,
    verified: Boolean(params.isBootstrappedAdmin),
  };
}

export async function updateUserProfileDoc(
  profile: UserProfile,
  patch: {
    displayName: string;
    district: KarachiDistrict;
    phone?: string;
    organizationName?: string;
  },
): Promise<UserProfile> {
  const safeUid = sanitizeId(profile.uid);
  const displayName = patch.displayName.trim().slice(0, 100);
  if (displayName.length < 2) {
    throw new Error('Display name must be at least 2 characters.');
  }
  const phone = patch.phone?.trim().slice(0, 24);
  const organizationName = patch.organizationName?.trim().slice(0, 120);

  const userUpdate: Record<string, unknown> = {
    displayName,
    district: patch.district,
    updatedAt: serverTimestamp(),
  };
  if (phone !== undefined && phone.length > 0) userUpdate.phone = phone;
  if (organizationName !== undefined && organizationName.length > 0) {
    userUpdate.organizationName = organizationName;
  }

  const publicUpdate: Record<string, unknown> = {
    displayName,
    district: patch.district,
    updatedAt: serverTimestamp(),
  };
  if (organizationName !== undefined && organizationName.length > 0) {
    publicUpdate.organizationName = organizationName;
  }

  try {
    await updateDoc(doc(db, 'users', safeUid), userUpdate);
    await updateDoc(doc(db, 'publicProfiles', safeUid), publicUpdate);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${safeUid}`);
  }

  return {
    ...profile,
    displayName,
    district: patch.district,
    phone: phone || profile.phone,
    organizationName: organizationName || profile.organizationName,
  };
}

export async function listAllUsersForAdmin(): Promise<UserProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(100)));
    return snap.docs.map((d) => {
      const data = d.data() as DocumentData;
      return {
        uid: String(data.uid),
        displayName: String(data.displayName),
        email: String(data.email),
        role: data.role as UserRole,
        district: data.district as KarachiDistrict,
        phone: data.phone ? String(data.phone) : undefined,
        organizationName: data.organizationName ? String(data.organizationName) : undefined,
        verified: Boolean(data.verified),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function setOrganizationVerifiedDoc(params: {
  targetUid: string;
  verified: boolean;
  actor: UserProfile;
  targetName: string;
}): Promise<void> {
  const safeUid = sanitizeId(params.targetUid);
  try {
    await updateDoc(doc(db, 'users', safeUid), {
      verified: params.verified,
      updatedAt: serverTimestamp(),
    });
    const pubRef = doc(db, 'publicProfiles', safeUid);
    const pubSnap = await getDoc(pubRef);
    if (pubSnap.exists()) {
      await updateDoc(pubRef, {
        verified: params.verified,
        updatedAt: serverTimestamp(),
      });
    }
    const orgRef = doc(db, 'organizations', safeUid);
    const orgSnap = await getDoc(orgRef);
    if (orgSnap.exists()) {
      await updateDoc(orgRef, {
        verified: params.verified,
        updatedAt: serverTimestamp(),
      });
    }
    await logAuditEventDoc({
      actorId: params.actor.uid,
      actorRole: params.actor.role,
      action: params.verified ? 'verify_organization' : 'revoke_organization_verification',
      targetCollection: 'users',
      targetId: safeUid,
      summary: `${params.verified ? 'Verified' : 'Revoked verification for'} ${params.targetName}`.slice(0, 400),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${safeUid}`);
  }
}

export async function listOrganizationsForAdmin(): Promise<OrganizationRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'organizations'), limit(100)));
    return snap.docs.map((d) => {
      const data = d.data() as DocumentData;
      return {
        uid: String(data.uid),
        name: String(data.name),
        primaryDistrict: data.primaryDistrict as KarachiDistrict,
        districtsServed: Array.isArray(data.districtsServed)
          ? (data.districtsServed as KarachiDistrict[])
          : [],
        categories: Array.isArray(data.categories) ? (data.categories as AssistanceCategory[]) : [],
        helpline: data.helpline ? String(data.helpline) : undefined,
        activeCapacity: Number(data.activeCapacity ?? 0),
        verified: Boolean(data.verified),
        isDemo: data.isDemo ? true : undefined,
        createdAtIso: isoFromTimestamp(data.createdAt),
        updatedAtIso: isoFromTimestamp(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'organizations');
  }
}

export async function listPublicDirectoryByRole(
  targetRole: 'organization' | 'volunteer',
): Promise<PublicDirectoryEntry[]> {
  try {
    const q = query(
      collection(db, 'publicProfiles'),
      where('role', '==', targetRole),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as DocumentData;
      return {
        uid: String(data.uid),
        displayName: String(data.displayName),
        role: data.role as UserRole,
        district: data.district as KarachiDistrict,
        organizationName: data.organizationName ? String(data.organizationName) : undefined,
        verified: Boolean(data.verified),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'publicProfiles');
  }
}

export async function fetchVolunteerProfileDoc(uid: string): Promise<VolunteerRecord | null> {
  const safeUid = sanitizeId(uid);
  try {
    const snap = await getDoc(doc(db, 'volunteers', safeUid));
    if (!snap.exists()) return null;
    const data = snap.data() as DocumentData;
    return {
      uid: String(data.uid),
      displayName: String(data.displayName),
      district: data.district as KarachiDistrict,
      skills: Array.isArray(data.skills) ? data.skills.map(String) : [],
      availability: data.availability as VolunteerRecord['availability'],
      hasVehicle: Boolean(data.hasVehicle),
      completedTasksCount: Number(data.completedTasksCount ?? 0),
      verified: Boolean(data.verified),
      createdAtIso: isoFromTimestamp(data.createdAt),
      updatedAtIso: isoFromTimestamp(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `volunteers/${safeUid}`);
  }
}

export async function listVolunteerProfilesForDispatch(): Promise<VolunteerRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'volunteers'), limit(50)));
    return snap.docs.map((d) => {
      const data = d.data() as DocumentData;
      return {
        uid: String(data.uid),
        displayName: String(data.displayName),
        district: data.district as KarachiDistrict,
        skills: Array.isArray(data.skills) ? data.skills.map(String) : [],
        availability: data.availability as VolunteerRecord['availability'],
        hasVehicle: Boolean(data.hasVehicle),
        completedTasksCount: Number(data.completedTasksCount ?? 0),
        verified: Boolean(data.verified),
        createdAtIso: isoFromTimestamp(data.createdAt),
        updatedAtIso: isoFromTimestamp(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'volunteers');
  }
}

export function maskBeneficiaryLabel(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Resident';
  if (parts.length === 1) return parts[0].slice(0, 24);
  return `${parts[0].slice(0, 24)} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

function mapDocToRequest(id: string, data: DocumentData): AssistanceRequest {
  return {
    id,
    beneficiaryId: String(data.beneficiaryId),
    beneficiaryLabel: String(data.beneficiaryLabel),
    category: data.category as AssistanceCategory,
    title: String(data.title),
    description: String(data.description),
    district: data.district as KarachiDistrict,
    area: data.area ? String(data.area) : undefined,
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
    rejectionReason: data.rejectionReason ? String(data.rejectionReason) : undefined,
    createdAtIso: isoFromTimestamp(data.createdAt),
    updatedAtIso: isoFromTimestamp(data.updatedAt),
  };
}

export async function listScopedRequests(profile: UserProfile): Promise<AssistanceRequest[]> {
  try {
    if (profile.role === 'admin' || profile.role === 'organization') {
      const q = query(collection(db, 'requests'), limit(50));
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => mapDocToRequest(d.id, d.data()))
        .sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso));
    }

    if (profile.role === 'volunteer') {
      const [openSnap, mineSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'requests'),
            where('status', 'in', ['matched', 'in_progress']),
            limit(50),
          ),
        ),
        getDocs(
          query(
            collection(db, 'requests'),
            where('assignedVolunteerId', '==', profile.uid),
            limit(50),
          ),
        ),
      ]);
      const byId = new Map<string, AssistanceRequest>();
      openSnap.docs.forEach((d) => byId.set(d.id, mapDocToRequest(d.id, d.data())));
      mineSnap.docs.forEach((d) => byId.set(d.id, mapDocToRequest(d.id, d.data())));
      return Array.from(byId.values()).sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso));
    }

    const q = query(
      collection(db, 'requests'),
      where('beneficiaryId', '==', profile.uid),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDocToRequest(d.id, d.data()))
      .sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'requests');
  }
}

export async function createAssistanceRequestDoc(params: {
  profile: UserProfile;
  category: AssistanceCategory;
  title: string;
  description: string;
  district: KarachiDistrict;
  area?: string;
  householdSize: number;
  urgency: UrgencyLevel;
  aiTriageNote?: string;
}): Promise<AssistanceRequest> {
  const id = `KH-${Date.now().toString(36).toUpperCase()}`;
  const path = `requests/${id}`;
  const beneficiaryLabel = maskBeneficiaryLabel(params.profile.displayName);
  const title = params.title.trim().slice(0, 140);
  const description = params.description.trim().slice(0, 1200);
  const area = params.area?.trim().slice(0, 80);
  const householdSize = Math.min(20, Math.max(1, Math.round(params.householdSize)));

  const payload: Record<string, unknown> = {
    beneficiaryId: params.profile.uid,
    beneficiaryLabel,
    category: params.category,
    title,
    description,
    district: params.district,
    householdSize,
    urgency: params.urgency,
    status: 'pending',
    humanVerified: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (area) payload.area = area;
  if (params.aiTriageNote?.trim()) {
    payload.aiTriageNote = params.aiTriageNote.trim().slice(0, 400);
  }

  try {
    await setDoc(doc(db, 'requests', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  const nowIso = new Date().toISOString();
  return {
    id,
    beneficiaryId: params.profile.uid,
    beneficiaryLabel,
    category: params.category,
    title,
    description,
    district: params.district,
    area: area || undefined,
    householdSize,
    urgency: params.urgency,
    status: 'pending',
    humanVerified: false,
    aiTriageNote: params.aiTriageNote?.trim().slice(0, 400),
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
}

export async function editBeneficiaryRequestDoc(
  requestId: string,
  patch: {
    title: string;
    description: string;
    district: KarachiDistrict;
    area?: string;
    householdSize: number;
    urgency: UrgencyLevel;
  },
): Promise<void> {
  const safeId = sanitizeId(requestId);
  const cleanPatch: Record<string, unknown> = {
    title: patch.title.trim().slice(0, 140),
    description: patch.description.trim().slice(0, 1200),
    district: patch.district,
    householdSize: Math.min(20, Math.max(1, Math.round(patch.householdSize))),
    urgency: patch.urgency,
    status: 'pending',
    updatedAt: serverTimestamp(),
  };
  if (patch.area !== undefined) {
    cleanPatch.area = patch.area.trim().slice(0, 80);
  }
  try {
    await updateDoc(doc(db, 'requests', safeId), cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `requests/${safeId}`);
  }
}

export async function cancelBeneficiaryRequestDoc(requestId: string): Promise<void> {
  const safeId = sanitizeId(requestId);
  try {
    await updateDoc(doc(db, 'requests', safeId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `requests/${safeId}`);
  }
}

export async function updateAssistanceRequestDoc(
  requestId: string,
  patch: Partial<
    Pick<
      AssistanceRequest,
      | 'status'
      | 'matchedOrgId'
      | 'matchedOrgName'
      | 'assignedVolunteerId'
      | 'assignedVolunteerLabel'
      | 'humanVerified'
      | 'rejectionReason'
    >
  >,
): Promise<void> {
  const safeId = sanitizeId(requestId);
  const path = `requests/${safeId}`;
  const cleanPatch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.status !== undefined) cleanPatch.status = patch.status;
  if (patch.matchedOrgId !== undefined) cleanPatch.matchedOrgId = patch.matchedOrgId.slice(0, 128);
  if (patch.matchedOrgName !== undefined) cleanPatch.matchedOrgName = patch.matchedOrgName.slice(0, 120);
  if (patch.assignedVolunteerId !== undefined)
    cleanPatch.assignedVolunteerId = patch.assignedVolunteerId.slice(0, 128);
  if (patch.assignedVolunteerLabel !== undefined)
    cleanPatch.assignedVolunteerLabel = patch.assignedVolunteerLabel.slice(0, 80);
  if (patch.humanVerified !== undefined) cleanPatch.humanVerified = patch.humanVerified;
  if (patch.rejectionReason !== undefined)
    cleanPatch.rejectionReason = patch.rejectionReason.trim().slice(0, 400);

  try {
    await updateDoc(doc(db, 'requests', safeId), cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listResourcesDoc(profile: UserProfile): Promise<ResourceItem[]> {
  try {
    const q =
      profile.role === 'admin' || profile.role === 'organization'
        ? query(collection(db, 'resources'), limit(50))
        : query(collection(db, 'resources'), where('ownerId', '==', profile.uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as DocumentData;
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        orgName: String(data.orgName),
        name: String(data.name),
        category: data.category as AssistanceCategory,
        district: data.district as KarachiDistrict,
        quantity: Number(data.quantity),
        unit: String(data.unit),
        lowStockThreshold: Number(data.lowStockThreshold),
        expiresAt: data.expiresAt ? String(data.expiresAt) : undefined,
        batchCode: data.batchCode ? String(data.batchCode) : undefined,
        updatedAtIso: isoFromTimestamp(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'resources');
  }
}

export async function createResourceDoc(params: {
  profile: UserProfile;
  name: string;
  category: AssistanceCategory;
  district: KarachiDistrict;
  quantity: number;
  unit: string;
  lowStockThreshold: number;
  expiresAt?: string;
  batchCode?: string;
}): Promise<ResourceItem> {
  const id = `RES-${Date.now().toString(36).toUpperCase()}`;
  const orgName = (params.profile.organizationName || params.profile.displayName).slice(0, 120);
  const name = params.name.trim().slice(0, 120);
  const unit = params.unit.trim().slice(0, 40);
  const quantity = Math.max(0, Math.min(1000000, Math.round(params.quantity)));
  const lowStockThreshold = Math.max(0, Math.min(100000, Math.round(params.lowStockThreshold)));
  const expiresAt = params.expiresAt?.trim().slice(0, 40);
  const batchCode = params.batchCode?.trim().slice(0, 64);

  const payload: Record<string, unknown> = {
    ownerId: params.profile.uid,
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
  if (expiresAt) payload.expiresAt = expiresAt;
  if (batchCode) payload.batchCode = batchCode;

  try {
    await setDoc(doc(db, 'resources', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `resources/${id}`);
  }

  return {
    id,
    ownerId: params.profile.uid,
    orgName,
    name,
    category: params.category,
    district: params.district,
    quantity,
    unit,
    lowStockThreshold,
    expiresAt: expiresAt || undefined,
    batchCode: batchCode || undefined,
    updatedAtIso: new Date().toISOString(),
  };
}

export async function updateResourceQuantityDoc(
  resourceId: string,
  quantity: number,
): Promise<void> {
  const safeId = sanitizeId(resourceId);
  const bounded = Math.max(0, Math.min(1000000, Math.round(quantity)));
  try {
    await updateDoc(doc(db, 'resources', safeId), {
      quantity: bounded,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `resources/${safeId}`);
  }
}

export async function listUserNotificationsDoc(uid: string): Promise<NotificationRecord[]> {
  const safeUid = sanitizeId(uid);
  try {
    const snap = await getDocs(
      query(collection(db, 'notifications'), where('recipientId', '==', safeUid), limit(30)),
    );
    return snap.docs
      .map((d) => {
        const data = d.data() as DocumentData;
        return {
          id: d.id,
          recipientId: String(data.recipientId),
          title: String(data.title),
          body: String(data.body),
          type: data.type as NotificationRecord['type'],
          read: Boolean(data.read),
          relatedEntityId: data.relatedEntityId ? String(data.relatedEntityId) : undefined,
          createdAtIso: isoFromTimestamp(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'notifications');
  }
}

export async function sendNotificationDoc(params: {
  recipientId: string;
  title: string;
  body: string;
  type: NotificationRecord['type'];
  relatedEntityId?: string;
}): Promise<NotificationRecord> {
  const id = `NTF-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const recipientId = sanitizeId(params.recipientId);
  const title = params.title.trim().slice(0, 120);
  const body = params.body.trim().slice(0, 400);
  const payload: Record<string, unknown> = {
    recipientId,
    title,
    body,
    type: params.type,
    read: false,
    createdAt: serverTimestamp(),
  };
  if (params.relatedEntityId) {
    payload.relatedEntityId = sanitizeId(params.relatedEntityId);
  }
  try {
    await setDoc(doc(db, 'notifications', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `notifications/${id}`);
  }
  return {
    id,
    recipientId,
    title,
    body,
    type: params.type,
    read: false,
    relatedEntityId: params.relatedEntityId,
    createdAtIso: new Date().toISOString(),
  };
}

export async function markNotificationReadDoc(notificationId: string): Promise<void> {
  const safeId = sanitizeId(notificationId);
  try {
    await updateDoc(doc(db, 'notifications', safeId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${safeId}`);
  }
}

export async function listCommunityAlertsDoc(isAdmin: boolean): Promise<CommunityAlertRecord[]> {
  try {
    const q = isAdmin
      ? query(collection(db, 'community_alerts'), limit(40))
      : query(collection(db, 'community_alerts'), where('active', '==', true), limit(40));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as DocumentData;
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
      })
      .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'community_alerts');
  }
}

export async function publishCommunityAlertDoc(params: {
  authorId: string;
  title: string;
  message: string;
  district: KarachiDistrict | 'All';
  severity: 'info' | 'warning' | 'urgent';
  category: AssistanceCategory;
}): Promise<CommunityAlertRecord> {
  const id = `ALT-${Date.now().toString(36).toUpperCase()}`;
  const title = params.title.trim().slice(0, 140);
  const message = params.message.trim().slice(0, 800);
  try {
    await setDoc(doc(db, 'community_alerts', id), {
      authorId: sanitizeId(params.authorId),
      title,
      message,
      district: params.district,
      severity: params.severity,
      category: params.category,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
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
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
}

export async function toggleCommunityAlertDoc(alertId: string, active: boolean): Promise<void> {
  const safeId = sanitizeId(alertId);
  try {
    await updateDoc(doc(db, 'community_alerts', safeId), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `community_alerts/${safeId}`);
  }
}

export async function listDonationsForProfile(profile: UserProfile): Promise<DonationRecord[]> {
  try {
    const q =
      profile.role === 'admin'
        ? query(collection(db, 'donations'), limit(50))
        : profile.role === 'organization'
          ? query(collection(db, 'donations'), where('orgId', '==', profile.uid), limit(50))
          : query(collection(db, 'donations'), where('donorId', '==', profile.uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as DocumentData;
        return {
          id: d.id,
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
      })
      .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'donations');
  }
}

export async function createDonationRecordDoc(params: {
  donorId: string;
  donorLabel: string;
  orgId: string;
  type: 'monetary' | 'in_kind';
  category: AssistanceCategory;
  district: KarachiDistrict;
  amountPkr: number;
  itemDescription?: string;
}): Promise<DonationRecord> {
  const id = `DON-${Date.now().toString(36).toUpperCase()}`;
  const amountPkr = Math.max(0, Math.min(100000000, Math.round(params.amountPkr)));
  const donorLabel = params.donorLabel.trim().slice(0, 100) || 'Community Supporter';
  const payload: Record<string, unknown> = {
    donorId: sanitizeId(params.donorId),
    donorLabel,
    orgId: sanitizeId(params.orgId),
    type: params.type,
    category: params.category,
    district: params.district,
    amountPkr,
    status: 'pledged',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.itemDescription?.trim()) {
    payload.itemDescription = params.itemDescription.trim().slice(0, 240);
  }
  try {
    await setDoc(doc(db, 'donations', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `donations/${id}`);
  }
  const nowIso = new Date().toISOString();
  return {
    id,
    donorId: params.donorId,
    donorLabel,
    orgId: params.orgId,
    type: params.type,
    category: params.category,
    district: params.district,
    amountPkr,
    itemDescription: params.itemDescription?.trim().slice(0, 240),
    status: 'pledged',
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
}

export async function updateDonationStatusDoc(
  donationId: string,
  status: DonationStatus,
): Promise<void> {
  const safeId = sanitizeId(donationId);
  try {
    await updateDoc(doc(db, 'donations', safeId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `donations/${safeId}`);
  }
}

export async function logAuditEventDoc(params: {
  actorId: string;
  actorRole: UserRole;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
}): Promise<AuditLogRecord> {
  const id = `AUD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const action = params.action.trim().slice(0, 80);
  const targetCollection = params.targetCollection.trim().slice(0, 64);
  const targetId = params.targetId.trim().slice(0, 128);
  const summary = params.summary.trim().slice(0, 400);
  try {
    await setDoc(doc(db, 'audit_logs', id), {
      actorId: sanitizeId(params.actorId),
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

export async function listAuditLogsDoc(): Promise<AuditLogRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'audit_logs'), limit(50)));
    return snap.docs
      .map((d) => {
        const data = d.data() as DocumentData;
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
      })
      .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'audit_logs');
  }
}
