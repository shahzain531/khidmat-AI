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
  FIELD_LIMITS,
  type AssistanceCategory,
  type BeneficiaryRecord,
  type KarachiDistrict,
  type OrganizationRecord,
  type UserProfileRecord,
  type UserRole,
  type VolunteerRecord,
} from '../types/domain';
import { assertValidId, clampInt, isoFromTimestamp, trimBounded } from './firestoreHelpers';

function mapUser(data: DocumentData): UserProfileRecord {
  return {
    uid: String(data.uid),
    displayName: String(data.displayName),
    email: String(data.email),
    role: data.role as UserRole,
    district: data.district as KarachiDistrict,
    phone: data.phone ? String(data.phone) : undefined,
    organizationName: data.organizationName ? String(data.organizationName) : undefined,
    verified: Boolean(data.verified),
    isDemo: data.isDemo ? true : undefined,
    createdAtIso: isoFromTimestamp(data.createdAt),
    updatedAtIso: isoFromTimestamp(data.updatedAt),
  };
}

export async function getUserProfile(uid: string): Promise<UserProfileRecord | null> {
  const safeUid = assertValidId(uid, 'user UID');
  try {
    const snap = await getDoc(doc(db, 'users', safeUid));
    return snap.exists() ? mapUser(snap.data()) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${safeUid}`);
  }
}

export async function upsertBeneficiaryRecord(params: {
  uid: string;
  maskedLabel: string;
  district: KarachiDistrict;
  householdSize: number;
  preferredLanguage: 'en' | 'ur' | 'roman_ur';
  vulnerabilityNote?: string;
  isDemo?: boolean;
}): Promise<BeneficiaryRecord> {
  const safeUid = assertValidId(params.uid, 'beneficiary UID');
  const maskedLabel = trimBounded(params.maskedLabel, FIELD_LIMITS.maskedLabel.max);
  const householdSize = clampInt(
    params.householdSize,
    FIELD_LIMITS.householdMin,
    FIELD_LIMITS.householdMax,
  );
  const vulnerabilityNote = params.vulnerabilityNote
    ? trimBounded(params.vulnerabilityNote, FIELD_LIMITS.noteMax)
    : undefined;

  const ref = doc(db, 'beneficiaries', safeUid);
  const existing = await getDoc(ref);

  try {
    if (!existing.exists()) {
      const payload: Record<string, unknown> = {
        uid: safeUid,
        maskedLabel,
        district: params.district,
        householdSize,
        preferredLanguage: params.preferredLanguage,
        caseVerified: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (vulnerabilityNote) payload.vulnerabilityNote = vulnerabilityNote;
      if (params.isDemo) payload.isDemo = true;
      await setDoc(ref, payload);
    } else {
      const patch: Record<string, unknown> = {
        maskedLabel,
        district: params.district,
        householdSize,
        preferredLanguage: params.preferredLanguage,
        updatedAt: serverTimestamp(),
      };
      if (vulnerabilityNote !== undefined) patch.vulnerabilityNote = vulnerabilityNote;
      await updateDoc(ref, patch);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `beneficiaries/${safeUid}`);
  }

  const nowIso = new Date().toISOString();
  return {
    uid: safeUid,
    maskedLabel,
    district: params.district,
    householdSize,
    preferredLanguage: params.preferredLanguage,
    vulnerabilityNote,
    caseVerified: existing.exists() ? Boolean(existing.data().caseVerified) : false,
    isDemo: params.isDemo,
    createdAtIso: existing.exists() ? isoFromTimestamp(existing.data().createdAt) : nowIso,
    updatedAtIso: nowIso,
  };
}

export async function upsertVolunteerProfile(params: {
  uid: string;
  displayName: string;
  district: KarachiDistrict;
  skills: string[];
  availability: 'available' | 'busy' | 'offline';
  hasVehicle: boolean;
  isDemo?: boolean;
}): Promise<VolunteerRecord> {
  const safeUid = assertValidId(params.uid, 'volunteer UID');
  const displayName = trimBounded(params.displayName, FIELD_LIMITS.displayName.max);
  const skills = params.skills
    .map((s) => trimBounded(s, 60))
    .filter(Boolean)
    .slice(0, FIELD_LIMITS.skillsMax);

  const ref = doc(db, 'volunteers', safeUid);
  const existing = await getDoc(ref);

  try {
    if (!existing.exists()) {
      const payload: Record<string, unknown> = {
        uid: safeUid,
        displayName,
        district: params.district,
        skills,
        availability: params.availability,
        hasVehicle: params.hasVehicle,
        completedTasksCount: 0,
        verified: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (params.isDemo) payload.isDemo = true;
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, {
        displayName,
        district: params.district,
        skills,
        availability: params.availability,
        hasVehicle: params.hasVehicle,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `volunteers/${safeUid}`);
  }

  const nowIso = new Date().toISOString();
  return {
    uid: safeUid,
    displayName,
    district: params.district,
    skills,
    availability: params.availability,
    hasVehicle: params.hasVehicle,
    completedTasksCount: existing.exists() ? Number(existing.data().completedTasksCount ?? 0) : 0,
    verified: existing.exists() ? Boolean(existing.data().verified) : false,
    isDemo: params.isDemo,
    createdAtIso: existing.exists() ? isoFromTimestamp(existing.data().createdAt) : nowIso,
    updatedAtIso: nowIso,
  };
}

export async function listAvailableVolunteers(
  district?: KarachiDistrict,
  maxCount = 30,
): Promise<VolunteerRecord[]> {
  try {
    const constraints = district
      ? [
          where('availability', '==', 'available'),
          where('district', '==', district),
          limit(clampInt(maxCount, 1, 50)),
        ]
      : [where('availability', '==', 'available'), limit(clampInt(maxCount, 1, 50))];
    const snap = await getDocs(query(collection(db, 'volunteers'), ...constraints));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid),
        displayName: String(data.displayName),
        district: data.district as KarachiDistrict,
        skills: Array.isArray(data.skills) ? data.skills.map(String) : [],
        availability: data.availability as VolunteerRecord['availability'],
        hasVehicle: Boolean(data.hasVehicle),
        completedTasksCount: Number(data.completedTasksCount ?? 0),
        verified: Boolean(data.verified),
        isDemo: data.isDemo ? true : undefined,
        createdAtIso: isoFromTimestamp(data.createdAt),
        updatedAtIso: isoFromTimestamp(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'volunteers');
  }
}

export async function upsertOrganizationProfile(params: {
  uid: string;
  name: string;
  primaryDistrict: KarachiDistrict;
  districtsServed: KarachiDistrict[];
  categories: AssistanceCategory[];
  helpline?: string;
  activeCapacity: number;
  isDemo?: boolean;
}): Promise<OrganizationRecord> {
  const safeUid = assertValidId(params.uid, 'organization UID');
  const name = trimBounded(params.name, FIELD_LIMITS.orgName.max);
  const districtsServed = Array.from(new Set(params.districtsServed)).slice(0, 8);
  const categories = Array.from(new Set(params.categories)).slice(0, 6);
  const helpline = params.helpline ? trimBounded(params.helpline, FIELD_LIMITS.helplineMax) : undefined;
  const activeCapacity = clampInt(params.activeCapacity, 0, FIELD_LIMITS.lowStockMax);

  const ref = doc(db, 'organizations', safeUid);
  const existing = await getDoc(ref);

  try {
    if (!existing.exists()) {
      const payload: Record<string, unknown> = {
        uid: safeUid,
        name,
        primaryDistrict: params.primaryDistrict,
        districtsServed,
        categories,
        activeCapacity,
        verified: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (helpline) payload.helpline = helpline;
      if (params.isDemo) payload.isDemo = true;
      await setDoc(ref, payload);
    } else {
      const patch: Record<string, unknown> = {
        name,
        primaryDistrict: params.primaryDistrict,
        districtsServed,
        categories,
        activeCapacity,
        updatedAt: serverTimestamp(),
      };
      if (helpline !== undefined) patch.helpline = helpline;
      await updateDoc(ref, patch);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `organizations/${safeUid}`);
  }

  const nowIso = new Date().toISOString();
  return {
    uid: safeUid,
    name,
    primaryDistrict: params.primaryDistrict,
    districtsServed,
    categories,
    helpline,
    activeCapacity,
    verified: existing.exists() ? Boolean(existing.data().verified) : false,
    isDemo: params.isDemo,
    createdAtIso: existing.exists() ? isoFromTimestamp(existing.data().createdAt) : nowIso,
    updatedAtIso: nowIso,
  };
}

export async function listVerifiedOrganizations(maxCount = 40): Promise<OrganizationRecord[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'organizations'),
        where('verified', '==', true),
        limit(clampInt(maxCount, 1, 50)),
      ),
    );
    return snap.docs.map((d) => {
      const data = d.data();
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
