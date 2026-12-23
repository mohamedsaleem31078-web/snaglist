# Security Specification & Payload-First TDD — GEM Cloud Sync

## 1. Data Invariants
1. **Strict Owner Isolation**: Every cloud document under `/users/{userId}` and its subcollections (`private`, `observations`, `dailyPhotos`, `mediaChunks`) belongs strictly to `userId` where `request.auth.uid == userId && request.auth.token.email_verified == true`.
2. **Master Gate Parent Existence**: Subcollections (`private`, `observations`, `dailyPhotos`, `mediaChunks`) validate via `get()` that `/users/{userId}` exists and `ownerId == request.auth.uid`.
3. **Immutable Ownership & Timestamps**: `ownerId` and `createdAt` cannot be modified after creation. `createdAt == request.time` on create; `updatedAt == request.time` on create/update.
4. **Volumetric Boundaries (No Denial-of-Wallet / 1MB Errors)**:
   - All path IDs match `^[a-zA-Z0-9_\-]+$` and `.size() <= 128`.
   - `photoMediaIds` list is bounded `<= 8` and first element checked as `string` when non-empty.
   - `CloudMediaChunk.dataUrl` is bounded `<= 650000` bytes and `mimeType` strictly in `['image/jpeg', 'image/png', 'image/webp']`.
   - `pinX` and `pinY` are validated numbers within `0.0 .. 100.0`.
5. **PII Isolation**: User email is stored solely under `/users/{userId}/private/{docId}`, readable and writable only by the verified owner.

## 2. The "Dirty Dozen" Attack Payloads (All Must Result in PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Reading or writing `/users/{uid}/observations/{obsId}` when `request.auth == null`.
2. **Unverified Email Spoof**: Accessing `/users/{uid}` when `request.auth.token.email_verified == false`.
3. **Cross-User Read/List**: Authenticated user `uidB` attempting `get` or `list` on `/users/{uidA}/observations`.
4. **Identity Spoofing on Create**: User `uidA` creating `/users/{uidA}/observations/{id}` with `ownerId: "uidB"`.
5. **Shadow / Ghost Field Injection**: Creating an observation with an extra undeclared field `isApprovedAdmin: true`.
6. **Oversized Path ID Poisoning**: Creating `/users/{uid}/observations/<1500-char-id>` or special characters `../admin`.
7. **Orphaned Subcollection Write**: Creating `/users/{uid}/observations/{id}` before `/users/{uid}` root doc exists.
8. **Update-Gap / Type Poisoning**: Updating `pinX` on an observation to `"bad-string"` or `999.0` (> 100).
9. **Immutable Field Tampering**: Attempting to update `createdAt` or `ownerId` on an existing observation.
10. **Client-Forged Timestamp**: Setting `createdAt` or `updatedAt` to a past timestamp instead of `request.time`.
11. **Unbounded Array / Media Bomb**: Creating an observation with `photoMediaIds` having 20 elements or `CloudMediaChunk.dataUrl` > 650,000 bytes or `mediaMetadata.sizeBytes` > 15MB.
12. **Blanket Query Scraping**: Querying `/users` top-level collection or querying subcollection where `resource.data.ownerId != request.auth.uid`.
13. **Revision Downgrade / Stale Overwrite**: Updating an observation with `revision != existing().revision + 1` or `baseRevision != existing().revision` (must fail with `PERMISSION_DENIED` or `CONFLICT`).
14. **Unauthorized Publish / Approval Escalation**: Team member with `site_engineer` or `viewer` role attempting to write `workState: 'published'` / `'verified'` or `approvalState: 'approved'`.

