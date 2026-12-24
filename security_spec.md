# Khidmat AI Security Specification (17-Collection Production Architecture)

## 1. Data Invariants
1. **Default Deny**: Unmatched Firestore paths deny all reads and writes.
2. **PII Isolation**: Email, phone, and vulnerability notes live strictly in `users/{uid}` and `beneficiaries/{uid}` (readable only by owner, admin, or authorized organization caseworker for intake records; never public list).
3. **No Self-Assigned Privilege**: Users creating `users/{uid}` or `publicProfiles/{uid}` cannot assign `role: 'admin'` or `verified: true` unless verified as the bootstrapped coordinator email (`email_verified == true`) or listed in `/admins/{uid}`.
4. **Human-in-the-Loop Guarantee**: `assistance_requests` and `requests` MUST be created with `status == 'pending'` and `humanVerified == false`. `application_reviews` MUST enforce `humanReviewed == true` and has no auto-reject decision enum.
5. **Append-Only Integrity**: `audit_logs` and `donation_transactions` prohibit `update` and `delete` for all non-admin clients (even admin cannot silently mutate `audit_logs`).
6. **Terminal State Locking**: Once an `assistance_requests` or `requests` record reaches `completed`, only an admin can amend it.
7. **Server Timestamps**: All `createdAt` and `updatedAt` fields must match `request.time`.
8. **Demo Data Segregation**: Demonstration records carry `isDemo: true` and are never seeded automatically on mount.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. Beneficiary creates `users/{uid}` with `role: "admin"` and `verified: true`.
2. Unverified email account (`email_verified: false`) writes to `assistance_requests` using admin email.
3. Beneficiary reads another user's `users/{otherId}` or lists `users`.
4. Beneficiary updates `assistance_requests/{id}` to set `humanVerified: true` or `status: "completed"`.
5. Volunteer reads another volunteer's private `notifications/{id}`.
6. Organization edits `audit_logs/{id}` to erase an action record.
7. Client injects undeclared shadow field `bypassReview: true` on `assistance_requests`.
8. Client injects oversized 1.5KB document ID containing spaces or slashes (`isValidId`).
9. Non-admin client deletes `donation_transactions/{id}`.
10. Beneficiary lists `beneficiaries` collection across other households.
11. Volunteer writes `community_alerts/{id}` or `demand_predictions/{id}`.
12. Unauthenticated client lists `assistance_requests`, `resource_inventory`, or `donations`.
