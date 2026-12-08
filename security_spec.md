# Security Specification & Threat Model (Ordzo)

## 1. Data Invariants
1. **Strict Restaurant Isolation**: A restaurant owner (`ownerId == request.auth.uid`) can only read private settings, list all orders/waiter calls/tables, and mutate categories, menu items, tables, or order statuses within their own `/restaurants/{restaurantId}` subtree.
2. **QR Table Token Verification**: An unauthenticated customer can only create a table session, add/remove group cart items, place an order, or call a waiter if they supply the exact `qrToken` stored on `/restaurants/{restaurantId}/tables/{tableId}`.
3. **Immutable Order Financial Integrity**: Once an order is created with `status: "new"`, nobody (not even the owner) may tamper with `items`, `subtotal`, `tax`, `total`, `priceDigest`, or `createdAt`. Owners/kitchen may only transition `status` and `updatedAt`.
4. **Terminal Order Locking**: Orders in terminal states (`served` or `rejected`) cannot be transitioned further by non-admin users.
5. **PII Isolation**: Owner email, phone, address, and UPI ID live exclusively in `/restaurants/{restaurantId}/private/settings`, inaccessible to customers or other restaurant owners.
6. **Temporal & Key Integrity**: Every document enforces exact `hasAll` + `hasOnly` key allowlists, bounded string lengths, regex-validated IDs, and `request.time` server timestamp equality.
7. **Public Discovery Isolation & Admin-Verified Trust**: Public `/publicProfiles/{restaurantId}` exposes only owner-curated business listing fields when `published == true && moderationStatus == 'approved'`. Owners cannot self-assign `isVerified`, `isFeatured`, `isSponsored`, or fake `ratingAvg`/`reviewCount`, and cannot post customer reviews on their own restaurants. Moderation reports in `/reviewReports` are write-only for users and readable/resolvable solely by Super Admin.

## 2. "Dirty Dozen" Adversarial Payloads
1. **Cross-Tenant Menu Tampering**: User B attempts to create a `menuItem` under User A's `restaurantId` -> `PERMISSION_DENIED`.
2. **Owner Hijack on Update**: User B attempts to overwrite `ownerId` on User A's `/restaurants/{restaurantId}` -> `PERMISSION_DENIED`.
3. **PII Scraping**: Unauthenticated diner or User B attempts `get` on `/restaurants/{restaurantId}/private/settings` -> `PERMISSION_DENIED`.
4. **Fake Table QR Spoofing**: Attacker attempts to create an `order` with a forged `tableToken` that does not match `tables/{tableId}.qrToken` -> `PERMISSION_DENIED`.
5. **Order Status Bypass on Create**: Attacker attempts to create an `order` directly with `status: "served"` instead of `"new"` -> `PERMISSION_DENIED`.
6. **Shadow Field Injection**: Attacker includes `{ isVerified: true, discount: 999 }` in a `menuItem`, `order`, or `publicProfile` write -> `PERMISSION_DENIED`.
7. **Post-Order Price Tampering**: User attempts to update `total` or `items` on an existing `order` -> `PERMISSION_DENIED`.
8. **Terminal State Reopening**: Owner attempts to update an order already marked `served` back to `new` -> `PERMISSION_DENIED`.
9. **ID Poisoning / Resource Exhaustion**: Attacker passes a 200-char or symbol-injected document ID (`../../etc/passwd`) -> `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: Client submits a backdated `createdAt` or `updatedAt` instead of `request.time` -> `PERMISSION_DENIED`.
11. **Unverified Email Spoof**: Unverified auth token (`email_verified: false`) attempts restaurant creation or admin action -> `PERMISSION_DENIED`.
12. **Self-Verification & Fake Review Injection**: Owner attempts to set `isVerified: true` on `publicProfiles` or submit a customer review on their own outlet -> `PERMISSION_DENIED`.
