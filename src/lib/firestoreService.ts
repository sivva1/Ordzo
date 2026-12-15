import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { SAMPLE_OWNER_STARTER } from '../data/demoData';
import {
  BudgetTier,
  CartItem,
  CustomerReview,
  DiscoveryMetrics,
  FIELD_LIMITS,
  ListingReport,
  LoyaltyCustomer,
  MenuCategory,
  MenuItem,
  ModerationStatus,
  OpeningHourSlot,
  Order,
  OrderStatus,
  PaymentVerificationStatus,
  PlanStatus,
  PlatformPlanConfig,
  ProfileOffer,
  PublicProfile,
  Restaurant,
  RestaurantSettings,
  RestaurantTable,
  SubscriptionPaymentRecord,
  SupportTicket,
  TableSession,
  WaiterCall,
  WaiterCallStatus,
} from '../types';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { parseCoordinatesFromMapsUrl } from './openingHours';
import { sanitizeHttpUrl, sanitizeImageSrc } from './sanitizeUrl';

export interface LoyaltyCheckin {
  id: string;
  restaurantId: string;
  tableId: string;
  tableToken: string;
  name: string;
  phone: string;
  consentGiven: boolean;
  orderNumber?: string;
  orderTotal: number;
  processed: boolean;
  createdAtMs?: number;
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`;
}

export function generateQrToken(): string {
  const a = Math.random().toString(36).slice(2, 8);
  const b = Math.random().toString(36).slice(2, 8);
  return `qr_${a}${b}`;
}

export function slugify(text: string): string {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return cleaned || 'restaurant';
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

export async function checkIsSuperAdmin(uid: string, email?: string | null): Promise<boolean> {
  if (email === 'shivasainy47@gmail.com') return true;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function fetchOwnerRestaurants(uid: string): Promise<Restaurant[]> {
  const path = 'restaurants';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Omit<Restaurant, 'id'>;
      return { id: d.id, ...data, createdAtMs: toMs(data.createdAt) };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllRestaurantsForAdmin(): Promise<Restaurant[]> {
  const path = 'restaurants';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Omit<Restaurant, 'id'>;
        return { id: d.id, ...data, createdAtMs: toMs(data.createdAt) };
      })
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchRestaurantById(restaurantId: string): Promise<Restaurant | null> {
  const path = `restaurants/${restaurantId}`;
  try {
    const snap = await getDoc(doc(db, 'restaurants', restaurantId));
    if (!snap.exists()) return null;
    const data = snap.data() as Omit<Restaurant, 'id'>;
    return { id: snap.id, ...data, createdAtMs: toMs(data.createdAt) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchRestaurantSettings(
  restaurantId: string
): Promise<RestaurantSettings | null> {
  const path = `restaurants/${restaurantId}/private/settings`;
  try {
    const snap = await getDoc(doc(db, 'restaurants', restaurantId, 'private', 'settings'));
    if (!snap.exists()) return null;
    return snap.data() as RestaurantSettings;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createRestaurantWithProfile(input: {
  name: string;
  cuisine: string;
  city: string;
  tagline: string;
  phone: string;
  address: string;
  upiId: string;
  withStarterMenu: boolean;
}): Promise<Restaurant> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must sign in first.');

  const restaurantId = makeId('rest');
  const slug = slugify(input.name);
  const path = `restaurants/${restaurantId}`;
  const nowIso = new Date().toISOString();
  const expiryIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const restaurantPayload = {
    ownerId: user.uid,
    name: input.name.trim().slice(0, FIELD_LIMITS.NAME_MAX),
    slug,
    cuisine: input.cuisine.trim().slice(0, 80),
    city: input.city.trim().slice(0, FIELD_LIMITS.CITY_MAX),
    tagline: input.tagline.trim().slice(0, FIELD_LIMITS.TAGLINE_MAX),
    isActive: true,
    isDemo: false,
    loyaltyEnabled: true,
    loyaltyPointsPer100: 10,
    loyaltyRepeatDiscountPct: 10,
    loyaltyOfferText: 'Earn 10 pts per ₹100 & get 10% repeat guest reward!',
    defaultPrepMinutes: 15,
    planStatus: 'trial' as PlanStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const settingsPayload = {
    ownerId: user.uid,
    ownerEmail: (user.email || 'owner@ordzo.in').slice(0, 150),
    phone: input.phone.trim().slice(0, 30),
    address: input.address.trim().slice(0, 250),
    upiId: input.upiId.trim().slice(0, 100),
    gstRate: 5,
    gstin: '',
    planStatus: 'trial' as PlanStatus,
    subscriptionStartIso: nowIso,
    subscriptionExpiryIso: expiryIso,
    paymentHistory: [],
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'restaurants', restaurantId), restaurantPayload);
    batch.set(doc(db, 'restaurants', restaurantId, 'private', 'settings'), settingsPayload);

    if (input.withStarterMenu) {
      const catIdMap = new Map<string, string>();
      SAMPLE_OWNER_STARTER.categories.forEach((cat) => {
        const catId = makeId('cat');
        catIdMap.set(cat.key, catId);
        batch.set(doc(db, 'restaurants', restaurantId, 'categories', catId), {
          restaurantId,
          name: cat.name,
          sortOrder: cat.sortOrder,
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      SAMPLE_OWNER_STARTER.items.forEach((item, idx) => {
        const itemId = makeId('item');
        const categoryId = catIdMap.get(item.categoryKey) || Array.from(catIdMap.values())[0];
        batch.set(doc(db, 'restaurants', restaurantId, 'menuItems', itemId), {
          restaurantId,
          categoryId,
          name: item.name,
          description: item.description,
          price: item.price,
          imageUrl: item.imageUrl,
          isVeg: item.isVeg,
          isAvailable: true,
          prepTimeMinutes: item.prepTimeMinutes,
          orderCount: 0,
          sortOrder: idx + 1,
          recommendedItemIds: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      SAMPLE_OWNER_STARTER.tables.forEach((tbl) => {
        const tableId = makeId('tbl');
        batch.set(doc(db, 'restaurants', restaurantId, 'tables', tableId), {
          restaurantId,
          tableNumber: tbl.tableNumber,
          label: tbl.label,
          capacity: tbl.capacity,
          qrToken: generateQrToken(),
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    }

    await batch.commit();
    return {
      id: restaurantId,
      ownerId: user.uid,
      name: restaurantPayload.name,
      slug,
      cuisine: restaurantPayload.cuisine,
      city: restaurantPayload.city,
      tagline: restaurantPayload.tagline,
      isActive: true,
      isDemo: false,
      loyaltyEnabled: true,
      loyaltyPointsPer100: 10,
      loyaltyRepeatDiscountPct: 10,
      loyaltyOfferText: restaurantPayload.loyaltyOfferText,
      defaultPrepMinutes: 15,
      planStatus: 'trial',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateRestaurantProfile(
  restaurantId: string,
  updates: {
    name: string;
    cuisine: string;
    city: string;
    tagline: string;
    isActive: boolean;
    phone: string;
    address: string;
    upiId: string;
    gstRate: number;
    gstin: string;
    defaultPrepMinutes?: number;
    loyaltyEnabled?: boolean;
    loyaltyPointsPer100?: number;
    loyaltyRepeatDiscountPct?: number;
    loyaltyOfferText?: string;
  }
) {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');
  const path = `restaurants/${restaurantId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'restaurants', restaurantId), {
      name: updates.name.trim().slice(0, FIELD_LIMITS.NAME_MAX),
      slug: slugify(updates.name),
      cuisine: updates.cuisine.trim().slice(0, 80),
      city: updates.city.trim().slice(0, FIELD_LIMITS.CITY_MAX),
      tagline: updates.tagline.trim().slice(0, FIELD_LIMITS.TAGLINE_MAX),
      isActive: updates.isActive,
      ...(updates.defaultPrepMinutes !== undefined
        ? { defaultPrepMinutes: Math.max(1, Math.min(180, Math.floor(updates.defaultPrepMinutes))) }
        : {}),
      ...(updates.loyaltyEnabled !== undefined ? { loyaltyEnabled: updates.loyaltyEnabled } : {}),
      ...(updates.loyaltyPointsPer100 !== undefined
        ? { loyaltyPointsPer100: Math.max(0, Math.min(100, Math.floor(updates.loyaltyPointsPer100))) }
        : {}),
      ...(updates.loyaltyRepeatDiscountPct !== undefined
        ? {
            loyaltyRepeatDiscountPct: Math.max(
              0,
              Math.min(50, Math.floor(updates.loyaltyRepeatDiscountPct))
            ),
          }
        : {}),
      ...(updates.loyaltyOfferText !== undefined
        ? { loyaltyOfferText: updates.loyaltyOfferText.trim().slice(0, 160) }
        : {}),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'restaurants', restaurantId, 'private', 'settings'), {
      ownerEmail: (user.email || 'owner@ordzo.in').slice(0, 150),
      phone: updates.phone.trim().slice(0, 30),
      address: updates.address.trim().slice(0, 250),
      upiId: updates.upiId.trim().slice(0, 100),
      gstRate: Number(updates.gstRate) || 5,
      gstin: updates.gstin.trim().toUpperCase().slice(0, 20),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordSubscriptionRenewalRequest(
  restaurantId: string,
  currentHistory: SubscriptionPaymentRecord[],
  input: { amountInr: number; planLabel: string; reference: string }
) {
  const path = `restaurants/${restaurantId}/private/settings`;
  const entry: SubscriptionPaymentRecord = {
    id: makeId('pay'),
    amountInr: input.amountInr,
    planLabel: input.planLabel.slice(0, 60),
    reference: input.reference.trim().slice(0, 80),
    status: 'pending_verification',
    paidAtIso: new Date().toISOString(),
  };
  const nextHistory = [entry, ...currentHistory].slice(0, 50);
  try {
    await updateDoc(doc(db, 'restaurants', restaurantId, 'private', 'settings'), {
      paymentHistory: nextHistory,
      updatedAt: serverTimestamp(),
    });
    return nextHistory;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminUpdateRestaurantStatusAndPlan(
  restaurantId: string,
  input: {
    isActive: boolean;
    planStatus: PlanStatus;
    subscriptionExpiryIso?: string;
    paymentHistory?: SubscriptionPaymentRecord[];
  }
) {
  const path = `restaurants/${restaurantId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'restaurants', restaurantId), {
      isActive: input.isActive,
      planStatus: input.planStatus,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'restaurants', restaurantId, 'private', 'settings'), {
      planStatus: input.planStatus,
      ...(input.subscriptionExpiryIso ? { subscriptionExpiryIso: input.subscriptionExpiryIso } : {}),
      ...(input.paymentHistory ? { paymentHistory: input.paymentHistory.slice(0, 50) } : {}),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeCategories(
  restaurantId: string,
  onData: (cats: MenuCategory[]) => void
) {
  const path = `restaurants/${restaurantId}/categories`;
  const q = query(collection(db, path), where('restaurantId', '==', restaurantId), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<MenuCategory, 'id'>) }))
        .sort((a, b) => a.sortOrder - b.sortOrder);
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function addCategory(restaurantId: string, name: string, sortOrder: number) {
  const id = makeId('cat');
  const path = `restaurants/${restaurantId}/categories/${id}`;
  try {
    await setDoc(doc(db, 'restaurants', restaurantId, 'categories', id), {
      restaurantId,
      name: name.trim().slice(0, FIELD_LIMITS.CATEGORY_NAME_MAX),
      sortOrder: Math.max(0, Math.min(999, Math.floor(sortOrder))),
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCategory(
  restaurantId: string,
  categoryId: string,
  name: string,
  sortOrder: number,
  isActive: boolean
) {
  const path = `restaurants/${restaurantId}/categories/${categoryId}`;
  try {
    await updateDoc(doc(db, 'restaurants', restaurantId, 'categories', categoryId), {
      name: name.trim().slice(0, FIELD_LIMITS.CATEGORY_NAME_MAX),
      sortOrder: Math.max(0, Math.min(999, Math.floor(sortOrder))),
      isActive,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function swapCategoryOrder(
  restaurantId: string,
  catA: MenuCategory,
  catB: MenuCategory
) {
  const path = `restaurants/${restaurantId}/categories`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'restaurants', restaurantId, 'categories', catA.id), {
      sortOrder: catB.sortOrder,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'restaurants', restaurantId, 'categories', catB.id), {
      sortOrder: catA.sortOrder,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCategory(restaurantId: string, categoryId: string) {
  const path = `restaurants/${restaurantId}/categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'restaurants', restaurantId, 'categories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeMenuItems(
  restaurantId: string,
  onData: (items: MenuItem[]) => void
) {
  const path = `restaurants/${restaurantId}/menuItems`;
  const q = query(collection(db, path), where('restaurantId', '==', restaurantId), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<MenuItem, 'id'>) }))
        .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function addMenuItem(
  restaurantId: string,
  input: {
    categoryId: string;
    name: string;
    description: string;
    price: number;
    imageUrl: string;
    isVeg: boolean;
    prepTimeMinutes: number;
    sortOrder?: number;
    recommendedItemIds?: string[];
  }
) {
  const id = makeId('item');
  const path = `restaurants/${restaurantId}/menuItems/${id}`;
  try {
    await setDoc(doc(db, 'restaurants', restaurantId, 'menuItems', id), {
      restaurantId,
      categoryId: input.categoryId,
      name: input.name.trim().slice(0, FIELD_LIMITS.NAME_MAX),
      description: input.description.trim().slice(0, FIELD_LIMITS.DESCRIPTION_MAX),
      price: Math.max(1, Number(input.price)),
      imageUrl: sanitizeImageSrc(input.imageUrl).slice(0, 110000),
      isVeg: input.isVeg,
      isAvailable: true,
      prepTimeMinutes: Math.max(1, Math.min(180, Math.floor(input.prepTimeMinutes || 12))),
      orderCount: 0,
      sortOrder: Math.max(0, Math.min(999, Math.floor(input.sortOrder ?? 100))),
      recommendedItemIds: (input.recommendedItemIds || []).slice(0, 10),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMenuItem(
  restaurantId: string,
  itemId: string,
  input: {
    categoryId: string;
    name: string;
    description: string;
    price: number;
    imageUrl: string;
    isVeg: boolean;
    isAvailable: boolean;
    prepTimeMinutes: number;
    sortOrder?: number;
    recommendedItemIds?: string[];
  }
) {
  const path = `restaurants/${restaurantId}/menuItems/${itemId}`;
  try {
    await updateDoc(doc(db, 'restaurants', restaurantId, 'menuItems', itemId), {
      categoryId: input.categoryId,
      name: input.name.trim().slice(0, FIELD_LIMITS.NAME_MAX),
      description: input.description.trim().slice(0, FIELD_LIMITS.DESCRIPTION_MAX),
      price: Math.max(1, Number(input.price)),
      imageUrl: sanitizeImageSrc(input.imageUrl).slice(0, 110000),
      isVeg: input.isVeg,
      isAvailable: input.isAvailable,
      prepTimeMinutes: Math.max(1, Math.min(180, Math.floor(input.prepTimeMinutes || 12))),
      ...(input.sortOrder !== undefined
        ? { sortOrder: Math.max(0, Math.min(999, Math.floor(input.sortOrder))) }
        : {}),
      ...(input.recommendedItemIds !== undefined
        ? { recommendedItemIds: input.recommendedItemIds.slice(0, 10) }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function swapMenuItemOrder(
  restaurantId: string,
  itemA: MenuItem,
  itemB: MenuItem,
  fallbackOrderA: number,
  fallbackOrderB: number
) {
  const path = `restaurants/${restaurantId}/menuItems`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'restaurants', restaurantId, 'menuItems', itemA.id), {
      sortOrder: itemB.sortOrder ?? fallbackOrderB,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'restaurants', restaurantId, 'menuItems', itemB.id), {
      sortOrder: itemA.sortOrder ?? fallbackOrderA,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleMenuItemAvailability(
  restaurantId: string,
  itemId: string,
  isAvailable: boolean
) {
  const path = `restaurants/${restaurantId}/menuItems/${itemId}`;
  try {
    await updateDoc(doc(db, 'restaurants', restaurantId, 'menuItems', itemId), {
      isAvailable,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMenuItem(restaurantId: string, itemId: string) {
  const path = `restaurants/${restaurantId}/menuItems/${itemId}`;
  try {
    await deleteDoc(doc(db, 'restaurants', restaurantId, 'menuItems', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeTables(
  restaurantId: string,
  onData: (tables: RestaurantTable[]) => void
) {
  const path = `restaurants/${restaurantId}/tables`;
  const q = query(collection(db, path), where('restaurantId', '==', restaurantId), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<RestaurantTable, 'id'>) }))
        .sort((a, b) => a.tableNumber.localeCompare(b.tableNumber, undefined, { numeric: true }));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function fetchTableById(
  restaurantId: string,
  tableId: string
): Promise<RestaurantTable | null> {
  const path = `restaurants/${restaurantId}/tables/${tableId}`;
  try {
    const snap = await getDoc(doc(db, 'restaurants', restaurantId, 'tables', tableId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<RestaurantTable, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function addTable(
  restaurantId: string,
  input: { tableNumber: string; label: string; capacity: number }
) {
  const id = makeId('tbl');
  const path = `restaurants/${restaurantId}/tables/${id}`;
  try {
    await setDoc(doc(db, 'restaurants', restaurantId, 'tables', id), {
      restaurantId,
      tableNumber: input.tableNumber.trim().slice(0, FIELD_LIMITS.TABLE_NUMBER_MAX),
      label: input.label.trim().slice(0, FIELD_LIMITS.TABLE_LABEL_MAX),
      capacity: Math.max(1, Math.min(50, Math.floor(input.capacity || 4))),
      qrToken: generateQrToken(),
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTableDetails(
  restaurantId: string,
  tableId: string,
  input: { tableNumber: string; label: string; capacity: number; isActive: boolean }
) {
  const path = `restaurants/${restaurantId}/tables/${tableId}`;
  try {
    await updateDoc(doc(db, 'restaurants', restaurantId, 'tables', tableId), {
      tableNumber: input.tableNumber.trim().slice(0, FIELD_LIMITS.TABLE_NUMBER_MAX),
      label: input.label.trim().slice(0, FIELD_LIMITS.TABLE_LABEL_MAX),
      capacity: Math.max(1, Math.min(50, Math.floor(input.capacity || 4))),
      isActive: input.isActive,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function regenerateTableQrToken(restaurantId: string, tableId: string) {
  const path = `restaurants/${restaurantId}/tables/${tableId}`;
  try {
    await updateDoc(doc(db, 'restaurants', restaurantId, 'tables', tableId), {
      qrToken: generateQrToken(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTable(restaurantId: string, tableId: string) {
  const path = `restaurants/${restaurantId}/tables/${tableId}`;
  try {
    await deleteDoc(doc(db, 'restaurants', restaurantId, 'tables', tableId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeOwnerOrders(
  restaurantId: string,
  onData: (orders: Order[]) => void
) {
  const path = `restaurants/${restaurantId}/orders`;
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const orders = snap.docs.map((d) => {
        const data = d.data() as Omit<Order, 'id'>;
        return {
          id: d.id,
          ...data,
          createdAtMs: toMs(data.createdAt),
        };
      });
      onData(orders);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function updateOrderStatus(
  restaurantId: string,
  orderId: string,
  status: OrderStatus
) {
  const path = `restaurants/${restaurantId}/orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'restaurants', restaurantId, 'orders', orderId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateOrderPaymentStatus(
  restaurantId: string,
  orderId: string,
  paymentStatus: PaymentVerificationStatus,
  paymentMethod: 'pay_at_counter' | 'upi_counter' = 'pay_at_counter'
) {
  const path = `restaurants/${restaurantId}/orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'restaurants', restaurantId, 'orders', orderId), {
      paymentStatus,
      paymentMethod,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeSingleOrder(
  restaurantId: string,
  orderId: string,
  onData: (order: Order | null) => void
) {
  const path = `restaurants/${restaurantId}/orders/${orderId}`;
  return onSnapshot(
    doc(db, 'restaurants', restaurantId, 'orders', orderId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data() as Omit<Order, 'id'>;
      onData({
        id: snap.id,
        ...data,
        createdAtMs: toMs(data.createdAt),
      });
    },
    (error) => handleFirestoreError(error, OperationType.GET, path)
  );
}

export function subscribeOwnerWaiterCalls(
  restaurantId: string,
  onData: (calls: WaiterCall[]) => void
) {
  const path = `restaurants/${restaurantId}/waiterCalls`;
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const calls = snap.docs.map((d) => {
        const data = d.data() as Omit<WaiterCall, 'id'>;
        return {
          id: d.id,
          ...data,
          createdAtMs: toMs(data.createdAt),
        };
      });
      onData(calls);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeSingleWaiterCall(
  restaurantId: string,
  callId: string,
  onData: (call: WaiterCall | null) => void
) {
  const path = `restaurants/${restaurantId}/waiterCalls/${callId}`;
  return onSnapshot(
    doc(db, 'restaurants', restaurantId, 'waiterCalls', callId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data() as Omit<WaiterCall, 'id'>;
      onData({
        id: snap.id,
        ...data,
        createdAtMs: toMs(data.createdAt),
      });
    },
    (error) => handleFirestoreError(error, OperationType.GET, path)
  );
}

export async function createWaiterCall(input: {
  restaurantId: string;
  tableId: string;
  tableNumber: string;
  tableToken: string;
  reason: string;
}): Promise<string> {
  const res = await fetch('/api/waiter/validate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      restaurantId: input.restaurantId,
      tableId: input.tableId,
      tableToken: input.tableToken,
      reason: input.reason,
    }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Waiter request rate limit reached. Please wait a moment.');
  }

  const id = makeId('call');
  const path = `restaurants/${input.restaurantId}/waiterCalls/${id}`;
  try {
    await setDoc(doc(db, 'restaurants', input.restaurantId, 'waiterCalls', id), {
      restaurantId: input.restaurantId,
      tableId: input.tableId,
      tableNumber: input.tableNumber,
      tableToken: input.tableToken,
      reason: input.reason.trim().slice(0, FIELD_LIMITS.WAITER_REASON_MAX),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateWaiterCallStatus(
  restaurantId: string,
  callId: string,
  status: WaiterCallStatus
) {
  const path = `restaurants/${restaurantId}/waiterCalls/${callId}`;
  try {
    await updateDoc(doc(db, 'restaurants', restaurantId, 'waiterCalls', callId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function ensureTableSession(input: {
  restaurantId: string;
  tableId: string;
  tableNumber: string;
  qrToken: string;
}) {
  const path = `restaurants/${input.restaurantId}/tableSessions/${input.qrToken}`;
  try {
    const ref = doc(db, 'restaurants', input.restaurantId, 'tableSessions', input.qrToken);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        restaurantId: input.restaurantId,
        tableId: input.tableId,
        tableNumber: input.tableNumber,
        qrToken: input.qrToken,
        activeOrderId: '',
        cartLocked: false,
        lockedBy: '',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeTableSession(
  restaurantId: string,
  sessionId: string,
  onData: (session: TableSession | null) => void
) {
  const path = `restaurants/${restaurantId}/tableSessions/${sessionId}`;
  return onSnapshot(
    doc(db, 'restaurants', restaurantId, 'tableSessions', sessionId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData({ id: snap.id, ...(snap.data() as Omit<TableSession, 'id'>) });
    },
    (error) => handleFirestoreError(error, OperationType.GET, path)
  );
}

export function subscribeOwnerTableSessions(
  restaurantId: string,
  onData: (sessions: TableSession[]) => void
) {
  const path = `restaurants/${restaurantId}/tableSessions`;
  const q = query(collection(db, path), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<TableSession, 'id'>),
      }));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function setTableSessionLock(input: {
  restaurantId: string;
  qrToken: string;
  cartLocked: boolean;
  lockedBy?: string;
}) {
  const path = `restaurants/${input.restaurantId}/tableSessions/${input.qrToken}`;
  try {
    await updateDoc(doc(db, 'restaurants', input.restaurantId, 'tableSessions', input.qrToken), {
      cartLocked: input.cartLocked,
      lockedBy: input.cartLocked ? (input.lockedBy || 'Table Host').slice(0, 40) : '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeGroupCart(
  restaurantId: string,
  sessionId: string,
  onData: (items: CartItem[]) => void
) {
  const path = `restaurants/${restaurantId}/tableSessions/${sessionId}/cartItems`;
  const q = query(collection(db, path), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CartItem, 'id'>) }));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function addOrIncrementGroupCartItem(input: {
  restaurantId: string;
  tableId: string;
  tableNumber: string;
  qrToken: string;
  menuItem: MenuItem;
  addedBy: string;
  notes?: string;
}) {
  await ensureTableSession({
    restaurantId: input.restaurantId,
    tableId: input.tableId,
    tableNumber: input.tableNumber,
    qrToken: input.qrToken,
  });

  const cartItemId = input.menuItem.id;
  const path = `restaurants/${input.restaurantId}/tableSessions/${input.qrToken}/cartItems/${cartItemId}`;
  const ref = doc(
    db,
    'restaurants',
    input.restaurantId,
    'tableSessions',
    input.qrToken,
    'cartItems',
    cartItemId
  );

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const currentQty = (existingSnap.data().quantity as number) || 1;
      await updateDoc(ref, {
        quantity: Math.min(50, currentQty + 1),
        notes: (input.notes ?? (existingSnap.data().notes as string) ?? '').slice(
          0,
          FIELD_LIMITS.NOTES_MAX
        ),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        menuItemId: input.menuItem.id,
        name: input.menuItem.name.slice(0, FIELD_LIMITS.NAME_MAX),
        price: input.menuItem.price,
        isVeg: input.menuItem.isVeg,
        imageUrl: sanitizeImageSrc(input.menuItem.imageUrl).slice(0, 110000),
        quantity: 1,
        addedBy: input.addedBy.trim().slice(0, FIELD_LIMITS.ADDED_BY_MAX) || 'Guest',
        notes: (input.notes || '').trim().slice(0, FIELD_LIMITS.NOTES_MAX),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateGroupCartQuantity(input: {
  restaurantId: string;
  qrToken: string;
  cartItemId: string;
  quantity: number;
  notes?: string;
}) {
  const path = `restaurants/${input.restaurantId}/tableSessions/${input.qrToken}/cartItems/${input.cartItemId}`;
  const ref = doc(
    db,
    'restaurants',
    input.restaurantId,
    'tableSessions',
    input.qrToken,
    'cartItems',
    input.cartItemId
  );
  try {
    if (input.quantity <= 0) {
      await deleteDoc(ref);
    } else {
      await updateDoc(ref, {
        quantity: Math.min(50, Math.floor(input.quantity)),
        ...(input.notes !== undefined
          ? { notes: input.notes.slice(0, FIELD_LIMITS.NOTES_MAX) }
          : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function clearGroupCartItems(restaurantId: string, qrToken: string) {
  const path = `restaurants/${restaurantId}/tableSessions/${qrToken}/cartItems`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(50)));
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    batch.update(doc(db, 'restaurants', restaurantId, 'tableSessions', qrToken), {
      cartLocked: false,
      lockedBy: '',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function prepareOrderOnServer(payload: {
  restaurantId: string;
  tableId: string;
  tableToken: string;
  idempotencyKey: string;
  customerName: string;
  specialInstructions: string;
  applyRepeatDiscount?: boolean;
  items: Array<{ menuItemId: string; quantity: number; addedBy: string; notes: string }>;
}): Promise<Order> {
  const res = await fetch('/api/orders/prepare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as Order & { error?: string; orderId?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Could not validate order pricing.');
  }
  return {
    ...data,
    id: data.orderId || payload.idempotencyKey,
    createdAtMs: Date.now(),
  };
}

export async function submitValidatedOrderToFirestore(input: {
  validatedOrder: Order;
  cartItemIds: string[];
}) {
  const o = input.validatedOrder;
  const path = `restaurants/${o.restaurantId}/orders/${o.id}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'restaurants', o.restaurantId, 'orders', o.id), {
      restaurantId: o.restaurantId,
      orderNumber: o.orderNumber,
      tableId: o.tableId,
      tableNumber: o.tableNumber,
      tableToken: o.tableToken,
      customerName: o.customerName,
      items: o.items,
      subtotal: o.subtotal,
      discountAmount: o.discountAmount || 0,
      tax: o.tax,
      total: o.total,
      estimatedPrepMinutes: o.estimatedPrepMinutes || 15,
      specialInstructions: o.specialInstructions,
      status: 'new',
      paymentStatus: o.paymentStatus || 'unpaid',
      paymentMethod: o.paymentMethod || 'pay_at_counter',
      priceDigest: o.priceDigest,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'restaurants', o.restaurantId, 'tableSessions', o.tableToken), {
      activeOrderId: o.id,
      cartLocked: false,
      lockedBy: '',
      updatedAt: serverTimestamp(),
    });

    for (const cartItemId of input.cartItemIds) {
      batch.delete(
        doc(
          db,
          'restaurants',
          o.restaurantId,
          'tableSessions',
          o.tableToken,
          'cartItems',
          cartItemId
        )
      );
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function submitPrepaidPickupOrderToFirestore(o: Order): Promise<void> {
  const path = `restaurants/${o.restaurantId}/orders/${o.id}`;
  try {
    await setDoc(doc(db, 'restaurants', o.restaurantId, 'orders', o.id), {
      restaurantId: o.restaurantId,
      orderNumber: o.orderNumber,
      orderType: 'pickup',
      tableId: 'pickup',
      tableNumber: 'Pickup',
      tableToken: 'pickup_prepaid',
      customerName: o.customerName,
      customerPhone: o.customerPhone || '',
      pickupSlotLabel: o.pickupSlotLabel || '15 mins',
      pickupReadyAtIso: o.pickupReadyAtIso || '',
      items: o.items,
      subtotal: o.subtotal,
      discountAmount: o.discountAmount || 0,
      tax: o.tax,
      total: o.total,
      estimatedPrepMinutes: o.estimatedPrepMinutes || 15,
      specialInstructions: o.specialInstructions,
      status: 'new',
      paymentStatus: 'paid_verified',
      paymentMethod: 'razorpay_online',
      razorpayOrderId: o.razorpayOrderId || '',
      razorpayPaymentId: o.razorpayPaymentId || '',
      priceDigest: o.priceDigest,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function incrementPopularCounts(restaurantId: string, itemIds: string[]) {
  const unique = Array.from(new Set(itemIds));
  for (const itemId of unique) {
    try {
      await updateDoc(doc(db, 'restaurants', restaurantId, 'menuItems', itemId), {
        orderCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-blocking analytics counter
    }
  }
}

// Consented Loyalty & Customer Records
export async function submitLoyaltyCheckin(input: {
  restaurantId: string;
  tableId: string;
  tableToken: string;
  name: string;
  phone: string;
  orderNumber: string;
  orderTotal: number;
}) {
  const id = makeId('loy');
  const path = `restaurants/${input.restaurantId}/loyaltyCheckins/${id}`;
  try {
    await setDoc(doc(db, 'restaurants', input.restaurantId, 'loyaltyCheckins', id), {
      restaurantId: input.restaurantId,
      tableId: input.tableId,
      tableToken: input.tableToken,
      name: input.name.trim().slice(0, 60) || 'Guest',
      phone: input.phone.trim().slice(0, 20),
      consentGiven: true,
      orderNumber: input.orderNumber.slice(0, 24),
      orderTotal: Math.max(0, input.orderTotal),
      processed: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeOwnerLoyaltyCustomers(
  restaurantId: string,
  onData: (customers: LoyaltyCustomer[]) => void
) {
  const path = `restaurants/${restaurantId}/customers`;
  const q = query(collection(db, path), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data() as Omit<LoyaltyCustomer, 'id'>;
          return { id: d.id, ...data, createdAtMs: toMs(data.createdAt) };
        })
        .sort((a, b) => b.pointsBalance - a.pointsBalance);
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeOwnerLoyaltyCheckins(
  restaurantId: string,
  onData: (checkins: LoyaltyCheckin[]) => void
) {
  const path = `restaurants/${restaurantId}/loyaltyCheckins`;
  const q = query(
    collection(db, path),
    where('processed', '==', false),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => {
        const data = d.data() as Omit<LoyaltyCheckin, 'id'>;
        return { id: d.id, ...data, createdAtMs: toMs((data as { createdAt?: unknown }).createdAt) };
      });
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function processLoyaltyCheckinToCustomer(input: {
  restaurantId: string;
  checkin: LoyaltyCheckin;
  pointsEarned: number;
  existingCustomers: LoyaltyCustomer[];
}) {
  const normalizedPhone = input.checkin.phone.replace(/\s+/g, '');
  const match = input.existingCustomers.find(
    (c) => c.phone.replace(/\s+/g, '') === normalizedPhone
  );
  const path = `restaurants/${input.restaurantId}/customers`;
  try {
    const batch = writeBatch(db);
    if (match) {
      batch.update(doc(db, 'restaurants', input.restaurantId, 'customers', match.id), {
        name: input.checkin.name.slice(0, 60),
        visitCount: match.visitCount + 1,
        pointsBalance: match.pointsBalance + Math.max(0, input.pointsEarned),
        totalSpent: match.totalSpent + Math.max(0, input.checkin.orderTotal),
        lastOrderNumber: (input.checkin.orderNumber || '').slice(0, 24),
        updatedAt: serverTimestamp(),
      });
    } else {
      const custId = makeId('cust');
      batch.set(doc(db, 'restaurants', input.restaurantId, 'customers', custId), {
        restaurantId: input.restaurantId,
        name: input.checkin.name.slice(0, 60),
        phone: input.checkin.phone.slice(0, 20),
        consentGiven: true,
        visitCount: 1,
        pointsBalance: Math.max(0, input.pointsEarned),
        totalSpent: Math.max(0, input.checkin.orderTotal),
        lastOrderNumber: (input.checkin.orderNumber || '').slice(0, 24),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.update(
      doc(db, 'restaurants', input.restaurantId, 'loyaltyCheckins', input.checkin.id),
      { processed: true }
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function addOrAdjustLoyaltyCustomer(
  restaurantId: string,
  input: {
    customerId?: string;
    name: string;
    phone: string;
    visitCount: number;
    pointsBalance: number;
    totalSpent: number;
  }
) {
  const id = input.customerId || makeId('cust');
  const path = `restaurants/${restaurantId}/customers/${id}`;
  try {
    if (input.customerId) {
      await updateDoc(doc(db, 'restaurants', restaurantId, 'customers', id), {
        name: input.name.trim().slice(0, 60),
        phone: input.phone.trim().slice(0, 20),
        visitCount: Math.max(0, Math.floor(input.visitCount)),
        pointsBalance: Math.max(0, Math.floor(input.pointsBalance)),
        totalSpent: Math.max(0, Math.floor(input.totalSpent)),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'restaurants', restaurantId, 'customers', id), {
        restaurantId,
        name: input.name.trim().slice(0, 60),
        phone: input.phone.trim().slice(0, 20),
        consentGiven: true,
        visitCount: Math.max(1, Math.floor(input.visitCount)),
        pointsBalance: Math.max(0, Math.floor(input.pointsBalance)),
        totalSpent: Math.max(0, Math.floor(input.totalSpent)),
        lastOrderNumber: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// Support Tickets & Platform Plan Config
export async function createSupportTicket(input: {
  restaurantId: string;
  restaurantName: string;
  subject: string;
  message: string;
}) {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');
  const id = makeId('tkt');
  const path = `supportTickets/${id}`;
  try {
    await setDoc(doc(db, 'supportTickets', id), {
      restaurantId: input.restaurantId,
      restaurantName: input.restaurantName.slice(0, 100),
      ownerId: user.uid,
      ownerEmail: (user.email || 'owner@ordzo.in').slice(0, 150),
      subject: input.subject.trim().slice(0, 120),
      message: input.message.trim().slice(0, 800),
      status: 'open',
      adminNotes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeOwnerSupportTickets(
  ownerId: string,
  onData: (tickets: SupportTicket[]) => void
) {
  const path = 'supportTickets';
  const q = query(collection(db, path), where('ownerId', '==', ownerId), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data() as Omit<SupportTicket, 'id'>;
          return { id: d.id, ...data, createdAtMs: toMs(data.createdAt) };
        })
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeAllSupportTicketsForAdmin(
  onData: (tickets: SupportTicket[]) => void
) {
  const path = 'supportTickets';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data() as Omit<SupportTicket, 'id'>;
          return { id: d.id, ...data, createdAtMs: toMs(data.createdAt) };
        })
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function updateSupportTicketByAdmin(
  ticketId: string,
  status: 'open' | 'in_progress' | 'resolved',
  adminNotes: string
) {
  const path = `supportTickets/${ticketId}`;
  try {
    await updateDoc(doc(db, 'supportTickets', ticketId), {
      status,
      adminNotes: adminNotes.trim().slice(0, 400),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchPlatformPlanConfig(): Promise<PlatformPlanConfig> {
  try {
    const snap = await getDoc(doc(db, 'platform', 'config'));
    if (snap.exists()) {
      return snap.data() as PlatformPlanConfig;
    }
  } catch {
    // Fallback to standard Ordzo pricing
  }
  return {
    dailyPriceInr: 1,
    monthlyPriceInr: 30,
    yearlyPriceInr: 365,
    trialDays: 7,
    graceDays: 5,
    supportPhone: '+91 92587 46396',
    supportEmail: 'vrindart7@gmail.com',
  };
}

export async function updatePlatformPlanConfig(config: Omit<PlatformPlanConfig, 'updatedAt'>) {
  const path = 'platform/config';
  try {
    await setDoc(doc(db, 'platform', 'config'), {
      dailyPriceInr: Math.max(1, Number(config.dailyPriceInr)),
      monthlyPriceInr: Math.max(1, Number(config.monthlyPriceInr)),
      yearlyPriceInr: Math.max(1, Number(config.yearlyPriceInr)),
      trialDays: Math.max(0, Math.floor(config.trialDays)),
      graceDays: Math.max(0, Math.floor(config.graceDays)),
      supportPhone: config.supportPhone.trim().slice(0, 40),
      supportEmail: config.supportEmail.trim().slice(0, 150),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// =========================================================================
// RESTAURANT DISCOVERY, PUBLIC PROFILES, REVIEWS & MODERATION
// =========================================================================

const EMPTY_METRICS: DiscoveryMetrics = {
  impressions: 0,
  profileVisits: 0,
  contactClicks: 0,
  directionClicks: 0,
  menuViews: 0,
  qrOrdersFromDiscovery: 0,
};

export async function fetchPublishedPublicProfiles(): Promise<PublicProfile[]> {
  const path = 'publicProfiles';
  try {
    const q = query(
      collection(db, path),
      where('published', '==', true),
      where('moderationStatus', '==', 'approved'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Omit<PublicProfile, 'id'>;
      return { id: d.id, ...data, createdAtMs: toMs(data.createdAt) };
    });
  } catch {
    return [];
  }
}

export async function fetchPublicProfileBySlug(slug: string): Promise<PublicProfile | null> {
  const cleanSlug = slug.trim().toLowerCase();
  try {
    const q = query(
      collection(db, 'publicProfiles'),
      where('slug', '==', cleanSlug),
      where('published', '==', true),
      where('moderationStatus', '==', 'approved'),
      limit(1)
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
      const d = snap.docs[0];
      const data = d.data() as Omit<PublicProfile, 'id'>;
      return { id: d.id, ...data, createdAtMs: toMs(data.createdAt) };
    }
    // Also check if the signed-in owner is previewing their own pending/unpublished profile
    const currentUid = auth.currentUser?.uid;
    if (currentUid) {
      const ownerQ = query(
        collection(db, 'publicProfiles'),
        where('slug', '==', cleanSlug),
        where('ownerId', '==', currentUid),
        limit(1)
      );
      const ownerSnap = await getDocs(ownerQ);
      if (!ownerSnap.empty) {
        const d = ownerSnap.docs[0];
        const data = d.data() as Omit<PublicProfile, 'id'>;
        return { id: d.id, ...data, createdAtMs: toMs(data.createdAt) };
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchPublicProfileById(restaurantId: string): Promise<PublicProfile | null> {
  const path = `publicProfiles/${restaurantId}`;
  try {
    const snap = await getDoc(doc(db, 'publicProfiles', restaurantId));
    if (!snap.exists()) return null;
    const data = snap.data() as Omit<PublicProfile, 'id'>;
    return { id: snap.id, ...data, createdAtMs: toMs(data.createdAt) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchPublicMenuAndCategories(
  restaurantId: string
): Promise<{ categories: MenuCategory[]; items: MenuItem[]; firstTable: RestaurantTable | null }> {
  try {
    const [catSnap, itemSnap] = await Promise.all([
      getDocs(query(collection(db, `restaurants/${restaurantId}/categories`), where('restaurantId', '==', restaurantId), limit(50))),
      getDocs(query(collection(db, `restaurants/${restaurantId}/menuItems`), where('restaurantId', '==', restaurantId), limit(150))),
    ]);
    const categories = catSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<MenuCategory, 'id'>) }))
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const items = itemSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<MenuItem, 'id'>) }))
      .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
    return { categories, items, firstTable: null };
  } catch {
    return { categories: [], items: [], firstTable: null };
  }
}

export async function upsertOwnerPublicProfile(
  restaurant: Restaurant,
  input: {
    slug: string;
    name: string;
    tagline: string;
    description: string;
    logoUrl: string;
    coverImageUrl: string;
    galleryImages: string[];
    cuisines: string[];
    categoryTag: string;
    city: string;
    locality: string;
    address: string;
    latitude: number | null;
    longitude: number | null;
    mapsUrl: string;
    contactPhone: string;
    whatsappNumber: string;
    priceRange: BudgetTier;
    approxCostForTwo: number;
    openingHours: OpeningHourSlot[];
    facilities: string[];
    offers: ProfileOffer[];
    published: boolean;
    sponsoredCampaignRequested: boolean;
  }
): Promise<PublicProfile> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');

  const path = `publicProfiles/${restaurant.id}`;
  const ref = doc(db, 'publicProfiles', restaurant.id);

  const parsedCoords =
    input.latitude === null || input.longitude === null
      ? parseCoordinatesFromMapsUrl(input.mapsUrl)
      : null;
  const resolvedLat =
    input.latitude !== null && Number.isFinite(input.latitude)
      ? input.latitude
      : parsedCoords?.lat ?? null;
  const resolvedLng =
    input.longitude !== null && Number.isFinite(input.longitude)
      ? input.longitude
      : parsedCoords?.lng ?? null;

  const sanitized = {
    slug: slugify(input.slug || input.name),
    name: input.name.trim().slice(0, FIELD_LIMITS.NAME_MAX) || restaurant.name,
    tagline: input.tagline.trim().slice(0, FIELD_LIMITS.TAGLINE_MAX),
    description: input.description.trim().slice(0, FIELD_LIMITS.PROFILE_DESC_MAX),
    logoUrl: sanitizeImageSrc(input.logoUrl).slice(0, 110000),
    coverImageUrl: sanitizeImageSrc(input.coverImageUrl).slice(0, 110000),
    galleryImages: input.galleryImages.map((u) => sanitizeImageSrc(u).slice(0, 110000)).filter(Boolean).slice(0, 6),
    cuisines: input.cuisines.map((c) => c.trim().slice(0, 40)).filter(Boolean).slice(0, 8),
    categoryTag: input.categoryTag.trim().slice(0, 60) || 'Regional Indian',
    city: input.city.trim().slice(0, FIELD_LIMITS.CITY_MAX) || restaurant.city,
    locality: input.locality.trim().slice(0, FIELD_LIMITS.LOCALITY_MAX),
    address: input.address.trim().slice(0, 250),
    latitude: resolvedLat,
    longitude: resolvedLng,
    mapsUrl: sanitizeHttpUrl(input.mapsUrl).slice(0, 300),
    contactPhone: input.contactPhone.trim().slice(0, 30),
    whatsappNumber: input.whatsappNumber.trim().slice(0, 30),
    priceRange: input.priceRange,
    approxCostForTwo: Math.max(50, Math.min(50000, Math.floor(input.approxCostForTwo || 500))),
    openingHours: input.openingHours.slice(0, 7),
    facilities: input.facilities.map((f) => f.trim().slice(0, 40)).filter(Boolean).slice(0, 16),
    offers: input.offers.slice(0, 6),
    published: input.published,
    sponsoredCampaignRequested: input.sponsoredCampaignRequested,
  };

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        ...sanitized,
        updatedAt: serverTimestamp(),
      });
      const prev = existingSnap.data() as Omit<PublicProfile, 'id'>;
      return { id: restaurant.id, ...prev, ...sanitized };
    }

    const createPayload = {
      restaurantId: restaurant.id,
      ownerId: user.uid,
      ...sanitized,
      moderationStatus: 'pending' as ModerationStatus,
      moderationNote: '',
      isVerified: false,
      isFeatured: false,
      isSponsored: false,
      sponsoredBannerText: '',
      ratingAvg: 0,
      reviewCount: 0,
      metrics: EMPTY_METRICS,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, createPayload);
    return {
      id: restaurant.id,
      ...createPayload,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function trackDiscoveryMetric(
  restaurantId: string,
  metricKey: keyof DiscoveryMetrics
) {
  if (!restaurantId || restaurantId.startsWith('demo_')) return;
  try {
    await updateDoc(doc(db, 'publicProfiles', restaurantId), {
      [`metrics.${metricKey}`]: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking counter update
  }
}

export function subscribeProfileReviews(
  restaurantId: string,
  onData: (reviews: CustomerReview[]) => void
) {
  const path = `publicProfiles/${restaurantId}/reviews`;
  const q = query(
    collection(db, path),
    where('restaurantId', '==', restaurantId),
    where('status', '==', 'published'),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data() as Omit<CustomerReview, 'id'>;
          return { id: d.id, ...data, createdAtMs: toMs(data.createdAt) };
        })
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      onData(list);
    },
    () => onData([])
  );
}

export async function submitVerifiedReview(input: {
  profile: PublicProfile;
  reviewerName: string;
  rating: number;
  comment: string;
  orderNumber?: string;
}): Promise<CustomerReview> {
  const restaurantId = input.profile.restaurantId;
  const reviewerToken = (() => {
    try {
      const existing = localStorage.getItem('ordzo_reviewer_token');
      if (existing) return existing;
      const created = makeId('revtok');
      localStorage.setItem('ordzo_reviewer_token', created);
      return created;
    } catch {
      return makeId('revtok');
    }
  })();

  const currentUid = auth.currentUser?.uid || '';
  if (currentUid && input.profile.ownerId === currentUid) {
    throw new Error('Restaurant owners cannot write customer reviews on their own listing.');
  }

  const valRes = await fetch('/api/reviews/validate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      restaurantId,
      reviewerUid: currentUid,
      reviewerToken,
      orderNumber: input.orderNumber || '',
      rating: input.rating,
      comment: input.comment,
    }),
  });
  const valData = (await valRes.json()) as { ok?: boolean; isVerifiedVisit?: boolean; error?: string };
  if (!valRes.ok) {
    throw new Error(valData.error || 'Could not verify review submission.');
  }

  const cleanRating = Math.max(1, Math.min(5, Math.round(input.rating)));
  const cleanName = input.reviewerName.trim().slice(0, 60) || 'Guest Diner';
  const cleanComment = input.comment.trim().slice(0, FIELD_LIMITS.REVIEW_COMMENT_MAX);
  const cleanOrderNum = (input.orderNumber || '').trim().toUpperCase().slice(0, 24);
  const isVerifiedVisit = Boolean(valData.isVerifiedVisit);
  const reviewId = makeId('rev');

  if (restaurantId.startsWith('demo_')) {
    return {
      id: reviewId,
      restaurantId,
      reviewerId: currentUid || reviewerToken,
      reviewerName: cleanName,
      rating: cleanRating,
      comment: cleanComment,
      verifiedOrderNumber: cleanOrderNum,
      isVerifiedVisit,
      status: 'published',
      createdAtMs: Date.now(),
    };
  }

  const path = `publicProfiles/${restaurantId}/reviews/${reviewId}`;
  try {
    const newCount = (input.profile.reviewCount || 0) + 1;
    const prevSum = (input.profile.ratingAvg || 0) * (input.profile.reviewCount || 0);
    const newAvg = Number(((prevSum + cleanRating) / newCount).toFixed(2));

    const batch = writeBatch(db);
    batch.set(doc(db, 'publicProfiles', restaurantId, 'reviews', reviewId), {
      restaurantId,
      reviewerId: currentUid || reviewerToken,
      reviewerName: cleanName,
      rating: cleanRating,
      comment: cleanComment,
      ...(cleanOrderNum ? { verifiedOrderNumber: cleanOrderNum } : {}),
      isVerifiedVisit,
      status: 'published',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'publicProfiles', restaurantId), {
      ratingAvg: newAvg,
      reviewCount: newCount,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      id: reviewId,
      restaurantId,
      reviewerId: currentUid || reviewerToken,
      reviewerName: cleanName,
      rating: cleanRating,
      comment: cleanComment,
      verifiedOrderNumber: cleanOrderNum,
      isVerifiedVisit,
      status: 'published',
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function replyToReview(restaurantId: string, reviewId: string, ownerReply: string) {
  const path = `publicProfiles/${restaurantId}/reviews/${reviewId}`;
  try {
    await updateDoc(doc(db, 'publicProfiles', restaurantId, 'reviews', reviewId), {
      ownerReply: ownerReply.trim().slice(0, 400),
      ownerRepliedAtIso: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reportReviewOrListing(input: {
  restaurantId: string;
  restaurantName: string;
  reportType: 'review' | 'listing';
  reviewId?: string;
  reason: string;
  details: string;
}) {
  const id = makeId('rpt');
  const reporterId = auth.currentUser?.uid || 'guest_reporter';
  const path = `reviewReports/${id}`;
  try {
    await setDoc(doc(db, 'reviewReports', id), {
      restaurantId: input.restaurantId,
      restaurantName: input.restaurantName.slice(0, 100),
      ...(input.reviewId ? { reviewId: input.reviewId.slice(0, 128) } : {}),
      reportType: input.reportType,
      reason: input.reason.trim().slice(0, 100),
      details: input.details.trim().slice(0, 500),
      reporterId,
      status: 'open',
      adminNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchAllPublicProfilesForAdmin(): Promise<PublicProfile[]> {
  const path = 'publicProfiles';
  try {
    const snap = await getDocs(query(collection(db, path), limit(150)));
    return snap.docs
      .map((d) => {
        const data = d.data() as Omit<PublicProfile, 'id'>;
        return { id: d.id, ...data, createdAtMs: toMs(data.createdAt) };
      })
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminModeratePublicProfile(
  restaurantId: string,
  patch: {
    moderationStatus?: ModerationStatus;
    moderationNote?: string;
    isVerified?: boolean;
    isFeatured?: boolean;
    isSponsored?: boolean;
    sponsoredBannerText?: string;
    published?: boolean;
  }
) {
  const path = `publicProfiles/${restaurantId}`;
  try {
    await updateDoc(doc(db, 'publicProfiles', restaurantId), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeReviewReportsForAdmin(onData: (reports: ListingReport[]) => void) {
  const path = 'reviewReports';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data() as Omit<ListingReport, 'id'>;
          return { id: d.id, ...data, createdAtMs: toMs(data.createdAt) };
        })
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function adminResolveReport(
  reportId: string,
  status: 'open' | 'reviewed' | 'dismissed',
  adminNote: string
) {
  const path = `reviewReports/${reportId}`;
  try {
    await updateDoc(doc(db, 'reviewReports', reportId), {
      status,
      adminNote: adminNote.trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminUpdateReviewStatus(
  restaurantId: string,
  reviewId: string,
  status: 'published' | 'flagged' | 'hidden'
) {
  const path = `publicProfiles/${restaurantId}/reviews/${reviewId}`;
  try {
    await updateDoc(doc(db, 'publicProfiles', restaurantId, 'reviews', reviewId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminDeleteRestaurantCascade(restaurantId: string): Promise<void> {
  const path = `restaurants/${restaurantId}`;
  try {
    // Delete tableSessions and their nested cartItems first
    const sessSnap = await getDocs(collection(db, 'restaurants', restaurantId, 'tableSessions'));
    for (const sDoc of sessSnap.docs) {
      const cartSnap = await getDocs(
        collection(db, 'restaurants', restaurantId, 'tableSessions', sDoc.id, 'cartItems')
      );
      if (!cartSnap.empty) {
        const b = writeBatch(db);
        cartSnap.docs.forEach((c) => b.delete(c.ref));
        await b.commit();
      }
      await deleteDoc(sDoc.ref);
    }

    // Delete standard restaurant subcollections
    const subcols = [
      'categories',
      'menuItems',
      'tables',
      'orders',
      'waiterCalls',
      'customers',
      'loyaltyCheckins',
      'private',
    ];
    for (const colName of subcols) {
      const snap = await getDocs(collection(db, 'restaurants', restaurantId, colName));
      if (!snap.empty) {
        for (let i = 0; i < snap.docs.length; i += 400) {
          const b = writeBatch(db);
          snap.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
          await b.commit();
        }
      }
    }

    // Delete public profile reviews + publicProfile doc
    const reviewsSnap = await getDocs(collection(db, 'publicProfiles', restaurantId, 'reviews'));
    if (!reviewsSnap.empty) {
      for (let i = 0; i < reviewsSnap.docs.length; i += 400) {
        const b = writeBatch(db);
        reviewsSnap.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
        await b.commit();
      }
    }
    await deleteDoc(doc(db, 'publicProfiles', restaurantId)).catch(() => {});

    // Delete matching support tickets and listing reports
    const ticketsSnap = await getDocs(
      query(collection(db, 'supportTickets'), where('restaurantId', '==', restaurantId), limit(100))
    );
    if (!ticketsSnap.empty) {
      const b = writeBatch(db);
      ticketsSnap.docs.forEach((d) => b.delete(d.ref));
      await b.commit();
    }

    const reportsSnap = await getDocs(
      query(collection(db, 'reviewReports'), where('restaurantId', '==', restaurantId), limit(100))
    );
    if (!reportsSnap.empty) {
      const b = writeBatch(db);
      reportsSnap.docs.forEach((d) => b.delete(d.ref));
      await b.commit();
    }

    await deleteDoc(doc(db, 'restaurants', restaurantId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}


