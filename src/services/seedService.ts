import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { assertValidId } from './firestoreHelpers';
import { logAuditEvent } from './governanceService';

/**
 * Explicit, idempotent demo seed utility.
 * MUST ONLY be called from an explicit administrator UI action (never on mount or empty snapshot).
 * All seeded documents are clearly tagged with `isDemo: true` and use fictional Karachi data.
 */
export async function seedDemoEcosystemData(adminUid: string): Promise<{
  seeded: boolean;
  reason?: string;
  counts: { inventory: number; alerts: number; requests: number; predictions: number };
}> {
  const safeAdminUid = assertValidId(adminUid, 'admin UID');
  const sentinelRef = doc(db, 'community_alerts', 'DEMO-SEED-ALERT-1');

  try {
    const sentinel = await getDoc(sentinelRef);
    if (sentinel.exists()) {
      return {
        seeded: false,
        reason: 'Demo dataset has already been seeded for this database.',
        counts: { inventory: 0, alerts: 0, requests: 0, predictions: 0 },
      };
    }

    await setDoc(doc(db, 'community_alerts', 'DEMO-SEED-ALERT-1'), {
      authorId: safeAdminUid,
      title: 'Heatwave Drinking Water Camp — Korangi Crossing',
      message:
        'Demo advisory: Verified volunteers are distributing clean water and ORS packs near Korangi Sector 32 today from 10 AM to 5 PM.',
      district: 'Korangi',
      severity: 'warning',
      category: 'emergency',
      active: true,
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'community_alerts', 'DEMO-SEED-ALERT-2'), {
      authorId: safeAdminUid,
      title: 'Free Pediatric Clinic Drive — Lyari Block B',
      message:
        'Demo advisory: Partner medical team is hosting basic checkups and essential medicine pickup for registered households.',
      district: 'Lyari',
      severity: 'info',
      category: 'medicine',
      active: true,
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const soonDate = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await setDoc(doc(db, 'resource_inventory', 'DEMO-INV-KORANGI-FOOD'), {
      ownerId: safeAdminUid,
      orgName: 'Karachi Relief Hub (Demo)',
      name: 'Monthly Family Ration Pack',
      category: 'food',
      district: 'Korangi',
      quantity: 42,
      unit: 'packs',
      lowStockThreshold: 15,
      expiresAt: soonDate,
      batchCode: 'DEMO-KR-01',
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'resource_inventory', 'DEMO-INV-LYARI-MED'), {
      ownerId: safeAdminUid,
      orgName: 'Coastal Medical Aid (Demo)',
      name: 'ORS & Essential Fever Kit',
      category: 'medicine',
      district: 'Lyari',
      quantity: 12,
      unit: 'kits',
      lowStockThreshold: 20,
      expiresAt: soonDate,
      batchCode: 'DEMO-LY-04',
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'assistance_requests', 'DEMO-REQ-1001'), {
      beneficiaryId: safeAdminUid,
      beneficiaryLabel: 'Demo Household A.',
      category: 'food',
      title: 'Monthly kitchen ration support (Demo)',
      description: 'Fictional demonstration request for a 6-person household in Korangi requiring flour, lentils, and cooking oil.',
      district: 'Korangi',
      householdSize: 6,
      urgency: 'high',
      status: 'pending',
      humanVerified: false,
      duplicateFingerprint: 'DEMO-FP-1001',
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'demand_predictions', 'DEMO-PRD-KORANGI-FOOD'), {
      createdBy: safeAdminUid,
      district: 'Korangi',
      category: 'food',
      periodLabel: 'Week +1 (Demo)',
      predictedDemand: 68,
      confidence: 72,
      method: 'baseline_moving_average',
      modelVersion: 'baseline-v1.0',
      isDemo: true,
      createdAt: serverTimestamp(),
    });

    await logAuditEvent({
      actorId: safeAdminUid,
      actorRole: 'admin',
      action: 'seed_demo_data',
      targetCollection: 'multiple',
      targetId: 'DEMO-SEED-BATCH-1',
      summary: 'Seeded clearly labeled fictional demo records (isDemo: true) across alerts, inventory, requests, and predictions.',
    });

    return {
      seeded: true,
      counts: { inventory: 2, alerts: 2, requests: 1, predictions: 1 },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed_demo_data');
  }
}
