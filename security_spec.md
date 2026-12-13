# Security Specification & Payload-First TDD

## 1. Data Invariants

1. **Store Ownership & Verified Identity**: Every `/stores/{storeId}` document and every subcollection under it (`/settings`, `/customers`, `/purchases`, `/medicines`, `/batches`, `/orders`, `/prescriptions`) can only be read or written by the authenticated, email-verified user whose `request.auth.uid == storeId` and `data.ownerUid == request.auth.uid` / `data.storeId == storeId`.
2. **Master Gate Relational Integrity**: Subcollection documents cannot be created unless the parent `/stores/{storeId}` exists (`exists(...) || existsAfter(...)`). Additionally:
   - A `Purchase` or `Order` cannot be created unless the referenced `customerId` exists under `/stores/{storeId}/customers/{customerId}`.
   - A `Batch` cannot be created unless the referenced `medicineId` exists under `/stores/{storeId}/medicines/{medicineId}`.
   - An `Order` referencing a `prescriptionFileId` cannot be created unless that prescription exists under `/stores/{storeId}/prescriptions/{prescriptionFileId}`.
   - A `Purchase` cannot be transitioned to `reminderStatus == 'reminded'` unless the customer's `reminderConsent == true`.
3. **Immutable Fields**: `ownerUid`, `storeId`, `customerId`, `medicineId`, and `createdAt` cannot be modified after creation.
4. **Temporal Integrity**: `createdAt` must equal `request.time` on creation; `updatedAt` must equal `request.time` on creation and every update.
5. **Terminal State Locking**:
   - `Order.status` is locked once it reaches `'delivered'` or `'cancelled'`, and transitions must follow `new -> confirmed|cancelled`, `confirmed -> ready|cancelled`, `ready -> delivered|cancelled`.
   - `Batch.status` is locked once it reaches `'returned'` or `'discarded'`, and transitions must follow `active -> return_to_distributor|discarded`, `return_to_distributor -> returned|discarded`.
   - `Purchase.reminderStatus` is locked once `'purchased'`, and transitions must follow `due -> reminded|purchased`, `reminded -> purchased`.
6. **Strict Schema & Bounds**: Every write validates required + allowed keys (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update), strict types, bounded string lengths, bounded integer/number ranges, regex validation for dates/phones/IDs, and bounded array checks on `Order.items`.

## 2. The "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)

1. **Unauthenticated Store Read/Write**: Read or write `/stores/userA` with `auth = null`.
2. **Unverified Email Spoof**: Create `/stores/userA` with `auth = { uid: 'userA', token: { email: 'a@b.com', email_verified: false } }`.
3. **Cross-Tenant Store Impersonation**: User `userB` writes `/stores/userA/customers/cust1` with `{ storeId: 'userA', ... }`.
4. **Shadow Ghost Field Injection**: Create `/stores/userA/customers/cust1` with valid fields plus `{ isAdmin: true }`.
5. **Path Poisoning (Oversized/Invalid ID)**: Create `/stores/userA/customers/${'x'.repeat(200)}` or `bad/id$`.
6. **Client Timestamp Forgery**: Create `/stores/userA/customers/cust1` with `createdAt: Timestamp(2020-01-01)`.
7. **Immutable Owner/Parent Tampering**: Update `/stores/userA/purchases/p1` changing `customerId` or `createdAt`.
8. **Orphaned Purchase Creation**: Create `/stores/userA/purchases/p1` referencing nonexistent `customerId: 'missing_cust'`.
9. **Consent Bypass on Refill Reminder**: Update `/stores/userA/purchases/p1` to `reminderStatus: 'reminded'` when customer has `reminderConsent: false`.
10. **Order Terminal State Bypass**: Update `/stores/userA/orders/ord1` from `status: 'delivered'` back to `'new'`.
11. **Order Items Array Poisoning**: Create `/stores/userA/orders/ord1` with `items: [{ medicineName: 123, quantity: -5 }]` or `items: []` or `items.length > 50`.
12. **Blanket List Query Cross-Tenant**: User `userB` executes `list` on `/stores/userA/customers` or `/stores/userA/prescriptions`.

<!-- Medical Reminder — Firebase Edition (v2.0.0) -->
