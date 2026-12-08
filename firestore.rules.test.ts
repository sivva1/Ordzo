/**
 * Security Rule Verification Matrix for TableMint (Dirty Dozen Adversarial Payloads)
 * Maps each adversarial payload to the Firestore Security Rule guard that rejects it.
 */

export interface AdversarialTestCase {
  id: string;
  title: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  payload: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
  enforcingRule: string;
}

export const DIRTY_DOZEN_CASES: AdversarialTestCase[] = [
  {
    id: 'DD-01',
    title: 'Cross-Tenant Menu Tampering',
    collectionPath: '/restaurants/rest_owner_a/menuItems/item_evil',
    operation: 'create',
    payload: { restaurantId: 'rest_owner_a', name: 'Free Biryani', price: 1 },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'isRestaurantOwner(restaurantId) checks parent restaurant ownerId == request.auth.uid',
  },
  {
    id: 'DD-02',
    title: 'Restaurant Owner Hijack on Update',
    collectionPath: '/restaurants/rest_owner_a',
    operation: 'update',
    payload: { ownerId: 'attacker_uid' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'incoming().ownerId == existing().ownerId && affectedKeys().hasOnly(...)',
  },
  {
    id: 'DD-03',
    title: 'PII Settings Scraping',
    collectionPath: '/restaurants/rest_owner_a/private/settings',
    operation: 'get',
    payload: {},
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'allow read: if isRestaurantOwner(restaurantId) || isAdmin()',
  },
  {
    id: 'DD-04',
    title: 'Forged Table QR Token on Order Create',
    collectionPath: '/restaurants/rest_owner_a/orders/ord_forged',
    operation: 'create',
    payload: { tableId: 'tbl_1', tableToken: 'forged_token_1234', status: 'new' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'hasValidTableToken(restaurantId, incoming().tableId, incoming().tableToken)',
  },
  {
    id: 'DD-05',
    title: 'Order Status Bypass on Create',
    collectionPath: '/restaurants/rest_owner_a/orders/ord_bypass',
    operation: 'create',
    payload: { status: 'served' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: "incoming().status == 'new'",
  },
  {
    id: 'DD-06',
    title: 'Shadow Ghost Field Injection',
    collectionPath: '/restaurants/rest_owner_a/orders/ord_shadow',
    operation: 'create',
    payload: { status: 'new', isComp: true, overridePrice: 0 },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'data.keys().hasAll([...]) && data.keys().hasOnly([...])',
  },
  {
    id: 'DD-07',
    title: 'Post-Order Price Tampering',
    collectionPath: '/restaurants/rest_owner_a/orders/ord_1',
    operation: 'update',
    payload: { total: 1, subtotal: 1 },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: "affectedKeys().hasOnly(['status', 'updatedAt'])",
  },
  {
    id: 'DD-08',
    title: 'Terminal State Reopening',
    collectionPath: '/restaurants/rest_owner_a/orders/ord_served',
    operation: 'update',
    payload: { status: 'new' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: "existing().status != 'served' && existing().status != 'rejected'",
  },
  {
    id: 'DD-09',
    title: 'Document ID Poisoning',
    collectionPath: '/restaurants/' + 'x'.repeat(200),
    operation: 'create',
    payload: { name: 'Poison' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: "isValidId(restaurantId) enforces <= 128 chars and ^[a-zA-Z0-9_\\-]+$",
  },
  {
    id: 'DD-10',
    title: 'Backdated Client Timestamp Forgery',
    collectionPath: '/restaurants/rest_owner_a/categories/cat_1',
    operation: 'create',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'incoming().createdAt == request.time && incoming().updatedAt == request.time',
  },
  {
    id: 'DD-11',
    title: 'Unverified Email Spoofing',
    collectionPath: '/restaurants/rest_new',
    operation: 'create',
    payload: { ownerId: 'unverified_uid' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'isVerifiedUser() enforces request.auth.token.email_verified == true',
  },
  {
    id: 'DD-12',
    title: 'Unauthorized Order Collection Scraping',
    collectionPath: '/restaurants/rest_owner_a/orders',
    operation: 'list',
    payload: {},
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: "allow list: if isRestaurantOwner(restaurantId) || isAdmin() || resource.data.restaurantId == 'demo_araku_bistro'",
  },
];
