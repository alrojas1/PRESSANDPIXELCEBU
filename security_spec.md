# Firestore Security Specification — Press & Pixel Cebu

## 1. Data Invariants
1. **Master Gate**: No subcollection document under `/users/{userId}/private/{docId}`, `/users/{userId}/orders/{orderId}`, or `/users/{userId}/catalog/{itemId}` can be created or updated unless the parent `/users/{userId}` document exists.
2. **Ownership & Verified Identity**: Only an authenticated user with `request.auth.uid == userId` and `request.auth.token.email_verified == true` may write or read private user subcollections, PII (`customerName`, `customerContact`, `phone`, `email`), or orders.
3. **Path Variable Hardening**: Every single-document path variable (`userId`, `docId`, `orderId`, `itemId`) must match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.
4. **Temporal & Ownership Immutability**: `createdAt`, `ownerId`/`uid`, and `id` cannot be altered after creation; `createdAt == request.time` on create and `updatedAt == request.time` on update.
5. **Terminal State Locking**: Orders with `status == 'Cancelled'` cannot be modified by non-admin callers; studio admin override requires verified admin identity.
6. **Bounded Arrays & Strict Keys**: Every create checks exact required/allowed key sets (`hasAll` + `hasOnly`), and every update checks `affectedKeys().hasOnly(...)` along with the full `isValid*` validator. `lineItems` is capped at `<= 100` entries and verified as a list of maps.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/List**: `GET /users/user123/orders` when `request.auth == null`.
2. **Unverified Email Write**: `CREATE /users/user123/orders/ord-1` with `email_verified: false`.
3. **Cross-Tenant Spoofing (ownerId mismatch)**: User `attacker` creates `/users/victim/orders/ord-1` or creates `/users/attacker/orders/ord-1` with `ownerId: "victim"`.
4. **Shadow Field Injection ("Ghost Key")**: Adding `isAdmin: true` or `role: "superadmin"` to `/users/user123` or `/users/user123/orders/ord-1`.
5. **Orphan Subcollection Write**: Creating `/users/user123/orders/ord-1` when `/users/user123` does not exist.
6. **ID Poisoning**: Creating `/users/user123/orders/${'x'.repeat(200)}` or path traversal IDs (`bad.id/foo`).
7. **Timestamp Forgery**: Creating `/users/user123/orders/ord-1` with `createdAt` set to a past client timestamp instead of `request.time`.
8. **Immortal Field Mutation**: Updating `createdAt` or `ownerId` on an existing `OrderRecord`.
9. **Value Poisoning**: Setting `invoiceNumber` to a 5,000-character string or `dpPaidAmount: -100`.
10. **Array Element Type / Size Abuse**: Passing `lineItems: ["not-a-map"]` or an array with 101 elements.
11. **Terminal State Violation**: Updating a `Cancelled` order as a non-admin caller.
12. **Blanket List Query / Scraping**: Listing `/users` root collection (`list` is denied) or listing `/users/victim/orders`.
