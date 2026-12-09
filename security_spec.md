# Security Specification — SV Gurukulam School & Result Portal

## 1. Data Invariants

1. **Verified Identity Gate**: Every read and write operation requires an authenticated Firebase Auth session with `request.auth.token.email_verified == true`.
2. **Ownership & Bootstrapped Super Admin Isolation**:
   - Bootstrapped Super Admin is strictly `arzaildc@gmail.com` with `email_verified == true`, plus UIDs explicitly registered in `/admins/{adminUid}`.
   - All school collections (`/school_settings`, `/classes`, `/students`, `/teachers`, `/examinations`, `/results`, `/attendance`, `/activity_logs`) enforce `ownerId == request.auth.uid` on creation and strict `isAdmin() || existing().ownerId == request.auth.uid` on reads, lists, updates, and deletes.
   - No blanket `isSignedIn()` reads or client-delegated list queries exist anywhere.
3. **Immutable Audit & Ownership Fields**: `ownerId` and `createdAt` can never be mutated after creation. `/activity_logs` documents are append-only (no client updates).
4. **Server Temporal Integrity**: `createdAt == request.time` on creation and `updatedAt == request.time` on update.
5. **Bounded Collections & Strict Schemas**:
   - Every string field enforces explicit `.size()` bounds matching `firebase-blueprint.json`.
   - Every document ID path variable enforces `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars) on single-document operations (`get`, `create`, `update`, `delete`).
   - Arrays are strictly bounded: `sections <= 10`, `defaultSubjects <= 25`, `subjects <= 25`, `entries <= 100`.
6. **Admin Registry Isolation**: Only verified Super Admins can read or modify `/admins/{adminUid}`; regular users cannot self-assign admin roles.
7. **Terminal State Locking**: Once an `Examination` reaches `status == 'Completed'`, non-admin updates are locked (`|| isAdmin()` escape hatch preserved).

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unverified Admin Email Spoof**: Request with `email: "arzaildc@gmail.com"` and `email_verified: false` reading `/students/stu_1`. Expected: `PERMISSION_DENIED`.
2. **Self-Assigned Admin Escalation**: Non-admin user creating `/admins/{theirUid}` to elevate privileges. Expected: `PERMISSION_DENIED`.
3. **Shadow Field Injection on Result Create**: Verified user creating `/results/res_1` with an extra ghost field `isVerified: true`. Expected: `PERMISSION_DENIED`.
4. **OwnerId Spoofing on Create**: Verified user `userA` creating `/students/stu_2` with `ownerId: "userB"`. Expected: `PERMISSION_DENIED`.
5. **Cross-Tenant PII Read**: Verified non-admin `userB` attempting `get` on `userA`'s `/students/stu_1` (contains phone/parent names). Expected: `PERMISSION_DENIED`.
6. **Blanket List Query Scraping**: Verified non-admin `userB` querying `/results` without matching `ownerId == userB`. Expected: `PERMISSION_DENIED`.
7. **Document ID Poisoning**: Creating `/results/bad$id!with*spaces...` or 200-char ID. Expected: `PERMISSION_DENIED`.
8. **Immutable Field Mutation**: Updating `/results/res_1` to change `ownerId` or `createdAt`. Expected: `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Creating `/results/res_1` with a backdated client timestamp instead of `request.time`. Expected: `PERMISSION_DENIED`.
10. **Value Poisoning on Allowed Update Key**: Updating `/results/res_1` setting `grade: "SUPER_A++"` (invalid enum) or `studentName` > 120 chars. Expected: `PERMISSION_DENIED`.
11. **Unbounded Array Resource Exhaustion**: Creating `/results/res_1` with 26 items in `subjects` array. Expected: `PERMISSION_DENIED`.
12. **Activity Log Tampering & Completed Exam Bypass**: Attempting to update an immutable `/activity_logs/log_1` doc, or a non-admin mutating an examination after `status == 'Completed'`. Expected: `PERMISSION_DENIED`.
