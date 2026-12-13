# Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants
1. **User Profile Ownership & Role Immutability**: A user profile at `/users/{userId}` can only be read or modified by its owner (`request.auth.uid == userId`) or an admin. Users cannot self-assign `role: 'admin'` on creation or escalate `role` on update.
2. **Email Verification Gate**: All authenticated write operations require `request.auth.token.email_verified == true`.
3. **Watchlist, Notifications & Basket Isolation**: Subcollections under `/users/{userId}/...` can only be read, queried (`list`), created, updated, or deleted by `userId` (or admin), and incoming `userId` must strictly equal `userId` and `request.auth.uid`.
4. **Catalog Integrity**: Only verified admins can create, update, or delete `/products/{productId}`. Public list queries on `/products` only return `status == 'active'` documents unless requested by an admin.
5. **Review Integrity & Immutability**: Authenticated verified users can create `/reviews/{reviewId}` only with `userId == request.auth.uid`, valid rating (`1..5`), `status == 'published'`, and server timestamp `request.time`. Users cannot mutate `userId`, `productId`, or `createdAt` on update.
6. **Temporal Integrity & Path ID Hardening**: All document IDs match `^[a-zA-Z0-9_\-]+$` (size `<= 128`), all string fields enforce explicit `.size()` limits, and `createdAt` / `updatedAt` are validated against `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Assigned Admin Role (`users`)**: User creates `/users/uid1` with `{ role: "admin" }` -> `PERMISSION_DENIED`.
2. **Role Escalation Update (`users`)**: Customer updates `/users/uid1` changing `role` to `"admin"` -> `PERMISSION_DENIED`.
3. **Cross-User PII Read (`users`)**: User `uid1` reads `/users/uid2` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection (`watchlist`)**: User creates watchlist item with extra field `isAdminBypass: true` -> `PERMISSION_DENIED`.
5. **Identity Spoofing (`watchlist`)**: User `uid1` creates `/users/uid1/watchlist/item1` with `userId: "uid2"` -> `PERMISSION_DENIED`.
6. **ID Poisoning (`products`)**: Request writes to `/products/../../invalid..id` or >128 char ID -> `PERMISSION_DENIED`.
7. **Unverified Email Write (`reviews`)**: User with `email_verified: false` posts a review -> `PERMISSION_DENIED`.
8. **Admin Spoof via Unverified Email**: Token has `email: "nileshaditya321@gmail.com"` but `email_verified: false` -> `PERMISSION_DENIED`.
9. **Out-of-Bounds Rating (`reviews`)**: User creates review with `rating: 99` -> `PERMISSION_DENIED`.
10. **Immutable Timestamp Tampering (`watchlist`)**: User updates watchlist item while mutating `createdAt` -> `PERMISSION_DENIED`.
11. **Non-Admin Catalog Write (`products`)**: Standard customer attempts to create/delete `/products/prod1` -> `PERMISSION_DENIED`.
12. **Blanket List Query Scraping (`notifications`)**: User `uid1` attempts to list `/users/uid2/notifications` -> `PERMISSION_DENIED`.
