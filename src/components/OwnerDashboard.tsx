import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Award,
  BarChart3,
  BellRing,
  CheckCircle2,
  ChefHat,
  ClipboardList,
  CreditCard,
  Edit3,
  FolderKanban,
  Gift,
  Globe,
  LayoutDashboard,
  LifeBuoy,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  Settings,
  Shield,
  Split,
  Store,
  Sun,
  Trash2,
  Unlock,
  Upload,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { DISH_IMAGES } from '../data/demoData';
import { signOutUser } from '../lib/firebase';
import {
  addCategory,
  addMenuItem,
  addOrAdjustLoyaltyCustomer,
  addTable,
  clearGroupCartItems,
  createSupportTicket,
  deleteCategory,
  deleteMenuItem,
  deleteTable,
  fetchPublicProfileById,
  fetchRestaurantSettings,
  LoyaltyCheckin,
  processLoyaltyCheckinToCustomer,
  recordSubscriptionRenewalRequest,
  regenerateTableQrToken,
  setTableSessionLock,
  subscribeCategories,
  subscribeMenuItems,
  subscribeOwnerLoyaltyCheckins,
  subscribeOwnerLoyaltyCustomers,
  subscribeOwnerOrders,
  subscribeOwnerSupportTickets,
  subscribeOwnerTableSessions,
  subscribeOwnerWaiterCalls,
  subscribeProfileReviews,
  subscribeTables,
  swapCategoryOrder,
  swapMenuItemOrder,
  toggleMenuItemAvailability,
  updateCategory,
  updateMenuItem,
  updateOrderPaymentStatus,
  updateOrderStatus,
  updateRestaurantProfile,
  updateTableDetails,
  updateWaiterCallStatus,
  upsertOwnerPublicProfile,
} from '../lib/firestoreService';
import {
  fetchRazorpayStatus,
  startRazorpaySubscriptionCheckout,
} from '../lib/razorpay';
import {
  CustomerReview,
  DashboardTheme,
  LoyaltyCustomer,
  MenuCategory,
  MenuItem,
  Order,
  OrderStatus,
  PaymentVerificationStatus,
  PlatformPlanConfig,
  PublicProfile,
  Restaurant,
  RestaurantSettings,
  RestaurantTable,
  SupportTicket,
  TableSession,
  WaiterCall,
  WaiterCallStatus,
} from '../types';
import { BillPrintModal } from './BillPrintModal';
import { DishImage } from './DishImage';
import { KitchenDisplay } from './KitchenDisplay';
import { OwnerPromotionsTab } from './OwnerPromotionsTab';
import { OwnerPublicProfileTab } from './OwnerPublicProfileTab';
import { QrCodePreview } from './QrCodePreview';
import { SplitBillModal } from './SplitBillModal';
import { StatusBadge } from './StatusBadge';

type DashboardTab =
  | 'overview'
  | 'orders'
  | 'kds'
  | 'menu'
  | 'categories'
  | 'tables'
  | 'qr'
  | 'waiter'
  | 'group_orders'
  | 'billing'
  | 'analytics'
  | 'customers'
  | 'loyalty'
  | 'public_profile'
  | 'promotions'
  | 'settings'
  | 'subscription';

interface OwnerDashboardProps {
  user: User;
  restaurants: Restaurant[];
  activeRestaurant: Restaurant;
  platformConfig?: PlatformPlanConfig;
  isSuperAdmin?: boolean;
  onOpenSuperAdmin?: () => void;
  onSelectRestaurant: (rest: Restaurant) => void;
  onCreateNewRestaurant: () => void;
  onOpenCustomerTable: (restaurantId: string, tableId: string, token: string) => void;
  onOpenPublicProfile?: (slug: string) => void;
  onBackHome: () => void;
  onRestaurantUpdated: (updated: Restaurant) => void;
}

const IMAGE_PRESETS = [
  { label: 'Paneer Tikka', url: DISH_IMAGES.paneerTikka },
  { label: 'Butter Chicken & Naan', url: DISH_IMAGES.butterChicken },
  { label: 'Masala Dosa', url: DISH_IMAGES.masalaDosa },
  { label: 'Clay-Pot Biryani', url: DISH_IMAGES.biryaniHandi },
  { label: 'Filter Coffee & Cake', url: DISH_IMAGES.chaiDessert },
];

async function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 440;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unsupported'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        if (dataUrl.length > 105000) {
          resolve(canvas.toDataURL('image/jpeg', 0.52));
        } else {
          resolve(dataUrl);
        }
      };
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.readAsDataURL(file);
  });
}

export const OwnerDashboard: React.FC<OwnerDashboardProps> = ({
  user,
  restaurants,
  activeRestaurant,
  platformConfig,
  isSuperAdmin = false,
  onOpenSuperAdmin,
  onSelectRestaurant,
  onCreateNewRestaurant,
  onOpenCustomerTable,
  onOpenPublicProfile,
  onBackHome,
  onRestaurantUpdated,
}) => {
  const [theme, setTheme] = useState<DashboardTheme>(() => {
    try {
      return localStorage.getItem('ordzo_dashboard_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const dark = theme === 'dark';

  const toggleTheme = () => {
    const next: DashboardTheme = dark ? 'light' : 'dark';
    setTheme(next);
    try {
      localStorage.setItem('ordzo_dashboard_theme', next);
    } catch {
      // ignore
    }
  };

  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [tableSessions, setTableSessions] = useState<TableSession[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [waiterCalls, setWaiterCalls] = useState<WaiterCall[]>([]);
  const [customers, setCustomers] = useState<LoyaltyCustomer[]>([]);
  const [loyaltyCheckins, setLoyaltyCheckins] = useState<LoyaltyCheckin[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [settings, setSettings] = useState<RestaurantSettings | null>(null);
  const [publicProfile, setPublicProfile] = useState<PublicProfile | null>(null);
  const [profileReviews, setProfileReviews] = useState<CustomerReview[]>([]);
  const [loading, setLoading] = useState(true);

  const [orderFilter, setOrderFilter] = useState<'all' | OrderStatus>('all');
  const [billOrder, setBillOrder] = useState<Order | null>(null);
  const [splitOrder, setSplitOrder] = useState<Order | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Analytics range filter
  const [analyticsRange, setAnalyticsRange] = useState<'today' | '7d' | '30d' | 'custom'>('30d');
  const [customStartDate, setCustomStartDate] = useState(() => {
    const d = new Date(Date.now() - 14 * 86400000);
    return d.toISOString().slice(0, 10);
  });
  const [customEndDate, setCustomEndDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Category Form State
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCategory, setEditingCategory] = useState<MenuCategory | null>(null);

  // Menu Item Modal State
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [itemForm, setItemForm] = useState<{
    categoryId: string;
    name: string;
    description: string;
    price: string;
    imageUrl: string;
    isVeg: boolean;
    isAvailable: boolean;
    prepTimeMinutes: string;
    recommendedItemIds: string[];
  }>({
    categoryId: '',
    name: '',
    description: '',
    price: '180',
    imageUrl: DISH_IMAGES.paneerTikka,
    isVeg: true,
    isAvailable: true,
    prepTimeMinutes: '12',
    recommendedItemIds: [],
  });

  // Table Form State
  const [tableForm, setTableForm] = useState({ tableNumber: '', label: '', capacity: '4' });
  const [editingTableId, setEditingTableId] = useState<string | null>(null);

  // Customer Manual Add Form
  const [custModalOpen, setCustModalOpen] = useState(false);
  const [custForm, setCustForm] = useState({
    customerId: '',
    name: '',
    phone: '',
    visitCount: '1',
    pointsBalance: '50',
    totalSpent: '500',
  });

  // Loyalty Settings Form State
  const [loyaltyForm, setLoyaltyForm] = useState({
    loyaltyEnabled: activeRestaurant.loyaltyEnabled !== false,
    loyaltyPointsPer100: activeRestaurant.loyaltyPointsPer100 ?? 10,
    loyaltyRepeatDiscountPct: activeRestaurant.loyaltyRepeatDiscountPct ?? 10,
    loyaltyOfferText:
      activeRestaurant.loyaltyOfferText ||
      'Earn 10 pts per ₹100 & get 10% repeat guest reward!',
  });

  // Settings Form State
  const [settingsForm, setSettingsForm] = useState({
    name: activeRestaurant.name,
    cuisine: activeRestaurant.cuisine,
    city: activeRestaurant.city,
    tagline: activeRestaurant.tagline,
    isActive: activeRestaurant.isActive,
    defaultPrepMinutes: activeRestaurant.defaultPrepMinutes ?? 15,
    phone: '',
    address: '',
    upiId: '',
    gstRate: 5,
    gstin: '',
  });

  // Subscription Renewal & Support Ticket Forms
  const [renewalPlan, setRenewalPlan] = useState<'monthly' | 'yearly'>('monthly');
  const [renewalRef, setRenewalRef] = useState('');
  const [razorpayConfigured, setRazorpayConfigured] = useState(false);
  const [razorpayBusy, setRazorpayBusy] = useState(false);
  const [razorpayError, setRazorpayError] = useState<string | null>(null);
  const [ticketForm, setTicketForm] = useState({ subject: '', message: '' });

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  useEffect(() => {
    setLoading(true);
    const unsubCats = subscribeCategories(activeRestaurant.id, setCategories);
    const unsubItems = subscribeMenuItems(activeRestaurant.id, setMenuItems);
    const unsubTables = subscribeTables(activeRestaurant.id, setTables);
    const unsubSessions = subscribeOwnerTableSessions(activeRestaurant.id, setTableSessions);
    const unsubOrders = subscribeOwnerOrders(activeRestaurant.id, (list) => {
      setOrders(list);
      setLoading(false);
    });
    const unsubWaiter = subscribeOwnerWaiterCalls(activeRestaurant.id, setWaiterCalls);
    const unsubCustomers = subscribeOwnerLoyaltyCustomers(activeRestaurant.id, setCustomers);
    const unsubCheckins = subscribeOwnerLoyaltyCheckins(activeRestaurant.id, setLoyaltyCheckins);
    const unsubTickets = subscribeOwnerSupportTickets(user.uid, setSupportTickets);
    const unsubReviews = subscribeProfileReviews(activeRestaurant.id, setProfileReviews);

    setLoyaltyForm({
      loyaltyEnabled: activeRestaurant.loyaltyEnabled !== false,
      loyaltyPointsPer100: activeRestaurant.loyaltyPointsPer100 ?? 10,
      loyaltyRepeatDiscountPct: activeRestaurant.loyaltyRepeatDiscountPct ?? 10,
      loyaltyOfferText:
        activeRestaurant.loyaltyOfferText ||
        'Earn 10 pts per ₹100 & get 10% repeat guest reward!',
    });

    fetchPublicProfileById(activeRestaurant.id)
      .then((prof) => setPublicProfile(prof))
      .catch(() => setPublicProfile(null));

    fetchRazorpayStatus()
      .then((s) => setRazorpayConfigured(s.configured))
      .catch(() => setRazorpayConfigured(false));

    fetchRestaurantSettings(activeRestaurant.id).then((s) => {
      setSettings(s);
      setSettingsForm({
        name: activeRestaurant.name,
        cuisine: activeRestaurant.cuisine,
        city: activeRestaurant.city,
        tagline: activeRestaurant.tagline,
        isActive: activeRestaurant.isActive,
        defaultPrepMinutes: activeRestaurant.defaultPrepMinutes ?? 15,
        phone: s?.phone || '',
        address: s?.address || '',
        upiId: s?.upiId || '',
        gstRate: s?.gstRate ?? 5,
        gstin: s?.gstin || '',
      });
    });

    return () => {
      unsubCats();
      unsubItems();
      unsubTables();
      unsubSessions();
      unsubOrders();
      unsubWaiter();
      unsubCustomers();
      unsubCheckins();
      unsubTickets();
      unsubReviews();
    };
  }, [activeRestaurant, user.uid]);

  // Overview metrics
  const overviewMetrics = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayMs = startOfToday.getTime();

    const todaysOrders = orders.filter((o) => (o.createdAtMs || 0) >= todayMs);
    const validTodays = todaysOrders.filter((o) => o.status !== 'rejected');
    const todaysSales = validTodays.reduce((sum, o) => sum + o.total, 0);
    const activeOrdersCount = orders.filter((o) =>
      ['new', 'accepted', 'preparing', 'ready'].includes(o.status)
    ).length;
    const completedOrdersCount = orders.filter((o) => o.status === 'served').length;
    const totalRevenue = orders
      .filter((o) => o.status !== 'rejected')
      .reduce((sum, o) => sum + o.total, 0);

    const dishTally = new Map<string, { name: string; qty: number; revenue: number }>();
    orders
      .filter((o) => o.status !== 'rejected')
      .forEach((o) => {
        o.items.forEach((it) => {
          const cur = dishTally.get(it.name) || { name: it.name, qty: 0, revenue: 0 };
          cur.qty += it.quantity;
          cur.revenue += it.lineTotal;
          dishTally.set(it.name, cur);
        });
      });

    const popularDishes = Array.from(dishTally.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5);

    return {
      todaysOrdersCount: todaysOrders.length,
      todaysSales,
      activeOrdersCount,
      completedOrdersCount,
      totalRevenue,
      popularDishes,
    };
  }, [orders]);

  // Comprehensive Filtered Analytics
  const analyticsData = useMemo(() => {
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    let startMs = 0;
    let endMs = now + 86400000;
    if (analyticsRange === 'today') {
      startMs = startOfToday.getTime();
    } else if (analyticsRange === '7d') {
      startMs = now - 7 * 86400000;
    } else if (analyticsRange === '30d') {
      startMs = now - 30 * 86400000;
    } else {
      startMs = new Date(customStartDate + 'T00:00:00').getTime() || 0;
      endMs = new Date(customEndDate + 'T23:59:59').getTime() || now;
    }

    const inRange = orders.filter((o) => {
      const t = o.createdAtMs || 0;
      return t >= startMs && t <= endMs;
    });
    const valid = inRange.filter((o) => o.status !== 'rejected');
    const cancelledCount = inRange.filter((o) => o.status === 'rejected').length;
    const totalSales = valid.reduce((s, o) => s + o.total, 0);
    const aov = valid.length > 0 ? Math.round(totalSales / valid.length) : 0;

    // Dish counts including 0-order catalog items
    const itemCounts = new Map<string, { name: string; qty: number; revenue: number }>();
    menuItems.forEach((m) => {
      itemCounts.set(m.id, { name: m.name, qty: 0, revenue: 0 });
    });
    valid.forEach((o) => {
      o.items.forEach((it) => {
        const cur = itemCounts.get(it.menuItemId) || { name: it.name, qty: 0, revenue: 0 };
        cur.qty += it.quantity;
        cur.revenue += it.lineTotal;
        itemCounts.set(it.menuItemId, cur);
      });
    });

    const allDishStats = Array.from(itemCounts.values());
    const mostOrdered = [...allDishStats].sort((a, b) => b.qty - a.qty).slice(0, 5);
    const leastOrdered = [...allDishStats].sort((a, b) => a.qty - b.qty).slice(0, 5);

    // Peak hours
    const hourBuckets = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }));
    valid.forEach((o) => {
      if (o.createdAtMs) {
        const h = new Date(o.createdAtMs).getHours();
        hourBuckets[h].count += 1;
      }
    });
    const peakHours = hourBuckets.filter((b) => b.count > 0 || (b.hour >= 11 && b.hour <= 22));

    // Table-wise sales
    const tableMap = new Map<string, { tableNumber: string; orders: number; sales: number }>();
    valid.forEach((o) => {
      const cur = tableMap.get(o.tableNumber) || {
        tableNumber: o.tableNumber,
        orders: 0,
        sales: 0,
      };
      cur.orders += 1;
      cur.sales += o.total;
      tableMap.set(o.tableNumber, cur);
    });
    const tableSales = Array.from(tableMap.values()).sort((a, b) => b.sales - a.sales);

    // Daily trend
    const dailyMap = new Map<string, { dateLabel: string; orders: number; sales: number; sortKey: string }>();
    valid.forEach((o) => {
      const d = new Date(o.createdAtMs || Date.now());
      const sortKey = d.toISOString().slice(0, 10);
      const dateLabel = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
      const cur = dailyMap.get(sortKey) || { dateLabel, orders: 0, sales: 0, sortKey };
      cur.orders += 1;
      cur.sales += o.total;
      dailyMap.set(sortKey, cur);
    });
    const dailyTrend = Array.from(dailyMap.values())
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
      .slice(-10);

    return {
      totalOrders: inRange.length,
      validOrders: valid.length,
      cancelledCount,
      totalSales,
      aov,
      mostOrdered,
      leastOrdered,
      peakHours,
      tableSales,
      dailyTrend,
    };
  }, [orders, menuItems, analyticsRange, customStartDate, customEndDate]);

  const pendingWaiterCalls = waiterCalls.filter((c) => c.status !== 'resolved');

  const handleStatusChange = async (orderId: string, status: OrderStatus) => {
    await updateOrderStatus(activeRestaurant.id, orderId, status);
    showToast(`Order marked ${status}.`);
  };

  const handlePaymentVerification = async (
    orderId: string,
    paymentStatus: PaymentVerificationStatus,
    paymentMethod: 'pay_at_counter' | 'upi_counter' = 'pay_at_counter'
  ) => {
    await updateOrderPaymentStatus(activeRestaurant.id, orderId, paymentStatus, paymentMethod);
    showToast(
      paymentStatus === 'paid_verified'
        ? 'Bill verified as paid at counter.'
        : 'Counter settlement status updated.'
    );
  };

  const handleWaiterStatusChange = async (callId: string, status: WaiterCallStatus) => {
    await updateWaiterCallStatus(activeRestaurant.id, callId, status);
    showToast(`Waiter call marked ${status}.`);
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    if (editingCategory) {
      await updateCategory(
        activeRestaurant.id,
        editingCategory.id,
        newCategoryName,
        editingCategory.sortOrder,
        editingCategory.isActive
      );
      setEditingCategory(null);
      showToast('Category updated.');
    } else {
      await addCategory(activeRestaurant.id, newCategoryName, categories.length + 1);
      showToast('Category created.');
    }
    setNewCategoryName('');
  };

  const openCreateItemModal = () => {
    setEditingItem(null);
    setItemForm({
      categoryId: categories[0]?.id || '',
      name: '',
      description: '',
      price: '180',
      imageUrl: DISH_IMAGES.paneerTikka,
      isVeg: true,
      isAvailable: true,
      prepTimeMinutes: '12',
      recommendedItemIds: [],
    });
    setItemModalOpen(true);
  };

  const openEditItemModal = (item: MenuItem) => {
    setEditingItem(item);
    setItemForm({
      categoryId: item.categoryId,
      name: item.name,
      description: item.description,
      price: String(item.price),
      imageUrl: item.imageUrl || DISH_IMAGES.paneerTikka,
      isVeg: item.isVeg,
      isAvailable: item.isAvailable,
      prepTimeMinutes: String(item.prepTimeMinutes),
      recommendedItemIds: item.recommendedItemIds || [],
    });
    setItemModalOpen(true);
  };

  const handleImageFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setItemForm((prev) => ({ ...prev, imageUrl: dataUrl }));
      showToast('Photo compressed & ready.');
    } catch {
      showToast('Could not process image. Try a JPEG/PNG file.');
    }
  };

  const handleSaveMenuItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemForm.categoryId) {
      showToast('Create a category first before adding dishes.');
      return;
    }
    const payload = {
      categoryId: itemForm.categoryId,
      name: itemForm.name,
      description: itemForm.description,
      price: Number(itemForm.price) || 100,
      imageUrl: itemForm.imageUrl,
      isVeg: itemForm.isVeg,
      isAvailable: itemForm.isAvailable,
      prepTimeMinutes: Number(itemForm.prepTimeMinutes) || 12,
      sortOrder: editingItem?.sortOrder ?? menuItems.length + 1,
      recommendedItemIds: itemForm.recommendedItemIds,
    };
    if (editingItem) {
      await updateMenuItem(activeRestaurant.id, editingItem.id, payload);
      showToast('Dish updated.');
    } else {
      await addMenuItem(activeRestaurant.id, payload);
      showToast('Dish added to menu.');
    }
    setItemModalOpen(false);
  };

  const handleSaveTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tableForm.tableNumber.trim()) return;
    if (editingTableId) {
      const existing = tables.find((t) => t.id === editingTableId);
      await updateTableDetails(activeRestaurant.id, editingTableId, {
        tableNumber: tableForm.tableNumber,
        label: tableForm.label || `Table ${tableForm.tableNumber}`,
        capacity: Number(tableForm.capacity) || 4,
        isActive: existing ? existing.isActive : true,
      });
      setEditingTableId(null);
      showToast('Table updated.');
    } else {
      await addTable(activeRestaurant.id, {
        tableNumber: tableForm.tableNumber,
        label: tableForm.label || `Table ${tableForm.tableNumber}`,
        capacity: Number(tableForm.capacity) || 4,
      });
      showToast('Table & QR code generated.');
    }
    setTableForm({ tableNumber: '', label: '', capacity: '4' });
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateRestaurantProfile(activeRestaurant.id, {
      ...settingsForm,
      ...loyaltyForm,
    });
    onRestaurantUpdated({
      ...activeRestaurant,
      name: settingsForm.name,
      cuisine: settingsForm.cuisine,
      city: settingsForm.city,
      tagline: settingsForm.tagline,
      isActive: settingsForm.isActive,
      defaultPrepMinutes: settingsForm.defaultPrepMinutes,
      ...loyaltyForm,
    });
    showToast('Settings saved.');
  };

  const handleSaveLoyaltyConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateRestaurantProfile(activeRestaurant.id, {
      ...settingsForm,
      ...loyaltyForm,
    });
    onRestaurantUpdated({
      ...activeRestaurant,
      ...loyaltyForm,
    });
    showToast('Loyalty settings saved.');
  };

  const handleProcessCheckin = async (checkin: LoyaltyCheckin) => {
    const ptsRate = activeRestaurant.loyaltyPointsPer100 ?? 10;
    const earned = Math.floor((checkin.orderTotal / 100) * ptsRate);
    await processLoyaltyCheckinToCustomer({
      restaurantId: activeRestaurant.id,
      checkin,
      pointsEarned: earned,
      existingCustomers: customers,
    });
    showToast(`${checkin.name} saved (+${earned} pts).`);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!custForm.name.trim() || custForm.phone.trim().length < 7) return;
    await addOrAdjustLoyaltyCustomer(activeRestaurant.id, {
      customerId: custForm.customerId || undefined,
      name: custForm.name,
      phone: custForm.phone,
      visitCount: Number(custForm.visitCount) || 1,
      pointsBalance: Number(custForm.pointsBalance) || 0,
      totalSpent: Number(custForm.totalSpent) || 0,
    });
    setCustModalOpen(false);
    showToast('Customer loyalty record updated.');
  };

  const handleRecordRenewal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewalRef.trim()) return;
    const monthly = platformConfig?.monthlyPriceInr ?? 30;
    const yearly = platformConfig?.yearlyPriceInr ?? 365;
    const amountInr = renewalPlan === 'yearly' ? yearly : monthly;
    const planLabel = renewalPlan === 'yearly' ? `Annual Plan (₹${yearly}/yr)` : `Monthly Plan (₹${monthly}/mo)`;
    const nextHistory = await recordSubscriptionRenewalRequest(
      activeRestaurant.id,
      settings?.paymentHistory || [],
      { amountInr, planLabel, reference: renewalRef }
    );
    if (settings) {
      setSettings({ ...settings, paymentHistory: nextHistory });
    }
    setRenewalRef('');
    showToast('Renewal reference submitted for verification.');
  };

  const handleRazorpayCheckout = async () => {
    setRazorpayError(null);
    setRazorpayBusy(true);
    try {
      const result = await startRazorpaySubscriptionCheckout({
        restaurantId: activeRestaurant.id,
        restaurantName: activeRestaurant.name,
        planType: renewalPlan,
        ownerPhone: settings?.phone,
      });

      if (result.activatedDirectly) {
        const refreshed = await fetchRestaurantSettings(activeRestaurant.id);
        if (refreshed) setSettings(refreshed);
        onRestaurantUpdated({ ...activeRestaurant, planStatus: 'active', isActive: true });
        showToast(`Payment verified (${result.paymentId}). Subscription active!`);
      } else {
        const nextHistory = await recordSubscriptionRenewalRequest(
          activeRestaurant.id,
          settings?.paymentHistory || [],
          {
            amountInr: result.amountInr,
            planLabel: result.planLabel,
            reference: `RZP:${result.paymentId} | ${result.orderId}`,
          }
        );
        if (settings) {
          setSettings({ ...settings, paymentHistory: nextHistory });
        }
        showToast(`Razorpay payment verified (${result.paymentId}) & logged!`);
      }
    } catch (err) {
      setRazorpayError(err instanceof Error ? err.message : 'Unable to complete Razorpay checkout.');
    } finally {
      setRazorpayBusy(false);
    }
  };

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketForm.subject.trim() || !ticketForm.message.trim()) return;
    await createSupportTicket({
      restaurantId: activeRestaurant.id,
      restaurantName: activeRestaurant.name,
      subject: ticketForm.subject,
      message: ticketForm.message,
    });
    setTicketForm({ subject: '', message: '' });
    showToast('Support ticket sent to Ordzo team.');
  };

  const buildTableUrl = (table: RestaurantTable) => {
    const base = window.location.origin;
    return `${base}/#/menu/${activeRestaurant.id}/${table.id}?t=${encodeURIComponent(table.qrToken)}`;
  };

  if (activeTab === 'kds') {
    return (
      <>
        <KitchenDisplay
          restaurantName={activeRestaurant.name}
          orders={orders}
          waiterCalls={waiterCalls}
          onUpdateStatus={handleStatusChange}
          onUpdateWaiterCall={handleWaiterStatusChange}
          onPrintBill={(order) => setBillOrder(order)}
          onBack={() => setActiveTab('overview')}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
        {billOrder && (
          <BillPrintModal
            order={billOrder}
            restaurant={activeRestaurant}
            settings={settings}
            onClose={() => setBillOrder(null)}
          />
        )}
      </>
    );
  }

  const NAV_ITEMS: Array<{
    id: DashboardTab;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Overview', Icon: LayoutDashboard },
    {
      id: 'orders',
      label: 'Live Orders',
      Icon: ClipboardList,
      badge: orders.filter((o) => o.status === 'new').length,
    },
    { id: 'kds', label: 'Kitchen Display', Icon: ChefHat },
    { id: 'menu', label: 'Menu Management', Icon: UtensilsCrossed },
    { id: 'categories', label: 'Categories', Icon: FolderKanban },
    { id: 'tables', label: 'Table Management', Icon: Store },
    { id: 'qr', label: 'QR Code Generator', Icon: QrCode },
    {
      id: 'waiter',
      label: 'Waiter Requests',
      Icon: BellRing,
      badge: pendingWaiterCalls.length,
    },
    {
      id: 'group_orders',
      label: 'Group Orders',
      Icon: Users,
      badge: tableSessions.filter((s) => s.cartLocked).length,
    },
    { id: 'billing', label: 'Billing & Split', Icon: Receipt },
    { id: 'analytics', label: 'Analytics', Icon: BarChart3 },
    {
      id: 'customers',
      label: 'Customers',
      Icon: Users,
      badge: loyaltyCheckins.length,
    },
    { id: 'loyalty', label: 'Loyalty', Icon: Award },
    { id: 'public_profile', label: 'My Public Profile', Icon: Globe },
    { id: 'promotions', label: 'Promotions & Reach', Icon: Megaphone },
    { id: 'settings', label: 'Restaurant Settings', Icon: Settings },
    { id: 'subscription', label: 'Subscription', Icon: CreditCard },
  ];

  const filteredOrders =
    orderFilter === 'all' ? orders : orders.filter((o) => o.status === orderFilter);

  const cardSurface = dark ? 'bg-[#1D1D20] border-[#2C2C32]' : 'bg-[#FFFDF9] border-[#E7E2D8]';
  const mutedText = dark ? 'text-stone-400' : 'text-stone-600';
  const inputSurface = dark
    ? 'bg-[#26262B] border-[#35353D] text-stone-100 placeholder:text-stone-500'
    : 'bg-white border-[#E2DCD0] text-[#1C1917]';
  const borderSub = dark ? 'border-[#2C2C32]' : 'border-[#E7E2D8]';
  const divideSub = dark ? 'divide-[#2C2C32]' : 'divide-[#EFECE4]';
  const accentText = dark ? 'text-amber-400' : 'text-[#B45309]';

  const expiryMs = settings?.subscriptionExpiryIso
    ? new Date(settings.subscriptionExpiryIso).getTime()
    : null;
  const daysLeft = expiryMs ? Math.ceil((expiryMs - Date.now()) / 86400000) : null;
  const currentPlanStatus = settings?.planStatus || activeRestaurant.planStatus || 'trial';

  return (
    <div
      className={`min-h-screen w-full max-w-full overflow-x-clip flex transition-colors ${
        dark ? 'bg-[#141416] text-stone-100' : 'bg-[#FAF8F5] text-[#1C1917]'
      }`}
    >
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-zinc-950/50 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 border-r flex flex-col transition-transform duration-150 lg:static lg:translate-x-0 ${cardSurface} ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className={`h-16 px-5 border-b flex items-center justify-between ${borderSub}`}>
          <button
            type="button"
            onClick={onBackHome}
            className="font-display text-lg font-extrabold tracking-tight cursor-pointer"
          >
            Ordzo
          </button>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className={`lg:hidden p-1.5 ${mutedText}`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Restaurant Switcher */}
        <div className={`p-4 border-b ${borderSub}`}>
          <label className={`block text-xs font-medium mb-1.5 ${mutedText}`}>Active Outlet</label>
          <select
            value={activeRestaurant.id}
            onChange={(e) => {
              const found = restaurants.find((r) => r.id === e.target.value);
              if (found) onSelectRestaurant(found);
            }}
            className={`w-full px-3 py-2 rounded-lg border text-sm font-semibold focus:outline-none focus:border-amber-500 ${inputSurface}`}
          >
            {restaurants.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onCreateNewRestaurant}
            className={`mt-2 w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed text-xs font-medium hover:border-amber-500 hover:text-[#B45309] transition-colors cursor-pointer ${
              dark ? 'border-zinc-700 text-zinc-300' : 'border-zinc-300 text-zinc-600'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            Add Another Outlet
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.Icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileNavOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#FACC15] text-[#18181B] font-semibold'
                    : dark
                    ? 'text-zinc-300 hover:bg-zinc-800/70'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-[#18181B]'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-[#18181B] text-[#FACC15] tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

          {isSuperAdmin && onOpenSuperAdmin && (
            <button
              type="button"
              onClick={onOpenSuperAdmin}
              className={`mt-2 w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold border cursor-pointer ${
                dark
                  ? 'border-amber-700 bg-amber-950/50 text-amber-300'
                  : 'border-amber-200 bg-amber-50 text-[#B45309]'
              }`}
            >
              <Shield className="w-4 h-4 shrink-0" />
              <span className="truncate">Super Admin Console</span>
            </button>
          )}
        </nav>

        <div className={`p-4 border-t ${borderSub}`}>
          <div className={`text-xs truncate mb-2 ${mutedText}`}>{user.email}</div>
          <button
            type="button"
            onClick={() => signOutUser()}
            className={`w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
              dark
                ? 'border-zinc-700 text-zinc-300 hover:bg-zinc-800'
                : 'border-zinc-200 text-zinc-700 hover:bg-zinc-50'
            }`}
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 w-full">
        <header
          className={`h-16 border-b px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 ${cardSurface}`}
        >
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className={`lg:hidden p-2 rounded-lg border shrink-0 ${
                dark ? 'border-zinc-700 text-zinc-200' : 'border-zinc-200 text-zinc-700'
              }`}
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className={`text-xs sm:text-sm truncate min-w-0 ${mutedText}`}>
              <span className="hidden sm:inline">{activeRestaurant.name}</span>
              <span className="hidden sm:inline mx-2" aria-hidden="true">
                /
              </span>
              <span className={`font-semibold ${dark ? 'text-white' : 'text-[#18181B]'}`}>
                {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle dashboard light/dark theme"
              className={`p-2 rounded-lg border cursor-pointer ${
                dark
                  ? 'border-zinc-700 text-amber-300 hover:bg-zinc-800'
                  : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50'
              }`}
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            {tables[0] && (
              <button
                type="button"
                onClick={() =>
                  onOpenCustomerTable(activeRestaurant.id, tables[0].id, tables[0].qrToken)
                }
                className={`px-2.5 sm:px-3.5 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  dark
                    ? 'border-zinc-700 text-zinc-200 hover:bg-zinc-800'
                    : 'border-zinc-200 text-[#18181B] hover:bg-zinc-50'
                }`}
              >
                <span className="hidden sm:inline">Preview Customer </span>Menu
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('kds')}
              className="px-2.5 sm:px-3.5 py-2 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="hidden sm:inline">Kitchen Display</span>
              <span className="sm:hidden">Kitchen</span>
            </button>
          </div>
        </header>

        {toast && (
          <div className="fixed bottom-5 right-5 z-50 bg-[#18181B] text-white px-4 py-2.5 rounded-xl text-xs font-medium shadow-lg flex items-center gap-2 border border-zinc-700">
            <CheckCircle2 className="w-4 h-4 text-[#FACC15]" />
            <span>{toast}</span>
          </div>
        )}

        <main className="flex-1 p-3 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6 min-w-0">
          {/* Subscription Grace / Expiry Alert */}
          {(currentPlanStatus === 'grace' ||
            currentPlanStatus === 'suspended' ||
            (daysLeft !== null && daysLeft <= 5)) && (
            <div
              className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
                dark
                  ? 'bg-amber-950/40 border-amber-800 text-amber-200'
                  : 'bg-amber-50 border-amber-200 text-amber-950'
              }`}
            >
              <div className="text-xs sm:text-sm">
                <span className="font-bold">Plan Status: {currentPlanStatus.toUpperCase()}</span>
                {daysLeft !== null && (
                  <span className="ml-2">
                    ({daysLeft > 0 ? `${daysLeft} days remaining` : 'Renewal due'})
                  </span>
                )}{' '}
                · Flat ₹{platformConfig?.dailyPriceInr ?? 1}/day (₹
                {platformConfig?.monthlyPriceInr ?? 30}/month).
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('subscription')}
                className="px-3 py-1.5 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-xs font-semibold cursor-pointer"
              >
                Manage Plan
              </button>
            </div>
          )}

          {/* Active Waiter Calls Banner */}
          {pendingWaiterCalls.length > 0 && activeTab !== 'waiter' && (
            <div
              className={`border rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 ${
                dark ? 'bg-amber-950/30 border-amber-800' : 'bg-amber-50 border-amber-200'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <BellRing className="w-5 h-5 text-amber-600 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">
                    {pendingWaiterCalls.length} Active Waiter Request
                    {pendingWaiterCalls.length > 1 ? 's' : ''}
                  </div>
                  <div className={`text-xs ${dark ? 'text-amber-200/80' : 'text-amber-800'}`}>
                    {pendingWaiterCalls
                      .map((c) => `Table ${c.tableNumber}: ${c.reason}`)
                      .join(' · ')}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {pendingWaiterCalls.slice(0, 3).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleWaiterStatusChange(c.id, 'resolved')}
                    className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                  >
                    Resolve Table {c.tableNumber}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 1. OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {loading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className={`h-28 border rounded-xl animate-pulse ${cardSurface}`} />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className={`border rounded-xl p-5 min-w-0 ${cardSurface}`}>
                    <div className={`text-xs font-medium ${mutedText}`}>Today&apos;s Orders</div>
                    <div className="font-mono text-3xl font-bold mt-2 tabular-nums">
                      {overviewMetrics.todaysOrdersCount}
                    </div>
                  </div>
                  <div className={`border rounded-xl p-5 min-w-0 ${cardSurface}`}>
                    <div className={`text-xs font-medium ${mutedText}`}>Today&apos;s Sales</div>
                    <div className={`font-mono text-3xl font-bold mt-2 tabular-nums ${accentText}`}>
                      ₹{overviewMetrics.todaysSales}
                    </div>
                  </div>
                  <div className={`border rounded-xl p-5 min-w-0 ${cardSurface}`}>
                    <div className={`text-xs font-medium ${mutedText}`}>Active Orders</div>
                    <div className="font-mono text-3xl font-bold mt-2 tabular-nums">
                      {overviewMetrics.activeOrdersCount}
                    </div>
                  </div>
                  <div className={`border rounded-xl p-5 min-w-0 ${cardSurface}`}>
                    <div className={`text-xs font-medium ${mutedText}`}>Completed Orders</div>
                    <div className="font-mono text-3xl font-bold mt-2 tabular-nums">
                      {overviewMetrics.completedOrdersCount}
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className={`lg:col-span-8 min-w-0 border rounded-xl overflow-hidden ${cardSurface}`}>
                  <div className={`px-5 py-4 border-b flex items-center justify-between ${borderSub}`}>
                    <h2 className="font-display text-base font-semibold">Recent Orders</h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('orders')}
                      className={`text-xs font-medium cursor-pointer ${accentText}`}
                    >
                      View All
                    </button>
                  </div>
                  {orders.length === 0 ? (
                    <div className="p-10 text-center">
                      <p className={`text-sm mb-4 ${mutedText}`}>
                        No orders yet. Scan one of your table QR codes to test your first order.
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('qr')}
                        className="px-4 py-2 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-xs font-semibold cursor-pointer"
                      >
                        Go to QR Generator
                      </button>
                    </div>
                  ) : (
                    <div className={`divide-y ${divideSub}`}>
                      {orders.slice(0, 6).map((order) => (
                        <div
                          key={order.id}
                          className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-sm font-semibold">
                                {order.orderNumber}
                              </span>
                              {order.orderType === 'pickup' ? (
                                <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold uppercase">
                                  Pack &amp; Pickup · Prepaid
                                </span>
                              ) : (
                                <span className={`text-xs ${mutedText}`}>
                                  · Table {order.tableNumber}
                                </span>
                              )}
                              <span className={`text-xs ${mutedText}`}>· {order.customerName}</span>
                            </div>
                            <div className={`text-xs mt-0.5 break-words ${mutedText}`}>
                              {order.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                            </div>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="font-mono text-sm font-semibold tabular-nums">
                              ₹{order.total}
                            </span>
                            <StatusBadge status={order.status} />
                            {order.status !== 'rejected' && (
                              <button
                                type="button"
                                onClick={() => setBillOrder(order)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer ${borderSub}`}
                              >
                                <Printer className="w-3.5 h-3.5" />
                                Bill
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className={`lg:col-span-4 min-w-0 border rounded-xl overflow-hidden ${cardSurface}`}>
                  <div className={`px-5 py-4 border-b ${borderSub}`}>
                    <h2 className="font-display text-base font-semibold">Popular Food Items</h2>
                  </div>
                  {overviewMetrics.popularDishes.length === 0 ? (
                    <div className={`p-8 text-center text-xs ${mutedText}`}>
                      Top-selling dishes will appear here as orders arrive.
                    </div>
                  ) : (
                    <div className={`divide-y ${divideSub}`}>
                      {overviewMetrics.popularDishes.map((dish, idx) => (
                        <div key={dish.name} className="px-5 py-3.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-medium truncate">
                              {idx + 1}. {dish.name}
                            </div>
                            <div className={`text-xs font-mono tabular-nums ${mutedText}`}>
                              {dish.qty} ordered
                            </div>
                          </div>
                          <span className={`font-mono text-sm font-semibold tabular-nums shrink-0 ${accentText}`}>
                            ₹{dish.revenue}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 2. LIVE ORDERS TAB */}
          {activeTab === 'orders' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className={`flex flex-wrap items-center gap-1.5 border p-1 rounded-lg max-w-full ${cardSurface}`}>
                  {(['all', 'new', 'accepted', 'preparing', 'ready', 'served', 'rejected'] as const).map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setOrderFilter(st)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer ${
                          orderFilter === st
                            ? 'bg-[#FACC15] text-[#18181B] font-semibold'
                            : `${mutedText} hover:opacity-80`
                        }`}
                      >
                        {st}
                      </button>
                    )
                  )}
                </div>
              </div>

              {filteredOrders.length === 0 ? (
                <div className={`border rounded-xl p-12 text-center text-sm ${cardSurface} ${mutedText}`}>
                  No orders matching this filter.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredOrders.map((order) => (
                    <div
                      key={order.id}
                      className={`border rounded-xl p-4 sm:p-5 flex flex-col justify-between min-w-0 ${cardSurface}`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3 mb-3">
                          <div className="min-w-0">
                            <div className="font-mono text-base font-bold flex flex-wrap items-center gap-2">
                              <span>
                                {order.orderType === 'pickup'
                                  ? 'Pack & Pickup'
                                  : `Table ${order.tableNumber}`}{' '}
                                · {order.orderNumber}
                              </span>
                              {order.orderType === 'pickup' && (
                                <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold uppercase tracking-wider font-sans">
                                  PREPAID ONLINE
                                </span>
                              )}
                            </div>
                            <div className={`text-xs mt-0.5 truncate ${mutedText}`}>
                              {order.customerName}
                              {order.customerPhone ? ` (${order.customerPhone})` : ''} ·{' '}
                              {order.pickupSlotLabel ? `${order.pickupSlotLabel} · ` : ''}
                              {order.createdAtMs
                                ? new Date(order.createdAtMs).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : 'Just now'}
                            </div>
                          </div>
                          <StatusBadge status={order.status} />
                        </div>

                        <ul className={`space-y-1.5 border-y py-3 my-3 ${borderSub}`}>
                          {order.items.map((it, idx) => (
                            <li key={`${it.menuItemId}-${idx}`} className="text-sm">
                              <div className="flex justify-between gap-2">
                                <span className="min-w-0 break-words">
                                  <span className={`font-mono font-semibold ${accentText}`}>
                                    {it.quantity}×
                                  </span>{' '}
                                  {it.name}
                                  {it.addedBy && (
                                    <span className={`text-xs ml-1.5 ${mutedText}`}>
                                      ({it.addedBy})
                                    </span>
                                  )}
                                </span>
                                <span className="font-mono tabular-nums shrink-0">
                                  ₹{it.lineTotal}
                                </span>
                              </div>
                              {it.notes && (
                                <div className="text-xs text-amber-600 pl-6 mt-0.5 break-words">
                                  Prep: {it.notes}
                                </div>
                              )}
                            </li>
                          ))}
                        </ul>

                        {order.specialInstructions && (
                          <div
                            className={`p-2.5 rounded-lg border text-xs mb-3 break-words ${
                              dark
                                ? 'bg-amber-950/40 border-amber-700/60 text-amber-200'
                                : 'bg-amber-50 border-amber-200 text-amber-900'
                            }`}
                          >
                            Dining &amp; Prep Preference: {order.specialInstructions}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                        <div className="font-mono text-sm font-bold tabular-nums">
                          Total ₹{order.total}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {order.status !== 'rejected' && (
                            <button
                              type="button"
                              onClick={() => setBillOrder(order)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${borderSub}`}
                            >
                              <Printer className="w-3.5 h-3.5" />
                              GST Bill
                            </button>
                          )}
                          {order.status === 'new' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleStatusChange(order.id, 'rejected')}
                                className="px-3 py-1.5 rounded-lg border border-red-300 text-red-600 text-xs font-semibold cursor-pointer"
                              >
                                Reject
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStatusChange(order.id, 'accepted')}
                                className="px-3.5 py-1.5 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-xs font-semibold cursor-pointer"
                              >
                                Accept
                              </button>
                            </>
                          )}
                          {order.status === 'accepted' && (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(order.id, 'preparing')}
                              className="px-3.5 py-1.5 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-xs font-semibold cursor-pointer"
                            >
                              Mark Preparing
                            </button>
                          )}
                          {order.status === 'preparing' && (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(order.id, 'ready')}
                              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              Mark Ready
                            </button>
                          )}
                          {order.status === 'ready' && (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(order.id, 'served')}
                              className="px-3.5 py-1.5 rounded-lg bg-[#18181B] text-white text-xs font-semibold cursor-pointer"
                            >
                              Mark Served
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 4. MENU MANAGEMENT TAB */}
          {activeTab === 'menu' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl font-bold">
                    Menu Items ({menuItems.length})
                  </h2>
                  <p className={`text-xs mt-0.5 ${mutedText}`}>
                    Upload dish photos, reorder display sequence, pair recommended add-ons, and toggle stock.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openCreateItemModal}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-sm font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add Dish
                </button>
              </div>

              {menuItems.length === 0 ? (
                <div className={`border rounded-xl p-12 text-center ${cardSurface}`}>
                  <p className={`text-sm mb-4 ${mutedText}`}>
                    Your digital menu has no dishes yet.
                  </p>
                  <button
                    type="button"
                    onClick={openCreateItemModal}
                    className="px-4 py-2 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-xs font-semibold cursor-pointer"
                  >
                    Add Your First Dish
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {menuItems.map((item, idx) => {
                    const cat = categories.find((c) => c.id === item.categoryId);
                    return (
                      <div
                        key={item.id}
                        className={`border rounded-xl overflow-hidden flex flex-col min-w-0 ${cardSurface}`}
                      >
                        <div className="aspect-[4/3] bg-zinc-100 relative">
                          <DishImage
                            src={item.imageUrl}
                            alt={item.name}
                            className="w-full h-full object-cover"
                          />
                          {!item.isAvailable && (
                            <div className="absolute inset-0 bg-zinc-950/60 flex items-center justify-center">
                              <span className="px-3 py-1 rounded bg-white text-xs font-bold text-[#18181B]">
                                Sold Out
                              </span>
                            </div>
                          )}
                        </div>
                        <div className="p-4 flex-1 flex flex-col justify-between">
                          <div>
                            <div className={`flex items-center justify-between text-xs mb-1 ${mutedText}`}>
                              <span>{cat?.name || 'Menu'}</span>
                              <span>{item.isVeg ? 'Veg' : 'Non-Veg'}</span>
                            </div>
                            <h3 className="font-display text-base font-semibold">{item.name}</h3>
                            <p className={`text-xs mt-1 line-clamp-2 ${mutedText}`}>
                              {item.description}
                            </p>
                            {item.recommendedItemIds && item.recommendedItemIds.length > 0 && (
                              <div className={`text-[11px] font-medium mt-1.5 ${accentText}`}>
                                {item.recommendedItemIds.length} recommended pairing
                                {item.recommendedItemIds.length > 1 ? 's' : ''}
                              </div>
                            )}
                          </div>

                          <div className={`mt-4 pt-3 border-t flex items-center justify-between gap-2 ${borderSub}`}>
                            <span className="font-mono text-base font-bold tabular-nums">
                              ₹{item.price}
                            </span>

                            <div className="flex items-center gap-1">
                              {idx > 0 && (
                                <button
                                  type="button"
                                  title="Move earlier"
                                  onClick={() =>
                                    swapMenuItemOrder(
                                      activeRestaurant.id,
                                      item,
                                      menuItems[idx - 1],
                                      idx + 1,
                                      idx
                                    )
                                  }
                                  className={`p-1.5 rounded-lg border cursor-pointer ${borderSub}`}
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {idx < menuItems.length - 1 && (
                                <button
                                  type="button"
                                  title="Move later"
                                  onClick={() =>
                                    swapMenuItemOrder(
                                      activeRestaurant.id,
                                      item,
                                      menuItems[idx + 1],
                                      idx + 1,
                                      idx + 2
                                    )
                                  }
                                  className={`p-1.5 rounded-lg border cursor-pointer ${borderSub}`}
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  toggleMenuItemAvailability(
                                    activeRestaurant.id,
                                    item.id,
                                    !item.isAvailable
                                  )
                                }
                                className={`px-2 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                                  item.isAvailable
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                    : 'border-amber-200 bg-amber-50 text-amber-800'
                                }`}
                              >
                                {item.isAvailable ? 'In Stock' : 'Sold Out'}
                              </button>
                              <button
                                type="button"
                                aria-label={`Edit ${item.name}`}
                                onClick={() => openEditItemModal(item)}
                                className={`p-2 rounded-lg border cursor-pointer ${borderSub}`}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${item.name}`}
                                onClick={() => deleteMenuItem(activeRestaurant.id, item.id)}
                                className={`p-2 rounded-lg border text-red-600 cursor-pointer ${borderSub}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 5. CATEGORIES TAB */}
          {activeTab === 'categories' && (
            <div className="max-w-2xl space-y-6">
              <form
                onSubmit={handleAddCategory}
                className={`border rounded-xl p-5 flex flex-wrap gap-3 ${cardSurface}`}
              >
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="Category name (e.g. Tandoor, South Indian, Beverages)"
                  className={`flex-1 min-w-0 sm:min-w-[200px] px-3.5 py-2 rounded-lg border text-sm focus:outline-none focus:border-amber-500 ${inputSurface}`}
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-sm font-semibold cursor-pointer"
                >
                  {editingCategory ? 'Save Category' : 'Add Category'}
                </button>
                {editingCategory && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCategory(null);
                      setNewCategoryName('');
                    }}
                    className={`px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer ${borderSub}`}
                  >
                    Cancel
                  </button>
                )}
              </form>

              <div className={`border rounded-xl divide-y ${cardSurface} ${divideSub}`}>
                {categories.length === 0 ? (
                  <div className={`p-8 text-center text-sm ${mutedText}`}>
                    No categories created yet.
                  </div>
                ) : (
                  categories.map((cat, idx) => (
                    <div key={cat.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{cat.name}</div>
                        <div className={`text-xs ${mutedText}`}>
                          {menuItems.filter((m) => m.categoryId === cat.id).length} items
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => swapCategoryOrder(activeRestaurant.id, cat, categories[idx - 1])}
                            className={`p-2 rounded-lg border cursor-pointer ${borderSub}`}
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {idx < categories.length - 1 && (
                          <button
                            type="button"
                            onClick={() => swapCategoryOrder(activeRestaurant.id, cat, categories[idx + 1])}
                            className={`p-2 rounded-lg border cursor-pointer ${borderSub}`}
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCategory(cat);
                            setNewCategoryName(cat.name);
                          }}
                          className={`p-2 rounded-lg border cursor-pointer ${borderSub}`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteCategory(activeRestaurant.id, cat.id)}
                          className={`p-2 rounded-lg border text-red-600 cursor-pointer ${borderSub}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 6. TABLE MANAGEMENT TAB */}
          {activeTab === 'tables' && (
            <div className="space-y-6">
              <form
                onSubmit={handleSaveTable}
                className={`border rounded-xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end ${cardSurface}`}
              >
                <div>
                  <label className={`block text-xs font-medium mb-1 ${mutedText}`}>
                    Table Number *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={20}
                    value={tableForm.tableNumber}
                    onChange={(e) => setTableForm({ ...tableForm, tableNumber: e.target.value })}
                    placeholder="e.g. 5"
                    className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:border-amber-500 ${inputSurface}`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-medium mb-1 ${mutedText}`}>
                    Table Label / Zone
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={tableForm.label}
                    onChange={(e) => setTableForm({ ...tableForm, label: e.target.value })}
                    placeholder="e.g. Rooftop Table 5"
                    className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:border-amber-500 ${inputSurface}`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Seats</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={tableForm.capacity}
                    onChange={(e) => setTableForm({ ...tableForm, capacity: e.target.value })}
                    className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:border-amber-500 ${inputSurface}`}
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="flex-1 px-4 py-2 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-sm font-semibold cursor-pointer"
                  >
                    {editingTableId ? 'Save Table' : 'Add Table'}
                  </button>
                  {editingTableId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingTableId(null);
                        setTableForm({ tableNumber: '', label: '', capacity: '4' });
                      }}
                      className={`px-3 py-2 rounded-lg border text-xs cursor-pointer ${borderSub}`}
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>

              <div className={`border rounded-xl divide-y ${cardSurface} ${divideSub}`}>
                {tables.length === 0 ? (
                  <div className={`p-10 text-center text-sm ${mutedText}`}>
                    Add dining tables above to manage seating & generate QR codes.
                  </div>
                ) : (
                  tables.map((t) => (
                    <div
                      key={t.id}
                      className="px-5 py-4 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-display text-base font-bold">
                            Table {t.tableNumber}
                          </span>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                              t.isActive
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-zinc-200 text-zinc-600'
                            }`}
                          >
                            {t.isActive ? 'Active' : 'Paused'}
                          </span>
                        </div>
                        <div className={`text-xs mt-0.5 ${mutedText}`}>
                          {t.label} · {t.capacity} seats
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateTableDetails(activeRestaurant.id, t.id, {
                              tableNumber: t.tableNumber,
                              label: t.label,
                              capacity: t.capacity,
                              isActive: !t.isActive,
                            })
                          }
                          className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${borderSub}`}
                        >
                          {t.isActive ? 'Pause Table' : 'Enable Table'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTableId(t.id);
                            setTableForm({
                              tableNumber: t.tableNumber,
                              label: t.label,
                              capacity: String(t.capacity),
                            });
                          }}
                          className={`p-2 rounded-lg border cursor-pointer ${borderSub}`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteTable(activeRestaurant.id, t.id)}
                          className={`p-2 rounded-lg border text-red-600 cursor-pointer ${borderSub}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 7. QR CODE GENERATOR TAB */}
          {activeTab === 'qr' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold">Table QR Standees</h2>
                  <p className={`text-xs mt-0.5 ${mutedText}`}>
                    Download printable PNG table standees or regenerate any table&apos;s security token.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('tables')}
                  className="px-4 py-2 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-xs font-semibold cursor-pointer"
                >
                  + Add / Manage Tables
                </button>
              </div>

              {tables.length === 0 ? (
                <div className={`border rounded-xl p-12 text-center text-sm ${cardSurface} ${mutedText}`}>
                  Create tables first in Table Management to generate their QR standees.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {tables.map((table) => (
                    <div
                      key={table.id}
                      className={`border rounded-xl p-5 flex flex-col items-center text-center min-w-0 ${cardSurface}`}
                    >
                      <div className="w-full flex items-center justify-between mb-4">
                        <div className="text-left min-w-0">
                          <h3 className="font-display text-base font-bold">
                            Table {table.tableNumber}
                          </h3>
                          <div className={`text-xs truncate ${mutedText}`}>
                            {table.label} · {table.capacity} seats
                          </div>
                        </div>
                        <button
                          type="button"
                          title="Regenerate QR security token"
                          onClick={() => {
                            regenerateTableQrToken(activeRestaurant.id, table.id);
                            showToast(`Table ${table.tableNumber} QR token rotated.`);
                          }}
                          className={`p-2 rounded-lg border cursor-pointer ${borderSub}`}
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <QrCodePreview
                        restaurantName={activeRestaurant.name}
                        tableNumber={table.tableNumber}
                        tableLabel={table.label}
                        targetUrl={buildTableUrl(table)}
                        onOpenMenu={() =>
                          onOpenCustomerTable(activeRestaurant.id, table.id, table.qrToken)
                        }
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 8. WAITER REQUESTS TAB */}
          {activeTab === 'waiter' && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-bold">Live Waiter Requests</h2>
                <p className={`text-xs mt-0.5 ${mutedText}`}>
                  Acknowledge table requests immediately so diners see staff are on the way.
                </p>
              </div>

              {waiterCalls.length === 0 ? (
                <div className={`border rounded-xl p-12 text-center text-sm ${cardSurface} ${mutedText}`}>
                  No waiter alerts recorded yet.
                </div>
              ) : (
                <div className={`border rounded-xl divide-y ${cardSurface} ${divideSub}`}>
                  {waiterCalls.map((call) => (
                    <div
                      key={call.id}
                      className="px-5 py-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-bold">
                            Table {call.tableNumber}
                          </span>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded capitalize ${
                              call.status === 'resolved'
                                ? 'bg-emerald-50 text-emerald-700'
                                : call.status === 'acknowledged'
                                ? 'bg-sky-50 text-sky-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {call.status}
                          </span>
                        </div>
                        <div className={`text-sm mt-0.5 ${dark ? 'text-zinc-200' : 'text-zinc-700'}`}>
                          {call.reason}
                        </div>
                        <div className={`text-[11px] mt-0.5 ${mutedText}`}>
                          {call.createdAtMs
                            ? new Date(call.createdAtMs).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : 'Just now'}
                        </div>
                      </div>

                      {call.status !== 'resolved' && (
                        <div className="flex items-center gap-2 shrink-0">
                          {call.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => handleWaiterStatusChange(call.id, 'acknowledged')}
                              className="px-3 py-1.5 rounded-lg border border-sky-300 bg-sky-50 text-sky-900 text-xs font-semibold cursor-pointer"
                            >
                              Acknowledge
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleWaiterStatusChange(call.id, 'resolved')}
                            className="px-3.5 py-1.5 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-xs font-semibold cursor-pointer"
                          >
                            Mark Resolved
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 9. GROUP ORDERS TAB */}
          {activeTab === 'group_orders' && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-bold">Live Table Rooms (Group Orders)</h2>
                <p className={`text-xs mt-0.5 ${mutedText}`}>
                  Monitor active shared table sessions, unlock stuck carts, or reset a table cart after guests leave.
                </p>
              </div>

              {tableSessions.length === 0 ? (
                <div className={`border rounded-xl p-12 text-center text-sm ${cardSurface} ${mutedText}`}>
                  No active table group sessions yet. When diners scan a QR standee, their live room appears here.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {tableSessions.map((sess) => {
                    const activeOrd = orders.find((o) => o.id === sess.activeOrderId);
                    return (
                      <div key={sess.id} className={`border rounded-xl p-5 space-y-3 ${cardSurface}`}>
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-display text-lg font-bold">
                            Table {sess.tableNumber}
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded ${
                              sess.cartLocked
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {sess.cartLocked ? (
                              <>
                                <Lock className="w-3 h-3" />
                                Locked ({sess.lockedBy || 'Host'})
                              </>
                            ) : (
                              <>
                                <Unlock className="w-3 h-3" />
                                Open Room
                              </>
                            )}
                          </span>
                        </div>

                        {activeOrd ? (
                          <div className={`text-xs p-2.5 rounded-lg border ${borderSub}`}>
                            Latest Order: <span className="font-mono font-bold">{activeOrd.orderNumber}</span> · ₹
                            {activeOrd.total} ({activeOrd.status})
                          </div>
                        ) : (
                          <div className={`text-xs ${mutedText}`}>No confirmed order in this session yet.</div>
                        )}

                        <div className="flex flex-wrap gap-2 pt-1">
                          {sess.cartLocked && (
                            <button
                              type="button"
                              onClick={async () => {
                                await setTableSessionLock({
                                  restaurantId: activeRestaurant.id,
                                  qrToken: sess.qrToken,
                                  cartLocked: false,
                                });
                                showToast(`Table ${sess.tableNumber} cart unlocked.`);
                              }}
                              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${borderSub}`}
                            >
                              Unlock Cart
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              await clearGroupCartItems(activeRestaurant.id, sess.qrToken);
                              showToast(`Table ${sess.tableNumber} group cart cleared.`);
                            }}
                            className="px-3 py-1.5 rounded-lg border border-red-200 text-red-600 text-xs font-semibold cursor-pointer"
                          >
                            Reset Group Cart
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 10. BILLING & SPLIT TAB */}
          {activeTab === 'billing' && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-bold">Counter Billing &amp; Split Bills</h2>
                <p className={`text-xs mt-0.5 ${mutedText}`}>
                  Print CGST/SGST tax bills, split checks by person or dish, and verify counter payments explicitly.
                </p>
              </div>

              <div className={`border rounded-xl divide-y ${cardSurface} ${divideSub}`}>
                {orders.filter((o) => o.status !== 'rejected').length === 0 ? (
                  <div className={`p-10 text-center text-sm ${mutedText}`}>
                    Active bills will appear here once guests place orders.
                  </div>
                ) : (
                  orders
                    .filter((o) => o.status !== 'rejected')
                    .map((order) => {
                      const payStatus = order.paymentStatus || 'unpaid';
                      return (
                        <div
                          key={order.id}
                          className="px-4 sm:px-5 py-4 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-sm font-bold">
                                Table {order.tableNumber} · {order.orderNumber}
                              </span>
                              <span
                                className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                                  payStatus === 'paid_verified'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : payStatus === 'counter_requested'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-zinc-200 text-zinc-700'
                                }`}
                              >
                                {payStatus === 'paid_verified'
                                  ? 'Paid (Verified)'
                                  : payStatus === 'counter_requested'
                                  ? 'Counter Requested'
                                  : 'Unpaid · Pay at Counter'}
                              </span>
                            </div>
                            <div className={`text-xs mt-0.5 ${mutedText}`}>
                              {order.customerName} · Subtotal ₹{order.subtotal}
                              {order.discountAmount ? ` · Loyalty -₹${order.discountAmount}` : ''} ·
                              GST ₹{order.tax} ·{' '}
                              <span className="font-mono font-bold">Total ₹{order.total}</span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setSplitOrder(order)}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${borderSub}`}
                            >
                              <Split className={`w-3.5 h-3.5 ${accentText}`} />
                              Split Bill
                            </button>
                            <button
                              type="button"
                              onClick={() => setBillOrder(order)}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${borderSub}`}
                            >
                              <Printer className="w-3.5 h-3.5" />
                              Print GST Bill
                            </button>
                            {payStatus !== 'paid_verified' && (
                              <button
                                type="button"
                                onClick={() =>
                                  handlePaymentVerification(
                                    order.id,
                                    'paid_verified',
                                    order.paymentMethod === 'upi_counter' ? 'upi_counter' : 'pay_at_counter'
                                  )
                                }
                                className="px-3 py-1.5 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-xs font-semibold cursor-pointer"
                              >
                                Verify Paid
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                )}
              </div>
            </div>
          )}

          {/* 11. ANALYTICS TAB */}
          {activeTab === 'analytics' && (
            <div className="space-y-6">
              {/* Date Range Selector */}
              <div className={`border rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 ${cardSurface}`}>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'today', label: 'Today' },
                      { id: '7d', label: 'Last 7 Days' },
                      { id: '30d', label: 'Last 30 Days' },
                      { id: 'custom', label: 'Custom Range' },
                    ] as const
                  ).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setAnalyticsRange(r.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        analyticsRange === r.id
                          ? 'bg-[#FACC15] text-[#18181B]'
                          : `${mutedText} hover:opacity-80`
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>

                {analyticsRange === 'custom' && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <input
                      type="date"
                      value={customStartDate}
                      onChange={(e) => setCustomStartDate(e.target.value)}
                      className={`px-2.5 py-1.5 rounded-lg border font-mono ${inputSurface}`}
                    />
                    <span className={mutedText}>to</span>
                    <input
                      type="date"
                      value={customEndDate}
                      onChange={(e) => setCustomEndDate(e.target.value)}
                      className={`px-2.5 py-1.5 rounded-lg border font-mono ${inputSurface}`}
                    />
                  </div>
                )}
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className={`border rounded-xl p-5 ${cardSurface}`}>
                  <div className={`text-xs ${mutedText}`}>Total Orders</div>
                  <div className="font-mono text-2xl sm:text-3xl font-bold mt-2 tabular-nums">
                    {analyticsData.totalOrders}
                  </div>
                </div>
                <div className={`border rounded-xl p-5 ${cardSurface}`}>
                  <div className={`text-xs ${mutedText}`}>Total Sales</div>
                  <div className={`font-mono text-2xl sm:text-3xl font-bold mt-2 tabular-nums ${accentText}`}>
                    ₹{analyticsData.totalSales}
                  </div>
                </div>
                <div className={`border rounded-xl p-5 ${cardSurface}`}>
                  <div className={`text-xs ${mutedText}`}>Average Order Value</div>
                  <div className="font-mono text-2xl sm:text-3xl font-bold mt-2 tabular-nums">
                    ₹{analyticsData.aov}
                  </div>
                </div>
                <div className={`border rounded-xl p-5 ${cardSurface}`}>
                  <div className={`text-xs ${mutedText}`}>Cancelled / Rejected</div>
                  <div className="font-mono text-2xl sm:text-3xl font-bold text-red-500 mt-2 tabular-nums">
                    {analyticsData.cancelledCount}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Most Ordered */}
                <div className={`border rounded-xl p-5 ${cardSurface}`}>
                  <h3 className="font-display text-base font-bold mb-4">Most Popular Dishes</h3>
                  <div className="space-y-3">
                    {analyticsData.mostOrdered.map((dish) => {
                      const maxQty = analyticsData.mostOrdered[0]?.qty || 1;
                      const pct = Math.round((dish.qty / Math.max(1, maxQty)) * 100);
                      return (
                        <div key={dish.name}>
                          <div className="flex justify-between gap-2 text-xs mb-1">
                            <span className="font-medium truncate">{dish.name}</span>
                            <span className={`font-mono tabular-nums shrink-0 ${mutedText}`}>
                              {dish.qty} sold · ₹{dish.revenue}
                            </span>
                          </div>
                          <div className={`h-2 rounded-full overflow-hidden ${dark ? 'bg-zinc-800' : 'bg-zinc-100'}`}>
                            <div className="h-full bg-[#FACC15] rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Least Ordered */}
                <div className={`border rounded-xl p-5 ${cardSurface}`}>
                  <h3 className="font-display text-base font-bold mb-4">
                    Least Ordered Menu Items
                  </h3>
                  <div className={`divide-y ${divideSub}`}>
                    {analyticsData.leastOrdered.map((dish) => (
                      <div key={dish.name} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium truncate">{dish.name}</span>
                        <span className={`font-mono tabular-nums shrink-0 ${mutedText}`}>
                          {dish.qty} orders · ₹{dish.revenue}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Peak Hours */}
                <div className={`border rounded-xl p-5 ${cardSurface}`}>
                  <h3 className="font-display text-base font-bold mb-4">Peak Ordering Hours</h3>
                  <div className="grid grid-cols-6 sm:grid-cols-12 gap-2 items-end h-36 pt-4">
                    {analyticsData.peakHours.slice(0, 12).map((b) => {
                      const maxH = Math.max(1, ...analyticsData.peakHours.map((x) => x.count));
                      const hPct = Math.max(8, Math.round((b.count / maxH) * 100));
                      return (
                        <div key={b.hour} className="flex flex-col items-center gap-1 h-full justify-end">
                          <span className={`font-mono text-[10px] ${mutedText}`}>{b.count}</span>
                          <div className="w-full bg-[#FACC15] rounded-t" style={{ height: `${hPct}%` }} />
                          <span className={`font-mono text-[10px] ${mutedText}`}>{b.hour}h</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Table-Wise Sales & Daily Trend */}
                <div className={`border rounded-xl p-5 space-y-5 ${cardSurface}`}>
                  <div>
                    <h3 className="font-display text-base font-bold mb-3">Table-Wise Sales</h3>
                    {analyticsData.tableSales.length === 0 ? (
                      <p className={`text-xs ${mutedText}`}>No table sales in selected range.</p>
                    ) : (
                      <div className={`divide-y ${divideSub}`}>
                        {analyticsData.tableSales.map((t) => (
                          <div key={t.tableNumber} className="py-2 flex justify-between text-xs">
                            <span className="font-mono font-semibold">Table {t.tableNumber}</span>
                            <span className="font-mono tabular-nums">
                              {t.orders} orders · <strong className={accentText}>₹{t.sales}</strong>
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <h3 className="font-display text-base font-bold mb-3">Daily Sales Trend</h3>
                    {analyticsData.dailyTrend.length === 0 ? (
                      <p className={`text-xs ${mutedText}`}>No daily trend points in selected range.</p>
                    ) : (
                      <div className="space-y-2">
                        {analyticsData.dailyTrend.map((d) => {
                          const maxS = Math.max(1, ...analyticsData.dailyTrend.map((x) => x.sales));
                          const w = Math.round((d.sales / maxS) * 100);
                          return (
                            <div key={d.sortKey} className="flex items-center gap-3 text-xs">
                              <span className={`w-14 font-mono shrink-0 ${mutedText}`}>{d.dateLabel}</span>
                              <div className={`flex-1 h-2 rounded-full overflow-hidden ${dark ? 'bg-zinc-800' : 'bg-zinc-100'}`}>
                                <div className="h-full bg-[#FACC15]" style={{ width: `${w}%` }} />
                              </div>
                              <span className="font-mono font-semibold w-16 text-right shrink-0">
                                ₹{d.sales}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 12. CUSTOMERS TAB */}
          {activeTab === 'customers' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl font-bold">
                    Consented Loyalty Guests ({customers.length})
                  </h2>
                  <p className={`text-xs mt-0.5 ${mutedText}`}>
                    Guest phone numbers are only stored with explicit diner opt-in and visible strictly to you.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCustForm({
                      customerId: '',
                      name: '',
                      phone: '',
                      visitCount: '1',
                      pointsBalance: '50',
                      totalSpent: '500',
                    });
                    setCustModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Guest
                </button>
              </div>

              {/* Pending Table Opt-Ins */}
              {loyaltyCheckins.length > 0 && (
                <div className={`border rounded-xl p-5 space-y-3 ${cardSurface}`}>
                  <div className="text-sm font-bold flex items-center gap-2">
                    <Gift className={`w-4 h-4 ${accentText}`} />
                    New Table Opt-Ins Ready to Credit ({loyaltyCheckins.length})
                  </div>
                  <div className={`divide-y ${divideSub}`}>
                    {loyaltyCheckins.map((ch) => (
                      <div key={ch.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-semibold">
                            {ch.name} · <span className="font-mono">{ch.phone}</span>
                          </div>
                          <div className={`text-xs ${mutedText}`}>
                            Order {ch.orderNumber || 'Table'} · ₹{ch.orderTotal} · Consented at Table
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleProcessCheckin(ch)}
                          className="px-3.5 py-1.5 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-xs font-semibold cursor-pointer"
                        >
                          Award Points &amp; Save
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className={`border rounded-xl divide-y ${cardSurface} ${divideSub}`}>
                {customers.length === 0 ? (
                  <div className={`p-10 text-center text-sm ${mutedText}`}>
                    No loyalty members yet. Guests can opt in during table checkout.
                  </div>
                ) : (
                  customers.map((c) => (
                    <div
                      key={c.id}
                      className="px-5 py-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold">
                          {c.name} · <span className="font-mono text-xs">{c.phone}</span>
                        </div>
                        <div className={`text-xs mt-0.5 ${mutedText}`}>
                          {c.visitCount} visits · Total spent ₹{c.totalSpent}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-sm font-bold text-[#B45309] bg-amber-50 px-3 py-1 rounded-lg">
                          {c.pointsBalance} pts
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setCustForm({
                              customerId: c.id,
                              name: c.name,
                              phone: c.phone,
                              visitCount: String(c.visitCount),
                              pointsBalance: String(c.pointsBalance),
                              totalSpent: String(c.totalSpent),
                            });
                            setCustModalOpen(true);
                          }}
                          className={`p-2 rounded-lg border cursor-pointer ${borderSub}`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 13. LOYALTY SETTINGS TAB */}
          {activeTab === 'loyalty' && (
            <form
              onSubmit={handleSaveLoyaltyConfig}
              className={`max-w-2xl border rounded-xl p-5 sm:p-8 space-y-5 ${cardSurface}`}
            >
              <div className={`flex items-center justify-between border-b pb-4 ${borderSub}`}>
                <div>
                  <h2 className="font-display text-lg font-bold">Guest Loyalty &amp; Offers</h2>
                  <p className={`text-xs ${mutedText}`}>
                    Optional points per ₹100 spent and repeat-guest discounts enforced server-side.
                  </p>
                </div>
                <Award className={`w-5 h-5 ${accentText}`} />
              </div>

              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={loyaltyForm.loyaltyEnabled}
                  onChange={(e) =>
                    setLoyaltyForm({ ...loyaltyForm, loyaltyEnabled: e.target.checked })
                  }
                />
                <span className="text-sm font-medium">
                  Enable optional loyalty opt-in on table checkout
                </span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={`block text-xs font-medium mb-1 ${mutedText}`}>
                    Points Earned per ₹100
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={loyaltyForm.loyaltyPointsPer100}
                    onChange={(e) =>
                      setLoyaltyForm({
                        ...loyaltyForm,
                        loyaltyPointsPer100: Number(e.target.value),
                      })
                    }
                    className={`w-full px-3.5 py-2 rounded-lg border text-sm font-mono ${inputSurface}`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-medium mb-1 ${mutedText}`}>
                    Repeat Guest Discount (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={loyaltyForm.loyaltyRepeatDiscountPct}
                    onChange={(e) =>
                      setLoyaltyForm({
                        ...loyaltyForm,
                        loyaltyRepeatDiscountPct: Number(e.target.value),
                      })
                    }
                    className={`w-full px-3.5 py-2 rounded-lg border text-sm font-mono ${inputSurface}`}
                  />
                </div>
              </div>

              <div>
                <label className={`block text-xs font-medium mb-1 ${mutedText}`}>
                  Offer Headline Shown to Diners
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={loyaltyForm.loyaltyOfferText}
                  onChange={(e) =>
                    setLoyaltyForm({ ...loyaltyForm, loyaltyOfferText: e.target.value })
                  }
                  className={`w-full px-3.5 py-2 rounded-lg border text-sm ${inputSurface}`}
                />
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-sm font-semibold cursor-pointer"
              >
                Save Loyalty Program
              </button>
            </form>
          )}

          {/* 13B. MY PUBLIC PROFILE TAB */}
          {activeTab === 'public_profile' && (
            <OwnerPublicProfileTab
              restaurant={activeRestaurant}
              settings={settings}
              profile={publicProfile}
              reviews={profileReviews}
              dark={dark}
              onProfileSaved={(saved) => setPublicProfile(saved)}
              onPreviewPublicProfile={onOpenPublicProfile}
              onToast={showToast}
              compressImageToDataUrl={compressImageToDataUrl}
            />
          )}

          {/* 13C. PROMOTIONS & REACH TAB */}
          {activeTab === 'promotions' && (
            <OwnerPromotionsTab
              restaurant={activeRestaurant}
              profile={publicProfile}
              dark={dark}
              onOpenPublicProfileTab={() => setActiveTab('public_profile')}
              onPreviewPublicProfile={onOpenPublicProfile}
              onToggleSponsoredRequest={async (requested) => {
                if (!publicProfile) return;
                const updated = await upsertOwnerPublicProfile(activeRestaurant, {
                  slug: publicProfile.slug,
                  name: publicProfile.name,
                  tagline: publicProfile.tagline,
                  description: publicProfile.description,
                  logoUrl: publicProfile.logoUrl,
                  coverImageUrl: publicProfile.coverImageUrl,
                  galleryImages: publicProfile.galleryImages,
                  cuisines: publicProfile.cuisines,
                  categoryTag: publicProfile.categoryTag,
                  city: publicProfile.city,
                  locality: publicProfile.locality,
                  address: publicProfile.address,
                  latitude: publicProfile.latitude,
                  longitude: publicProfile.longitude,
                  mapsUrl: publicProfile.mapsUrl,
                  contactPhone: publicProfile.contactPhone,
                  whatsappNumber: publicProfile.whatsappNumber,
                  priceRange: publicProfile.priceRange,
                  approxCostForTwo: publicProfile.approxCostForTwo,
                  openingHours: publicProfile.openingHours,
                  facilities: publicProfile.facilities,
                  offers: publicProfile.offers,
                  published: publicProfile.published,
                  sponsoredCampaignRequested: requested,
                });
                setPublicProfile(updated);
                showToast(
                  requested
                    ? 'Sponsored highlight requested — Ordzo team will review shortly.'
                    : 'Sponsored highlight request withdrawn.'
                );
              }}
            />
          )}

          {/* 14. RESTAURANT SETTINGS TAB */}
          {activeTab === 'settings' && (
            <form
              onSubmit={handleSaveSettings}
              className={`max-w-2xl border rounded-xl p-5 sm:p-8 space-y-5 ${cardSurface}`}
            >
              <div className={`flex items-center justify-between border-b pb-4 ${borderSub}`}>
                <div>
                  <h2 className="font-display text-lg font-bold">Restaurant Settings</h2>
                  <p className={`text-xs ${mutedText}`}>
                    Profile details, GSTIN invoice header, UPI ID, and default prep estimate.
                  </p>
                </div>
                <Store className={`w-5 h-5 shrink-0 ${accentText}`} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={`block text-xs font-medium mb-1 ${mutedText}`}>
                    Restaurant Name
                  </label>
                  <input
                    type="text"
                    required
                    value={settingsForm.name}
                    onChange={(e) => setSettingsForm({ ...settingsForm, name: e.target.value })}
                    className={`w-full px-3.5 py-2 rounded-lg border text-sm ${inputSurface}`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Cuisine</label>
                  <input
                    type="text"
                    required
                    value={settingsForm.cuisine}
                    onChange={(e) => setSettingsForm({ ...settingsForm, cuisine: e.target.value })}
                    className={`w-full px-3.5 py-2 rounded-lg border text-sm ${inputSurface}`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={`block text-xs font-medium mb-1 ${mutedText}`}>City</label>
                  <input
                    type="text"
                    required
                    value={settingsForm.city}
                    onChange={(e) => setSettingsForm({ ...settingsForm, city: e.target.value })}
                    className={`w-full px-3.5 py-2 rounded-lg border text-sm ${inputSurface}`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-medium mb-1 ${mutedText}`}>
                    Private Contact Phone
                  </label>
                  <input
                    type="tel"
                    value={settingsForm.phone}
                    onChange={(e) => setSettingsForm({ ...settingsForm, phone: e.target.value })}
                    className={`w-full px-3.5 py-2 rounded-lg border text-sm ${inputSurface}`}
                  />
                </div>
              </div>

              <div>
                <label className={`block text-xs font-medium mb-1 ${mutedText}`}>
                  Restaurant Address (Printed on GST Bills)
                </label>
                <input
                  type="text"
                  maxLength={250}
                  value={settingsForm.address}
                  onChange={(e) => setSettingsForm({ ...settingsForm, address: e.target.value })}
                  className={`w-full px-3.5 py-2 rounded-lg border text-sm ${inputSurface}`}
                />
              </div>

              <div>
                <label className={`block text-xs font-medium mb-1 ${mutedText}`}>
                  Welcome Tagline
                </label>
                <input
                  type="text"
                  value={settingsForm.tagline}
                  onChange={(e) => setSettingsForm({ ...settingsForm, tagline: e.target.value })}
                  className={`w-full px-3.5 py-2 rounded-lg border text-sm ${inputSurface}`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className={`block text-xs font-medium mb-1 ${mutedText}`}>
                    UPI ID (Bills)
                  </label>
                  <input
                    type="text"
                    value={settingsForm.upiId}
                    onChange={(e) => setSettingsForm({ ...settingsForm, upiId: e.target.value })}
                    className={`w-full px-3.5 py-2 rounded-lg border text-sm ${inputSurface}`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-medium mb-1 ${mutedText}`}>
                    GSTIN (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={20}
                    value={settingsForm.gstin}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, gstin: e.target.value.toUpperCase() })
                    }
                    className={`w-full px-3.5 py-2 rounded-lg border text-sm font-mono uppercase ${inputSurface}`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-medium mb-1 ${mutedText}`}>
                    GST Rate (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={28}
                    value={settingsForm.gstRate}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, gstRate: Number(e.target.value) })
                    }
                    className={`w-full px-3.5 py-2 rounded-lg border text-sm ${inputSurface}`}
                  />
                </div>
              </div>

              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsForm.isActive}
                  onChange={(e) => setSettingsForm({ ...settingsForm, isActive: e.target.checked })}
                />
                <span className="text-sm">Accepting live QR table orders from customers</span>
              </label>

              <button
                type="submit"
                className="px-5 py-2.5 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-sm font-semibold cursor-pointer"
              >
                Save Settings
              </button>
            </form>
          )}

          {/* 15. SUBSCRIPTION & SUPPORT TAB */}
          {activeTab === 'subscription' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-6">
                <div className={`border rounded-xl p-6 space-y-4 ${cardSurface}`}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-bold">Ordzo Subscription</h2>
                      <p className={`text-xs ${mutedText}`}>
                        ₹{platformConfig?.dailyPriceInr ?? 1}/day · ₹
                        {platformConfig?.monthlyPriceInr ?? 30}/month · ₹
                        {platformConfig?.yearlyPriceInr ?? 365}/year · Zero commission
                      </p>
                    </div>
                    <span className="font-mono text-xs font-bold uppercase px-3 py-1 rounded-lg bg-amber-50 text-[#B45309]">
                      {currentPlanStatus}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-4 text-xs">
                    <div className={`p-3 rounded-lg border ${borderSub}`}>
                      <div className={mutedText}>Started On</div>
                      <div className="font-mono font-semibold mt-1">
                        {settings?.subscriptionStartIso
                          ? new Date(settings.subscriptionStartIso).toLocaleDateString('en-IN')
                          : 'Active'}
                      </div>
                    </div>
                    <div className={`p-3 rounded-lg border ${borderSub}`}>
                      <div className={mutedText}>Valid Until</div>
                      <div className="font-mono font-semibold mt-1">
                        {settings?.subscriptionExpiryIso
                          ? new Date(settings.subscriptionExpiryIso).toLocaleDateString('en-IN')
                          : 'Rolling 30d'}
                      </div>
                    </div>
                  </div>

                  <div className={`pt-4 border-t space-y-4 ${borderSub}`}>
                    <div className="text-xs font-bold">Choose Subscription Plan</div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setRenewalPlan('monthly')}
                        className={`py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                          renewalPlan === 'monthly'
                            ? 'border-amber-500 bg-amber-50 text-[#B45309]'
                            : borderSub
                        }`}
                      >
                        Monthly · ₹{platformConfig?.monthlyPriceInr ?? 30}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenewalPlan('yearly')}
                        className={`py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                          renewalPlan === 'yearly'
                            ? 'border-amber-500 bg-amber-50 text-[#B45309]'
                            : borderSub
                        }`}
                      >
                        Yearly · ₹{platformConfig?.yearlyPriceInr ?? 365}
                      </button>
                    </div>

                    <div className={`p-4 rounded-xl border space-y-2.5 ${borderSub}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold">Instant Online Payment (Razorpay)</div>
                          <div className={`text-[11px] ${mutedText}`}>
                            Pay securely via UPI, Debit/Credit Card, or NetBanking with server HMAC verification.
                          </div>
                        </div>
                        <span className="font-mono text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {razorpayConfigured ? 'Razorpay Live' : 'Keys Pending'}
                        </span>
                      </div>

                      {razorpayError && (
                        <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                          {razorpayError}
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={razorpayBusy || !razorpayConfigured}
                        onClick={handleRazorpayCheckout}
                        className="w-full py-2.5 px-4 rounded-lg bg-[#18181B] hover:bg-zinc-800 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <CreditCard className="w-4 h-4 text-[#FACC15]" />
                        {razorpayBusy
                          ? 'Opening Secure Razorpay Checkout...'
                          : razorpayConfigured
                          ? `Pay ₹${
                              renewalPlan === 'yearly'
                                ? platformConfig?.yearlyPriceInr ?? 365
                                : platformConfig?.monthlyPriceInr ?? 30
                            } via Razorpay`
                          : 'Add RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET in Server Env'}
                      </button>
                    </div>

                    <form onSubmit={handleRecordRenewal} className="space-y-2.5">
                      <div className="text-xs font-bold">Or Submit Manual UPI UTR Reference</div>
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          required
                          maxLength={80}
                          value={renewalRef}
                          onChange={(e) => setRenewalRef(e.target.value)}
                          placeholder="Enter UPI UTR / Transaction Reference"
                          className={`flex-1 min-w-[200px] px-3 py-2 rounded-lg border text-xs font-mono ${inputSurface}`}
                        />
                        <button
                          type="submit"
                          className="px-4 py-2 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-xs font-semibold cursor-pointer"
                        >
                          Submit Renewal
                        </button>
                      </div>
                      <p className={`text-[11px] ${mutedText}`}>
                        Manual UTR submissions are verified by Super Admin before extending validity.
                      </p>
                    </form>
                  </div>
                </div>

                {/* Payment History */}
                <div className={`border rounded-xl p-6 space-y-3 ${cardSurface}`}>
                  <h3 className="font-display text-base font-bold">Payment History</h3>
                  {!settings?.paymentHistory || settings.paymentHistory.length === 0 ? (
                    <p className={`text-xs ${mutedText}`}>No subscription payments submitted yet.</p>
                  ) : (
                    <div className={`divide-y ${divideSub}`}>
                      {settings.paymentHistory.map((p) => (
                        <div key={p.id} className="py-2.5 flex items-center justify-between text-xs">
                          <div>
                            <div className="font-semibold">{p.planLabel}</div>
                            <div className={`font-mono ${mutedText}`}>
                              Ref: {p.reference} · {new Date(p.paidAtIso).toLocaleDateString('en-IN')}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-mono font-bold">₹{p.amountInr}</div>
                            <div className={`text-[11px] capitalize ${accentText}`}>{p.status.replace('_', ' ')}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Support Tickets */}
              <div className="lg:col-span-5 space-y-6">
                <form
                  onSubmit={handleSubmitTicket}
                  className={`border rounded-xl p-6 space-y-3 ${cardSurface}`}
                >
                  <div className="flex items-center gap-2 font-display text-base font-bold">
                    <LifeBuoy className={`w-4 h-4 ${accentText}`} />
                    Raise Support Ticket
                  </div>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={ticketForm.subject}
                    onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })}
                    placeholder="Subject (e.g. Menu setup or GST bill help)"
                    className={`w-full px-3 py-2 rounded-lg border text-xs ${inputSurface}`}
                  />
                  <textarea
                    rows={3}
                    required
                    maxLength={800}
                    value={ticketForm.message}
                    onChange={(e) => setTicketForm({ ...ticketForm, message: e.target.value })}
                    placeholder="Describe your question or issue..."
                    className={`w-full px-3 py-2 rounded-lg border text-xs ${inputSurface}`}
                  />
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-xs font-semibold cursor-pointer"
                  >
                    Send to Ordzo Support
                  </button>
                </form>

                <div className={`border rounded-xl p-5 space-y-3 ${cardSurface}`}>
                  <div className="text-sm font-bold">Your Recent Tickets</div>
                  {supportTickets.length === 0 ? (
                    <p className={`text-xs ${mutedText}`}>No support tickets submitted.</p>
                  ) : (
                    <div className={`divide-y ${divideSub}`}>
                      {supportTickets.map((t) => (
                        <div key={t.id} className="py-2.5 space-y-1 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold truncate">{t.subject}</span>
                            <span className="font-mono px-2 py-0.5 rounded bg-zinc-100 text-zinc-800 text-[10px] uppercase">
                              {t.status}
                            </span>
                          </div>
                          {t.adminNotes && (
                            <p className={`text-[11px] ${accentText}`}>Reply: {t.adminNotes}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Add / Edit Dish Modal */}
      {itemModalOpen && (
        <div className="fixed inset-0 z-50 bg-zinc-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveMenuItem}
            className={`border rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto ${cardSurface}`}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">
                {editingItem ? 'Edit Dish' : 'Add New Dish'}
              </h3>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Category *</label>
              <select
                required
                value={itemForm.categoryId}
                onChange={(e) => setItemForm({ ...itemForm, categoryId: e.target.value })}
                className={`w-full px-3 py-2 rounded-lg border text-sm ${inputSurface}`}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Dish Name *</label>
              <input
                type="text"
                required
                maxLength={100}
                value={itemForm.name}
                onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
                className={`w-full px-3 py-2 rounded-lg border text-sm ${inputSurface}`}
              />
            </div>

            <div>
              <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Description</label>
              <textarea
                rows={2}
                maxLength={300}
                value={itemForm.description}
                onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })}
                className={`w-full px-3 py-2 rounded-lg border text-sm ${inputSurface}`}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Price (₹) *</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={100000}
                  value={itemForm.price}
                  onChange={(e) => setItemForm({ ...itemForm, price: e.target.value })}
                  className={`w-full px-3 py-2 rounded-lg border text-sm font-mono ${inputSurface}`}
                />
              </div>
              <div>
                <label className={`block text-xs font-medium mb-1 ${mutedText}`}>
                  Prep Time (min)
                </label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={itemForm.prepTimeMinutes}
                  onChange={(e) => setItemForm({ ...itemForm, prepTimeMinutes: e.target.value })}
                  className={`w-full px-3 py-2 rounded-lg border text-sm font-mono ${inputSurface}`}
                />
              </div>
            </div>

            <div>
              <label className={`block text-xs font-medium mb-1.5 ${mutedText}`}>
                Food Photo (Upload File, Select Preset, or Paste URL)
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold border border-amber-300 text-[#B45309] bg-amber-50 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Upload Photo
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageFileUpload}
                    className="hidden"
                  />
                </label>
                {IMAGE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setItemForm({ ...itemForm, imageUrl: preset.url })}
                    className={`px-2.5 py-1 rounded text-xs font-medium border cursor-pointer ${
                      itemForm.imageUrl === preset.url
                        ? 'border-amber-400 bg-amber-50 text-[#B45309]'
                        : borderSub
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={itemForm.imageUrl}
                onChange={(e) => setItemForm({ ...itemForm, imageUrl: e.target.value })}
                placeholder="https://... or uploaded image"
                className={`w-full px-3 py-2 rounded-lg border text-xs font-mono ${inputSurface}`}
              />
            </div>

            {menuItems.length > 1 && (
              <div>
                <label className={`block text-xs font-medium mb-1.5 ${mutedText}`}>
                  Recommended Pairings / Add-Ons (Optional)
                </label>
                <div className={`max-h-28 overflow-y-auto border rounded-lg p-2 space-y-1 ${borderSub}`}>
                  {menuItems
                    .filter((m) => m.id !== editingItem?.id)
                    .map((candidate) => {
                      const checked = itemForm.recommendedItemIds.includes(candidate.id);
                      return (
                        <label key={candidate.id} className="flex items-center gap-2 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setItemForm((prev) => ({
                                ...prev,
                                recommendedItemIds: e.target.checked
                                  ? [...prev.recommendedItemIds, candidate.id].slice(0, 10)
                                  : prev.recommendedItemIds.filter((id) => id !== candidate.id),
                              }));
                            }}
                          />
                          <span className="truncate">{candidate.name}</span>
                        </label>
                      );
                    })}
                </div>
              </div>
            )}

            <div className="flex items-center gap-6">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={itemForm.isVeg}
                  onChange={(e) => setItemForm({ ...itemForm, isVeg: e.target.checked })}
                />
                Vegetarian Dish
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={itemForm.isAvailable}
                  onChange={(e) => setItemForm({ ...itemForm, isAvailable: e.target.checked })}
                />
                Available Now
              </label>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className={`px-4 py-2 rounded-lg border text-sm font-medium cursor-pointer ${borderSub}`}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-sm font-semibold cursor-pointer"
              >
                {editingItem ? 'Save Changes' : 'Add to Menu'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Loyalty Customer Modal */}
      {custModalOpen && (
        <div className="fixed inset-0 z-50 bg-zinc-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveCustomer}
            className={`border rounded-2xl max-w-md w-full p-6 space-y-4 ${cardSurface}`}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">
                {custForm.customerId ? 'Adjust Guest Points' : 'Add Consented Guest'}
              </h3>
              <button
                type="button"
                onClick={() => setCustModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Guest Name *</label>
              <input
                type="text"
                required
                value={custForm.name}
                onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
                className={`w-full px-3 py-2 rounded-lg border text-sm ${inputSurface}`}
              />
            </div>
            <div>
              <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Mobile Phone *</label>
              <input
                type="tel"
                required
                minLength={7}
                value={custForm.phone}
                onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
                className={`w-full px-3 py-2 rounded-lg border text-sm font-mono ${inputSurface}`}
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Visits</label>
                <input
                  type="number"
                  min={0}
                  value={custForm.visitCount}
                  onChange={(e) => setCustForm({ ...custForm, visitCount: e.target.value })}
                  className={`w-full px-2.5 py-2 rounded-lg border text-sm font-mono ${inputSurface}`}
                />
              </div>
              <div>
                <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Points</label>
                <input
                  type="number"
                  min={0}
                  value={custForm.pointsBalance}
                  onChange={(e) => setCustForm({ ...custForm, pointsBalance: e.target.value })}
                  className={`w-full px-2.5 py-2 rounded-lg border text-sm font-mono ${inputSurface}`}
                />
              </div>
              <div>
                <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Spent (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={custForm.totalSpent}
                  onChange={(e) => setCustForm({ ...custForm, totalSpent: e.target.value })}
                  className={`w-full px-2.5 py-2 rounded-lg border text-sm font-mono ${inputSurface}`}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCustModalOpen(false)}
                className={`px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${borderSub}`}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-xs font-semibold cursor-pointer"
              >
                Save Guest
              </button>
            </div>
          </form>
        </div>
      )}

      {splitOrder && (
        <SplitBillModal
          order={splitOrder}
          upiId={settings?.upiId}
          dark={dark}
          onClose={() => setSplitOrder(null)}
          onRequestCounterPay={(method) =>
            handlePaymentVerification(splitOrder.id, 'paid_verified', method)
          }
        />
      )}

      {billOrder && (
        <BillPrintModal
          order={billOrder}
          restaurant={activeRestaurant}
          settings={settings}
          onClose={() => setBillOrder(null)}
        />
      )}
    </div>
  );
};
