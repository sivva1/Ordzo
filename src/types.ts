export type OrderStatus = 'new' | 'accepted' | 'preparing' | 'ready' | 'served' | 'rejected';
export type WaiterCallStatus = 'pending' | 'acknowledged' | 'resolved';
export type PlanStatus = 'active' | 'trial' | 'grace' | 'suspended';
export type PaymentVerificationStatus = 'unpaid' | 'counter_requested' | 'paid_verified';
export type OrderType = 'dine_in' | 'pickup';
export type DashboardTheme = 'light' | 'dark';

export type BudgetTier = '₹' | '₹₹' | '₹₹₹';
export type ModerationStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type DayOfWeek = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface OpeningHourSlot {
  day: DayOfWeek;
  label: string;
  open: string;
  close: string;
  closed: boolean;
}

export interface ProfileOffer {
  id: string;
  title: string;
  code: string;
  description: string;
}

export interface DiscoveryMetrics {
  impressions: number;
  profileVisits: number;
  contactClicks: number;
  directionClicks: number;
  menuViews: number;
  qrOrdersFromDiscovery: number;
}

export interface PublicProfile {
  id: string;
  restaurantId: string;
  ownerId: string;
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
  moderationStatus: ModerationStatus;
  moderationNote?: string;
  isVerified: boolean;
  isFeatured: boolean;
  isSponsored: boolean;
  sponsoredCampaignRequested?: boolean;
  sponsoredBannerText?: string;
  ratingAvg: number;
  reviewCount: number;
  metrics: DiscoveryMetrics;
  isDemo?: boolean;
  createdAtMs?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomerReview {
  id: string;
  restaurantId: string;
  reviewerId: string;
  reviewerName: string;
  rating: number;
  comment: string;
  verifiedOrderNumber?: string;
  isVerifiedVisit: boolean;
  ownerReply?: string;
  ownerRepliedAtIso?: string;
  status: 'published' | 'flagged' | 'hidden';
  createdAtMs?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ListingReport {
  id: string;
  restaurantId: string;
  restaurantName: string;
  reviewId?: string;
  reportType: 'review' | 'listing';
  reason: string;
  details: string;
  reporterId: string;
  status: 'open' | 'reviewed' | 'dismissed';
  adminNote?: string;
  createdAtMs?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Restaurant {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  cuisine: string;
  city: string;
  tagline: string;
  isActive: boolean;
  isDemo: boolean;
  loyaltyEnabled?: boolean;
  loyaltyPointsPer100?: number;
  loyaltyRepeatDiscountPct?: number;
  loyaltyOfferText?: string;
  defaultPrepMinutes?: number;
  planStatus?: PlanStatus;
  createdAtMs?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SubscriptionPaymentRecord {
  id: string;
  amountInr: number;
  planLabel: string;
  reference: string;
  status: 'paid' | 'pending_verification' | 'failed';
  paidAtIso: string;
}

export interface RestaurantSettings {
  ownerId: string;
  ownerEmail: string;
  phone: string;
  address: string;
  upiId: string;
  gstRate: number;
  gstin?: string;
  planStatus: PlanStatus;
  subscriptionStartIso?: string;
  subscriptionExpiryIso?: string;
  paymentHistory?: SubscriptionPaymentRecord[];
  updatedAt?: unknown;
}

export interface MenuCategory {
  id: string;
  restaurantId: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  categoryId: string;
  name: string;
  description: string;
  price: number;
  imageUrl: string;
  isVeg: boolean;
  isAvailable: boolean;
  prepTimeMinutes: number;
  orderCount: number;
  sortOrder?: number;
  recommendedItemIds?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RestaurantTable {
  id: string;
  restaurantId: string;
  tableNumber: string;
  label: string;
  capacity: number;
  qrToken: string;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TableSession {
  id: string;
  restaurantId: string;
  tableId: string;
  tableNumber: string;
  qrToken: string;
  activeOrderId: string;
  cartLocked?: boolean;
  lockedBy?: string;
  updatedAt?: unknown;
}

export interface CartItem {
  id: string;
  menuItemId: string;
  name: string;
  price: number;
  isVeg: boolean;
  imageUrl: string;
  quantity: number;
  addedBy: string;
  notes: string;
  updatedAt?: unknown;
}

export interface OrderLineItem {
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  addedBy: string;
  notes: string;
}

export interface Order {
  id: string;
  restaurantId: string;
  orderNumber: string;
  orderType?: OrderType;
  tableId: string;
  tableNumber: string;
  tableToken: string;
  customerName: string;
  customerPhone?: string;
  pickupSlotLabel?: string;
  pickupReadyAtIso?: string;
  items: OrderLineItem[];
  subtotal: number;
  discountAmount?: number;
  tax: number;
  total: number;
  estimatedPrepMinutes?: number;
  specialInstructions: string;
  status: OrderStatus;
  paymentStatus?: PaymentVerificationStatus;
  paymentMethod?: 'pay_at_counter' | 'upi_counter' | 'razorpay_online';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  priceDigest: string;
  createdAtMs?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WaiterCall {
  id: string;
  restaurantId: string;
  tableId: string;
  tableNumber: string;
  tableToken: string;
  reason: string;
  status: WaiterCallStatus;
  createdAtMs?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LoyaltyCustomer {
  id: string;
  restaurantId: string;
  name: string;
  phone: string;
  consentGiven: boolean;
  visitCount: number;
  pointsBalance: number;
  totalSpent: number;
  lastOrderNumber?: string;
  createdAtMs?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SupportTicket {
  id: string;
  restaurantId: string;
  restaurantName: string;
  ownerId: string;
  ownerEmail: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved';
  adminNotes?: string;
  createdAtMs?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PlatformPlanConfig {
  dailyPriceInr: number;
  monthlyPriceInr: number;
  yearlyPriceInr: number;
  trialDays: number;
  graceDays: number;
  supportPhone: string;
  supportEmail: string;
  updatedAt?: unknown;
}

export const FIELD_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  SLUG_PATTERN: /^[a-z0-9-]+$/,
  NAME_MAX: 100,
  CITY_MAX: 80,
  LOCALITY_MAX: 80,
  TAGLINE_MAX: 160,
  PROFILE_DESC_MAX: 800,
  CATEGORY_NAME_MAX: 60,
  DESCRIPTION_MAX: 300,
  NOTES_MAX: 160,
  INSTRUCTIONS_MAX: 300,
  CUSTOMER_NAME_MAX: 60,
  ADDED_BY_MAX: 40,
  TABLE_NUMBER_MAX: 20,
  TABLE_LABEL_MAX: 60,
  WAITER_REASON_MAX: 120,
  REVIEW_COMMENT_MAX: 600,
} as const;
