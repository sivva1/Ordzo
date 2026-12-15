import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  BellRing,
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  Lock,
  MessageSquare,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Split,
  Unlock,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { COOKING_PREFERENCE_CHIPS } from '../data/demoData';
import {
  addOrIncrementGroupCartItem,
  createWaiterCall,
  ensureTableSession,
  fetchRestaurantById,
  fetchTableById,
  incrementPopularCounts,
  prepareOrderOnServer,
  setTableSessionLock,
  submitLoyaltyCheckin,
  submitPrepaidPickupOrderToFirestore,
  submitValidatedOrderToFirestore,
  subscribeCategories,
  subscribeGroupCart,
  subscribeMenuItems,
  subscribeSingleOrder,
  subscribeSingleWaiterCall,
  subscribeTableSession,
  trackDiscoveryMetric,
  updateGroupCartQuantity,
  updateOrderPaymentStatus,
} from '../lib/firestoreService';
import { startRazorpayPickupCheckout } from '../lib/razorpay';
import { computeMenuRecommendations } from '../lib/recommendations';
import {
  CartItem,
  MenuCategory,
  MenuItem,
  Order,
  OrderStatus,
  Restaurant,
  RestaurantTable,
  WaiterCall,
} from '../types';
import { useDemo } from './DemoContext';
import { DishImage } from './DishImage';
import { SplitBillModal } from './SplitBillModal';
import { StatusBadge } from './StatusBadge';

interface CustomerOrderingProps {
  restaurantId: string;
  tableId: string;
  qrToken: string;
  orderMode?: 'dine_in' | 'pickup';
  fromDiscovery?: boolean;
  onOpenPublicProfile?: (slug: string) => void;
  onBackHome: () => void;
}

const ORDER_STEPS: Array<{ status: OrderStatus; label: string }> = [
  { status: 'new', label: 'Sent' },
  { status: 'accepted', label: 'Accepted' },
  { status: 'preparing', label: 'Cooking' },
  { status: 'ready', label: 'Ready' },
  { status: 'served', label: 'Served' },
];

const WAITER_REASONS = [
  'Call Waiter',
  'Water & Glasses',
  'Extra Plate',
  'Tissue & Napkins',
  'Extra Cutlery',
  'Bring Bill / UPI QR',
  'General Assistance',
];

export const CustomerOrdering: React.FC<CustomerOrderingProps> = ({
  restaurantId,
  tableId,
  qrToken,
  orderMode = 'dine_in',
  fromDiscovery = false,
  onOpenPublicProfile,
  onBackHome,
}) => {
  const isDemo = restaurantId === 'demo_sandbox';
  const isPickup = orderMode === 'pickup';
  const demo = useDemo();

  const virtualPickupTable: RestaurantTable = useMemo(
    () => ({
      id: 'pickup',
      restaurantId,
      tableNumber: 'Pickup',
      label: 'Pack & Pickup',
      capacity: 1,
      qrToken: 'pickup_prepaid',
      isActive: true,
    }),
    [restaurantId]
  );

  const [restaurant, setRestaurant] = useState<Restaurant | null>(
    isDemo ? demo.restaurant : null
  );
  const [table, setTable] = useState<RestaurantTable | null>(
    isPickup
      ? virtualPickupTable
      : isDemo
      ? demo.tables.find((t) => t.id === tableId) || demo.tables[0]
      : null
  );
  const [categories, setCategories] = useState<MenuCategory[]>(
    isDemo ? demo.categories : []
  );
  const [menuItems, setMenuItems] = useState<MenuItem[]>(
    isDemo ? demo.menuItems : []
  );
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [cartLocked, setCartLocked] = useState(false);
  const [lockedBy, setLockedBy] = useState('');
  const [activeOrderId, setActiveOrderId] = useState<string>(() => {
    if (!isPickup) return '';
    try {
      return localStorage.getItem(`ordzo_pickup_order_${restaurantId}`) || '';
    } catch {
      return '';
    }
  });
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [demoPickupOrder, setDemoPickupOrder] = useState<Order | null>(null);

  const [loading, setLoading] = useState(!isDemo);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [vegOnly, setVegOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [guestName, setGuestName] = useState<string>(() => {
    try {
      return localStorage.getItem('ordzo_guest_name') || 'Guest';
    } catch {
      return 'Guest';
    }
  });
  const [pickupSlotMinutes, setPickupSlotMinutes] = useState<number>(25);
  const [pickupPhone, setPickupPhone] = useState<string>('');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [selectedPrefs, setSelectedPrefs] = useState<string[]>([]);
  const [editingNoteItemId, setEditingNoteItemId] = useState<string | null>(null);

  // Consented loyalty opt-in state
  const [loyaltyPhone, setLoyaltyPhone] = useState('');
  const [loyaltyConsent, setLoyaltyConsent] = useState(false);
  const [applyRepeatDiscount, setApplyRepeatDiscount] = useState(false);
  const [loyaltySavedNotice, setLoyaltySavedNotice] = useState<string | null>(null);

  const [cartOpen, setCartOpen] = useState(false);
  const [splitModalOpen, setSplitModalOpen] = useState(false);
  const [waiterOpen, setWaiterOpen] = useState(false);
  const [waiterSending, setWaiterSending] = useState(false);
  const [waiterSentMsg, setWaiterSentMsg] = useState<string | null>(null);
  const [waiterErrorMsg, setWaiterErrorMsg] = useState<string | null>(null);
  const [activeWaiterCallId, setActiveWaiterCallId] = useState<string>('');
  const [activeWaiterCall, setActiveWaiterCall] = useState<WaiterCall | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [dismissedTrackerId, setDismissedTrackerId] = useState<string>('');

  // Load restaurant & verify table QR token (or pickup entry)
  useEffect(() => {
    if (isDemo) {
      if (isPickup) {
        setTable(virtualPickupTable);
        setValidationError(null);
      } else {
        const found = demo.tables.find((t) => t.id === tableId);
        if (!found || (qrToken && found.qrToken !== qrToken)) {
          setValidationError('Invalid table QR code.');
        } else {
          setTable(found);
          setValidationError(null);
        }
      }
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setValidationError(null);

    if (isPickup) {
      fetchRestaurantById(restaurantId)
        .then((rest) => {
          if (cancelled) return;
          if (!rest || !rest.isActive) {
            setValidationError('This restaurant is currently unavailable for online pickup.');
            setLoading(false);
            return;
          }
          setRestaurant(rest);
          setTable(virtualPickupTable);
          setLoading(false);
        })
        .catch(() => {
          if (!cancelled) {
            setValidationError('Unable to load pickup menu. Please check your connection.');
            setLoading(false);
          }
        });
      return () => {
        cancelled = true;
      };
    }

    Promise.all([fetchRestaurantById(restaurantId), fetchTableById(restaurantId, tableId)])
      .then(([rest, tbl]) => {
        if (cancelled) return;
        if (!rest || !rest.isActive) {
          setValidationError('This restaurant menu is currently unavailable.');
          setLoading(false);
          return;
        }
        if (!tbl || !tbl.isActive || tbl.qrToken !== qrToken) {
          setValidationError(
            'This table QR code is invalid or expired. Please scan the standee on your table.'
          );
          setLoading(false);
          return;
        }
        setRestaurant(rest);
        setTable(tbl);
        ensureTableSession({
          restaurantId: rest.id,
          tableId: tbl.id,
          tableNumber: tbl.tableNumber,
          qrToken: tbl.qrToken,
        }).catch(() => {});
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setValidationError('Unable to load menu. Please check your connection and rescan.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isDemo, isPickup, restaurantId, tableId, qrToken, demo.tables, virtualPickupTable]);

  // Subscribe to real-time menu, categories, shared group cart, and table session
  useEffect(() => {
    if (isDemo) {
      setCategories(demo.categories);
      setMenuItems(demo.menuItems);
      if (isPickup) {
        if (demoPickupOrder) {
          setActiveOrder(demoPickupOrder);
          setActiveOrderId(demoPickupOrder.id);
        }
        return;
      }
      setCartItems(demo.groupCart[tableId] || []);
      const lockState = demo.cartLockedByTable[tableId];
      setCartLocked(Boolean(lockState?.locked));
      setLockedBy(lockState?.lockedBy || '');
      const oid = demo.activeOrderIdByTable[tableId] || '';
      setActiveOrderId(oid);
      setActiveOrder(demo.orders.find((o) => o.id === oid) || null);
      if (activeWaiterCallId) {
        setActiveWaiterCall(demo.waiterCalls.find((w) => w.id === activeWaiterCallId) || null);
      }
      return;
    }

    if (!restaurant || !table) return;
    const unsubCats = subscribeCategories(restaurant.id, setCategories);
    const unsubItems = subscribeMenuItems(restaurant.id, setMenuItems);
    if (isPickup) {
      return () => {
        unsubCats();
        unsubItems();
      };
    }

    const unsubSession = subscribeTableSession(restaurant.id, table.qrToken, (sess) => {
      if (sess?.activeOrderId) {
        setActiveOrderId(sess.activeOrderId);
      }
      setCartLocked(Boolean(sess?.cartLocked));
      setLockedBy(sess?.lockedBy || '');
    });
    const unsubCart = subscribeGroupCart(restaurant.id, table.qrToken, setCartItems);

    return () => {
      unsubCats();
      unsubItems();
      unsubSession();
      unsubCart();
    };
  }, [
    isDemo,
    isPickup,
    demoPickupOrder,
    restaurant,
    table,
    tableId,
    activeWaiterCallId,
    demo.categories,
    demo.menuItems,
    demo.groupCart,
    demo.cartLockedByTable,
    demo.activeOrderIdByTable,
    demo.orders,
    demo.waiterCalls,
  ]);

  // Subscribe to active order status in Firestore
  useEffect(() => {
    if (isDemo || !restaurant || !activeOrderId) return;
    return subscribeSingleOrder(restaurant.id, activeOrderId, setActiveOrder);
  }, [isDemo, restaurant, activeOrderId]);

  // Subscribe to active waiter call status
  useEffect(() => {
    if (isDemo || isPickup || !restaurant || !activeWaiterCallId) return;
    return subscribeSingleWaiterCall(restaurant.id, activeWaiterCallId, setActiveWaiterCall);
  }, [isDemo, isPickup, restaurant, activeWaiterCallId]);

  const handleGuestNameChange = (name: string) => {
    setGuestName(name);
    try {
      localStorage.setItem('ordzo_guest_name', name);
    } catch {
      // Ignore storage failures
    }
  };

  const filteredItems = useMemo(() => {
    return menuItems.filter((item) => {
      if (selectedCategory !== 'all' && item.categoryId !== selectedCategory) return false;
      if (vegOnly && !item.isVeg) return false;
      if (
        searchQuery.trim() &&
        !item.name.toLowerCase().includes(searchQuery.toLowerCase()) &&
        !item.description.toLowerCase().includes(searchQuery.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [menuItems, selectedCategory, vegOnly, searchQuery]);

  const recommendations = useMemo(
    () =>
      computeMenuRecommendations(
        menuItems,
        cartItems,
        isDemo ? demo.orders : [],
        4
      ),
    [menuItems, cartItems, isDemo, demo.orders]
  );

  const participants = useMemo(() => {
    const names = new Set<string>();
    if (guestName.trim()) names.add(guestName.trim());
    cartItems.forEach((c) => {
      if (c.addedBy?.trim()) names.add(c.addedBy.trim());
    });
    return Array.from(names);
  }, [guestName, cartItems]);

  const totalItemsCount = cartItems.reduce((sum, c) => sum + c.quantity, 0);
  const subtotal = cartItems.reduce((sum, c) => sum + c.price * c.quantity, 0);
  const repeatDiscountPct =
    restaurant?.loyaltyEnabled && applyRepeatDiscount
      ? Math.min(50, restaurant.loyaltyRepeatDiscountPct || 10)
      : 0;
  const discountAmount = Math.round((subtotal * repeatDiscountPct) / 100);
  const taxableSubtotal = Math.max(0, subtotal - discountAmount);
  const gst = Math.round(taxableSubtotal * 0.05);
  const grandTotal = taxableSubtotal + gst;

  const handleToggleLock = async () => {
    if (!table || !restaurant) return;
    const nextLocked = !cartLocked;
    const locker = guestName.trim() || 'Table Host';
    if (isDemo) {
      demo.toggleDemoCartLock(table.id, nextLocked, locker);
      return;
    }
    await setTableSessionLock({
      restaurantId: restaurant.id,
      qrToken: table.qrToken,
      cartLocked: nextLocked,
      lockedBy: locker,
    });
  };

  const handleAddDish = async (item: MenuItem) => {
    if (!item.isAvailable || !table || !restaurant || cartLocked) return;
    if (isPickup) {
      setCartItems((prev) => {
        const existing = prev.find((c) => c.menuItemId === item.id);
        if (existing) {
          return prev.map((c) =>
            c.menuItemId === item.id ? { ...c, quantity: Math.min(50, c.quantity + 1) } : c
          );
        }
        return [
          ...prev,
          {
            id: item.id,
            menuItemId: item.id,
            name: item.name,
            price: item.price,
            isVeg: item.isVeg,
            imageUrl: item.imageUrl,
            quantity: 1,
            addedBy: guestName.trim() || 'Guest',
            notes: '',
          },
        ];
      });
      return;
    }
    if (isDemo) {
      demo.addToDemoGroupCart(table.id, item, guestName.trim() || 'Guest');
      return;
    }
    await addOrIncrementGroupCartItem({
      restaurantId: restaurant.id,
      tableId: table.id,
      tableNumber: table.tableNumber,
      qrToken: table.qrToken,
      menuItem: item,
      addedBy: guestName.trim() || 'Guest',
    });
  };

  const handleUpdateQty = async (cartItem: CartItem, delta: number) => {
    if (!table || !restaurant || cartLocked) return;
    if (isPickup) {
      const nextQty = cartItem.quantity + delta;
      setCartItems((prev) =>
        nextQty <= 0
          ? prev.filter((c) => c.id !== cartItem.id)
          : prev.map((c) => (c.id === cartItem.id ? { ...c, quantity: Math.min(50, nextQty) } : c))
      );
      return;
    }
    if (isDemo) {
      demo.updateDemoCartQty(table.id, cartItem.menuItemId, delta);
      return;
    }
    await updateGroupCartQuantity({
      restaurantId: restaurant.id,
      qrToken: table.qrToken,
      cartItemId: cartItem.id,
      quantity: cartItem.quantity + delta,
    });
  };

  const SPICE_OPTIONS = ['Less Spicy', 'Medium Spice', 'Extra Spicy'];

  const toggleCookingPref = (pref: string) => {
    setSelectedPrefs((prev) => {
      if (prev.includes(pref)) {
        return prev.filter((p) => p !== pref);
      }
      const next = SPICE_OPTIONS.includes(pref)
        ? prev.filter((p) => !SPICE_OPTIONS.includes(p))
        : prev;
      return [...next, pref];
    });
  };

  const handleUpdateDishNote = async (cartItem: CartItem, notes: string) => {
    if (!table || !restaurant || cartLocked) return;
    if (isPickup) {
      setCartItems((prev) =>
        prev.map((c) => (c.id === cartItem.id ? { ...c, notes: notes.slice(0, 160) } : c))
      );
      return;
    }
    if (isDemo) {
      demo.updateDemoCartNotes(table.id, cartItem.menuItemId, notes);
      return;
    }
    await updateGroupCartQuantity({
      restaurantId: restaurant.id,
      qrToken: table.qrToken,
      cartItemId: cartItem.id,
      quantity: cartItem.quantity,
      notes,
    });
  };

  const handlePlaceOrder = async () => {
    if (!restaurant || !table || cartItems.length === 0 || submitting) return;
    const cleanPhone = loyaltyPhone.replace(/\s+/g, '');
    const cleanPickupPhone = (pickupPhone || loyaltyPhone).replace(/\s+/g, '');

    if (isPickup && cleanPickupPhone.replace(/[^0-9]/g, '').length < 7) {
      setSubmitError('Please enter a valid mobile number so the kitchen can notify you for pickup.');
      return;
    }
    if (!isPickup && cleanPhone.length > 0 && !loyaltyConsent) {
      setSubmitError('Please check the consent box to enroll in loyalty rewards, or clear your phone number.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    const combinedInstructions = [...selectedPrefs, specialInstructions.trim()]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 300);

    try {
      if (isPickup) {
        const idempotencyKey = `pkp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const checkoutResult = await startRazorpayPickupCheckout({
          restaurantId: restaurant.id,
          restaurantName: restaurant.name,
          idempotencyKey,
          customerName: guestName.trim() || 'Pickup Guest',
          customerPhone: cleanPickupPhone,
          pickupSlotMinutes,
          specialInstructions: combinedInstructions,
          applyRepeatDiscount: restaurant.loyaltyEnabled ? applyRepeatDiscount : false,
          items: cartItems.map((c) => ({
            menuItemId: c.menuItemId,
            quantity: c.quantity,
            addedBy: c.addedBy,
            notes: c.notes,
          })),
        });

        const verifiedOrder: Order = {
          ...checkoutResult.validatedOrder,
          createdAtMs: Date.now(),
        };

        if (!isDemo && !checkoutResult.createdDirectly) {
          await submitPrepaidPickupOrderToFirestore(verifiedOrder);
        }
        if (!isDemo) {
          incrementPopularCounts(
            restaurant.id,
            cartItems.map((c) => c.menuItemId)
          );
          if (fromDiscovery) {
            trackDiscoveryMetric(restaurant.id, 'qrOrdersFromDiscovery');
          }
          try {
            localStorage.setItem(`ordzo_pickup_order_${restaurant.id}`, verifiedOrder.id);
          } catch {
            // ignore storage errors
          }
        } else {
          setDemoPickupOrder(verifiedOrder);
        }

        setActiveOrderId(verifiedOrder.id);
        setActiveOrder(verifiedOrder);
        setCartItems([]);
        setDismissedTrackerId('');
        setSpecialInstructions('');
        setSelectedPrefs([]);
        setCartOpen(false);
        return;
      }

      if (isDemo) {
        const created = await demo.placeDemoOrder({
          tableId: table.id,
          customerName: guestName.trim() || `Table ${table.tableNumber} Guest`,
          specialInstructions: combinedInstructions,
          loyaltyPhone: loyaltyConsent && cleanPhone.length >= 7 ? cleanPhone : undefined,
          applyRepeatDiscount: restaurant.loyaltyEnabled ? applyRepeatDiscount : false,
        });
        if (loyaltyConsent && cleanPhone.length >= 7) {
          setLoyaltySavedNotice('Loyalty visit & points recorded with your consent.');
        }
        setDismissedTrackerId('');
        setSpecialInstructions('');
        setSelectedPrefs([]);
        setCartOpen(false);
        setActiveOrder(created);
      } else {
        const idempotencyKey = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const validated = await prepareOrderOnServer({
          restaurantId: restaurant.id,
          tableId: table.id,
          tableToken: table.qrToken,
          idempotencyKey,
          customerName: guestName.trim() || `Table ${table.tableNumber} Guest`,
          specialInstructions: combinedInstructions,
          applyRepeatDiscount: restaurant.loyaltyEnabled ? applyRepeatDiscount : false,
          items: cartItems.map((c) => ({
            menuItemId: c.menuItemId,
            quantity: c.quantity,
            addedBy: c.addedBy,
            notes: c.notes,
          })),
        });

        await submitValidatedOrderToFirestore({
          validatedOrder: validated,
          cartItemIds: cartItems.map((c) => c.id),
        });
        incrementPopularCounts(
          restaurant.id,
          cartItems.map((c) => c.menuItemId)
        );
        if (fromDiscovery) {
          trackDiscoveryMetric(restaurant.id, 'qrOrdersFromDiscovery');
        }
        if (loyaltyConsent && cleanPhone.length >= 7) {
          await submitLoyaltyCheckin({
            restaurantId: restaurant.id,
            tableId: table.id,
            tableToken: table.qrToken,
            name: guestName.trim() || `Table ${table.tableNumber} Guest`,
            phone: cleanPhone,
            orderNumber: validated.orderNumber,
            orderTotal: validated.total,
          });
          setLoyaltySavedNotice('Loyalty check-in sent to restaurant.');
        }
        setDismissedTrackerId('');
        setSpecialInstructions('');
        setSelectedPrefs([]);
        setCartOpen(false);
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to place order.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCallWaiter = async (reason: string) => {
    if (!restaurant || !table || waiterSending) return;
    setWaiterErrorMsg(null);
    setWaiterSending(true);
    try {
      if (isDemo) {
        const created = demo.triggerDemoWaiterCall(table.id, reason);
        setActiveWaiterCallId(created.id);
        setActiveWaiterCall(created);
      } else {
        const callId = await createWaiterCall({
          restaurantId: restaurant.id,
          tableId: table.id,
          tableNumber: table.tableNumber,
          tableToken: table.qrToken,
          reason,
        });
        setActiveWaiterCallId(callId);
      }
      setWaiterSentMsg(`Waiter notified for Table ${table.tableNumber}: "${reason}"`);
      setTimeout(() => {
        setWaiterOpen(false);
        setWaiterSentMsg(null);
      }, 1500);
    } catch (err) {
      setWaiterErrorMsg(
        err instanceof Error ? err.message : 'Please wait a moment before sending another alert.'
      );
    } finally {
      setWaiterSending(false);
    }
  };

  const handleRequestCounterPay = async (method: 'pay_at_counter' | 'upi_counter') => {
    if (!activeOrder || !restaurant) return;
    if (isDemo) {
      demo.updateDemoOrderPayment(activeOrder.id, 'counter_requested', method);
      return;
    }
    await updateOrderPaymentStatus(restaurant.id, activeOrder.id, 'counter_requested', method);
  };

  if (loading) {
    return (
      <div className="min-h-screen w-full overflow-x-clip bg-[#FAFAFA] p-4 max-w-4xl mx-auto space-y-4">
        <div className="h-20 bg-white border border-zinc-200 rounded-2xl animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-60 bg-white border border-zinc-200 rounded-2xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (validationError || !restaurant || !table) {
    return (
      <div className="min-h-screen w-full overflow-x-clip bg-[#FAFAFA] flex items-center justify-center p-4 sm:p-6">
        <div className="max-w-md w-full bg-white border border-zinc-200 rounded-2xl p-6 sm:p-8 text-center">
          <div className="w-12 h-12 rounded-xl bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="font-display text-xl font-bold text-[#18181B] mb-2">
            Unable to Open Table Menu
          </h1>
          <p className="text-sm text-zinc-600 mb-6">
            {validationError || 'Please scan a valid QR code on your dining table.'}
          </p>
          <button
            type="button"
            onClick={onBackHome}
            className="px-5 py-2.5 rounded-lg bg-[#FACC15] text-[#18181B] text-sm font-semibold hover:bg-[#EAB308] cursor-pointer"
          >
            Back to Ordzo
          </button>
        </div>
      </div>
    );
  }

  const showTracker = activeOrder && activeOrder.id !== dismissedTrackerId;
  const currentStepIdx = activeOrder
    ? ORDER_STEPS.findIndex((s) => s.status === activeOrder.status)
    : -1;

  const renderLoyaltyOptIn = () => {
    if (restaurant.loyaltyEnabled === false) return null;
    return (
      <div className="mt-3 p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#18181B] flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
            Optional Guest Loyalty
          </span>
          <span className="font-mono text-[10px] font-semibold text-[#B45309]">
            {restaurant.loyaltyPointsPer100 || 10} pts / ₹100
          </span>
        </div>
        {restaurant.loyaltyOfferText && (
          <p className="text-[11px] text-amber-900">{restaurant.loyaltyOfferText}</p>
        )}
        <input
          type="tel"
          maxLength={15}
          value={loyaltyPhone}
          onChange={(e) => setLoyaltyPhone(e.target.value)}
          placeholder="Mobile number (optional)"
          className="w-full px-2.5 py-1.5 rounded-lg border border-amber-200 bg-white text-xs text-[#18181B] focus:outline-none focus:border-amber-500"
        />
        <label className="flex items-start gap-2 text-[11px] text-zinc-700 cursor-pointer">
          <input
            type="checkbox"
            checked={loyaltyConsent}
            onChange={(e) => setLoyaltyConsent(e.target.checked)}
            className="mt-0.5 rounded accent-[#B45309]"
          />
          <span>
            I consent to share my mobile number with {restaurant.name} to earn points &amp; repeat dining rewards.
          </span>
        </label>
        {loyaltyConsent && loyaltyPhone.replace(/\s+/g, '').length >= 7 && (
          <label className="flex items-center gap-2 text-[11px] font-semibold text-[#B45309] cursor-pointer">
            <input
              type="checkbox"
              checked={applyRepeatDiscount}
              onChange={(e) => setApplyRepeatDiscount(e.target.checked)}
              className="rounded accent-[#B45309]"
            />
            <span>
              Apply {restaurant.loyaltyRepeatDiscountPct || 10}% repeat-guest reward (-₹
              {Math.round((subtotal * Math.min(50, restaurant.loyaltyRepeatDiscountPct || 10)) / 100)})
            </span>
          </label>
        )}
      </div>
    );
  };

  const renderPickupSchedulingControls = () => {
    if (!isPickup) return null;
    const SLOTS = [15, 25, 40, 60];
    return (
      <div className="mb-3 pt-2 border-t border-[#E7E2D8] space-y-2.5">
        <div>
          <div className="flex items-center justify-between text-xs font-semibold text-[#1C1917] mb-1.5">
            <span>When will you collect?</span>
            <span className="text-[11px] font-medium text-[#B45309]">Online Payment Required</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {SLOTS.map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => setPickupSlotMinutes(mins)}
                className={`py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                  pickupSlotMinutes === mins
                    ? 'border-amber-500 bg-amber-50 text-[#B45309]'
                    : 'border-[#E7E2D8] bg-[#FFFDF9] text-stone-600'
                }`}
              >
                {mins} mins
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#1C1917] mb-1">
            Mobile Number for Pickup Alert
          </label>
          <input
            type="tel"
            maxLength={15}
            value={pickupPhone}
            onChange={(e) => setPickupPhone(e.target.value)}
            placeholder="e.g. 98XXXXXXXX"
            className="w-full px-3 py-2 rounded-xl border border-[#E7E2D8] bg-[#FFFDF9] text-xs text-[#1C1917] focus:outline-none focus:border-amber-500"
          />
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#FAF8F5] text-[#1C1917] pb-24 lg:pb-10">
      {/* Compact Sticky Mobile Top Bar */}
      <header className="sticky top-0 z-30 w-full bg-[#FFFDF9]/95 backdrop-blur-md border-b border-[#E7E2D8] h-14 px-3 sm:px-6 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBackHome}
            aria-label="Back to home"
            className="min-w-[40px] min-h-[40px] shrink-0 flex items-center justify-center rounded-lg text-stone-600 hover:bg-stone-100 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="font-display text-sm font-bold text-[#1C1917] truncate">
              {restaurant.name}
            </div>
            <div className="text-xs text-[#B45309] font-semibold truncate">
              {isPickup
                ? `Pack & Pickup · Prepaid (${pickupSlotMinutes}m)`
                : `Table ${table.tableNumber} · Live Room (${participants.length})`}
            </div>
          </div>
        </div>

        {!isPickup && (
          <button
            type="button"
            onClick={() => {
              setWaiterErrorMsg(null);
              setWaiterOpen(true);
            }}
            className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E7E2D8] bg-[#FFFDF9] text-xs font-semibold text-[#1C1917] hover:bg-[#FAF8F5] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BellRing className="w-3.5 h-3.5 text-[#B45309]" />
            Call Waiter
          </button>
        )}
      </header>

      <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 pt-4 sm:pt-5">
        {/* Restaurant Branding & Table Live Room Header */}
        <div className="bg-[#FFFDF9] border border-[#E7E2D8] rounded-2xl p-4 sm:p-5 mb-4 flex flex-col gap-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 break-words">
                <span>
                  {restaurant.cuisine} · {restaurant.city}
                </span>
                {onOpenPublicProfile && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenPublicProfile(isDemo ? 'kaveri-spice-courtyard' : restaurant.id)
                    }
                    className="font-semibold text-[#B45309] hover:underline cursor-pointer"
                  >
                    · View Restaurant Info &amp; Reviews
                  </button>
                )}
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1C1917] mt-0.5 break-words">
                {restaurant.name}
              </h1>
              {restaurant.tagline && (
                <p className="text-sm text-stone-600 mt-1 break-words">{restaurant.tagline}</p>
              )}
            </div>

            <div className="flex items-center gap-3 bg-amber-50/70 border border-amber-200 rounded-xl px-3.5 py-2.5 shrink-0 w-full md:w-auto">
              <Users className="w-4 h-4 text-[#B45309] shrink-0" />
              <div className="min-w-0 flex-1">
                <label className="block text-[11px] font-medium text-amber-900">
                  {isPickup ? 'Your Name (Pack & Pickup)' : `Your Name (Table ${table.tableNumber})`}
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={guestName}
                  onChange={(e) => handleGuestNameChange(e.target.value)}
                  placeholder="Your name"
                  className="bg-transparent text-sm font-semibold text-[#1C1917] focus:outline-none w-full md:w-36"
                />
              </div>
            </div>
          </div>

          {/* Live Room Participants & Lock Control (Dine-In Only) */}
          {!isPickup && (
            <div className="pt-3 border-t border-[#E7E2D8] flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <span className="text-[11px] font-semibold text-stone-500 mr-1">
                  At Table {table.tableNumber}:
                </span>
                {participants.map((p) => (
                  <span
                    key={p}
                    className="px-2 py-0.5 rounded-md bg-stone-100 text-[11px] font-medium text-[#1C1917] truncate max-w-[120px]"
                  >
                    {p}
                  </span>
                ))}
              </div>

              <button
                type="button"
                onClick={handleToggleLock}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                  cartLocked
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-[#E7E2D8] bg-[#FFFDF9] text-stone-700 hover:bg-[#FAF8F5]'
                }`}
              >
                {cartLocked ? (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    Unlock Cart ({lockedBy || 'Host'})
                  </>
                ) : (
                  <>
                    <Unlock className="w-3.5 h-3.5 text-[#B45309]" />
                    Lock Cart Before Ordering
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Live Waiter Request Status Banner */}
        {activeWaiterCall && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-amber-950 min-w-0">
              <BellRing className="w-4 h-4 text-amber-600 shrink-0" />
              <span className="font-semibold">Waiter Alert:</span>
              <span className="truncate">{activeWaiterCall.reason}</span>
              <span className="font-mono px-2 py-0.5 rounded bg-white border border-amber-200 text-[11px] font-semibold capitalize shrink-0">
                {activeWaiterCall.status === 'acknowledged'
                  ? 'Staff On The Way'
                  : activeWaiterCall.status}
              </span>
            </div>
            {activeWaiterCall.status === 'resolved' && (
              <button
                type="button"
                onClick={() => {
                  setActiveWaiterCallId('');
                  setActiveWaiterCall(null);
                }}
                className="text-xs font-semibold text-amber-900 hover:underline cursor-pointer"
              >
                Dismiss
              </button>
            )}
          </div>
        )}

        {/* Loyalty Confirmation Notice */}
        {loyaltySavedNotice && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 mb-4 flex items-center justify-between gap-2 text-xs text-amber-900">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#B45309] shrink-0" />
              {loyaltySavedNotice}
            </span>
            <button
              type="button"
              onClick={() => setLoyaltySavedNotice(null)}
              className="text-amber-700 hover:text-amber-950 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Live Order Tracker Card */}
        {showTracker && (
          <div className="bg-[#FFFDF9] border border-amber-200 rounded-2xl p-4 sm:p-5 mb-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-sm font-bold text-[#1C1917]">
                    {activeOrder.orderNumber}
                  </span>
                  <span className="text-xs text-stone-500">
                    · {activeOrder.orderType === 'pickup' ? `Pack & Pickup (${activeOrder.pickupSlotLabel || 'Scheduled'})` : `Table ${activeOrder.tableNumber}`}
                  </span>
                  {activeOrder.estimatedPrepMinutes && activeOrder.status !== 'served' && activeOrder.status !== 'rejected' && (
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#B45309] bg-amber-50 px-2 py-0.5 rounded">
                      <Clock className="w-3 h-3" />
                      Est. ~{activeOrder.estimatedPrepMinutes}m
                    </span>
                  )}
                </div>
                <p className="text-xs text-stone-600 mt-0.5">
                  Total ₹{activeOrder.total} ·{' '}
                  {activeOrder.paymentStatus === 'paid_verified'
                    ? activeOrder.paymentMethod === 'razorpay_online'
                      ? 'Paid Online (Verified)'
                      : 'Paid (Counter Verified)'
                    : activeOrder.paymentStatus === 'counter_requested'
                    ? 'Counter Settlement Requested'
                    : 'Pay at Counter'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                {activeOrder.orderType !== 'pickup' && (
                  <button
                    type="button"
                    onClick={() => setSplitModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E7E2D8] bg-[#FFFDF9] text-xs font-semibold text-[#1C1917] hover:bg-[#FAF8F5] cursor-pointer"
                  >
                    <Split className="w-3.5 h-3.5 text-[#B45309]" />
                    Split Bill &amp; Pay
                  </button>
                )}
                <StatusBadge status={activeOrder.status} />
                {['served', 'rejected'].includes(activeOrder.status) && (
                  <button
                    type="button"
                    onClick={() => setDismissedTrackerId(activeOrder.id)}
                    className="p-1.5 rounded-lg text-stone-400 hover:text-[#1C1917] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {activeOrder.status === 'rejected' ? (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                This order was declined by the kitchen. Please tap Call Waiter for assistance or
                place a new order.
              </div>
            ) : (
              <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
                {ORDER_STEPS.map((st, idx) => {
                  const done = idx <= currentStepIdx;
                  return (
                    <div key={st.status} className="text-center min-w-0">
                      <div
                        className={`h-1.5 rounded-full mb-1.5 transition-colors ${
                          done ? 'bg-[#FACC15]' : 'bg-zinc-200'
                        }`}
                      />
                      <span
                        className={`text-[10px] sm:text-[11px] font-medium block leading-tight truncate ${
                          done ? 'text-[#18181B]' : 'text-zinc-400'
                        }`}
                      >
                        {st.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
          {/* Menu Browser */}
          <div className="lg:col-span-8 min-w-0 w-full space-y-4 sm:space-y-5">
            {/* Search & Filters */}
            <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 w-full">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search dishes..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-zinc-200 bg-white text-sm focus:outline-none focus:border-amber-500"
                />
              </div>
              <button
                type="button"
                onClick={() => setVegOnly(!vegOnly)}
                className={`min-h-[44px] px-4 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  vegOnly
                    ? 'border-amber-500 bg-amber-50 text-[#B45309]'
                    : 'border-zinc-200 bg-white text-zinc-700'
                }`}
              >
                Veg Only
              </button>
            </div>

            {/* Category Tabs */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 w-full max-w-full scrollbar-none">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  selectedCategory === 'all'
                    ? 'bg-[#18181B] text-white'
                    : 'bg-white border border-zinc-200 text-zinc-600'
                }`}
              >
                All Menu
              </button>
              {categories
                .filter((c) => c.isActive)
                .map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      selectedCategory === cat.id
                        ? 'bg-[#18181B] text-white'
                        : 'bg-white border border-zinc-200 text-zinc-600'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
            </div>

            {/* Smart Chef & Table Pairings */}
            {recommendations.length > 0 && (
              <div className="bg-white border border-zinc-200 rounded-2xl p-4">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#18181B]">
                    <Sparkles className="w-3.5 h-3.5 text-[#B45309]" />
                    Recommended Add-Ons for Your Table
                  </div>
                  <span className="text-[11px] text-zinc-500">Popular &amp; Chef Pairings</span>
                </div>
                <div className="flex gap-3 overflow-x-auto pb-1 scrollbar-none">
                  {recommendations.map((rec) => (
                    <div
                      key={rec.item.id}
                      className="min-w-[210px] max-w-[230px] shrink-0 border border-zinc-200 rounded-xl p-2.5 flex items-center gap-2.5 bg-zinc-50/70"
                    >
                      <DishImage
                        src={rec.item.imageUrl}
                        alt={rec.item.name}
                        className="w-12 h-12 rounded-lg object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-semibold text-[#B45309] truncate">
                          {rec.reason}
                        </div>
                        <div className="text-xs font-bold text-[#18181B] truncate">
                          {rec.item.name}
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-1">
                          <span className="font-mono text-xs font-bold text-[#18181B] tabular-nums">
                            ₹{rec.item.price}
                          </span>
                          <button
                            type="button"
                            disabled={cartLocked}
                            onClick={() => handleAddDish(rec.item)}
                            className="px-2.5 py-1 rounded-md bg-[#FACC15] text-[#18181B] text-[11px] font-semibold hover:bg-[#EAB308] disabled:opacity-40 cursor-pointer"
                          >
                            + Add
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Dish Grid */}
            {filteredItems.length === 0 ? (
              <div className="bg-white border border-zinc-200 rounded-2xl p-8 sm:p-10 text-center text-sm text-zinc-500">
                No dishes match your search.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full">
                {filteredItems.map((item) => {
                  const inCart = cartItems.find((c) => c.menuItemId === item.id);
                  return (
                    <div
                      key={item.id}
                      className="bg-white border border-zinc-200 rounded-2xl overflow-hidden flex flex-col min-w-0 w-full"
                    >
                      <div className="aspect-[4/3] bg-zinc-100 relative overflow-hidden">
                        <DishImage
                          src={item.imageUrl}
                          alt={item.name}
                          className="w-full h-full object-cover"
                        />
                        {!item.isAvailable && (
                          <div className="absolute inset-0 bg-zinc-900/60 flex items-center justify-center">
                            <span className="px-3 py-1 rounded-md bg-white text-xs font-bold text-[#18181B]">
                              Sold Out
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between min-w-0">
                        <div className="min-w-0">
                          <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 mb-1">
                            <span className="flex items-center gap-1.5 shrink-0">
                              <span
                                className={`inline-block w-2.5 h-2.5 rounded-xs ${
                                  item.isVeg ? 'bg-emerald-600' : 'bg-red-600'
                                }`}
                              />
                              {item.isVeg ? 'Veg' : 'Non-Veg'}
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono shrink-0">
                              <Clock className="w-3 h-3" />
                              {item.prepTimeMinutes}m
                            </span>
                          </div>
                          <h2 className="font-display text-base font-bold text-[#18181B] break-words">
                            {item.name}
                          </h2>
                          <p className="text-xs text-zinc-600 mt-1 line-clamp-2 break-words">
                            {item.description}
                          </p>
                        </div>

                        <div className="mt-4 pt-3 border-t border-zinc-100 flex items-center justify-between gap-2">
                          <span className="font-mono text-base font-bold text-[#18181B] tabular-nums shrink-0">
                            ₹{item.price}
                          </span>

                          {!item.isAvailable ? (
                            <span className="text-xs font-medium text-zinc-400">
                              Unavailable
                            </span>
                          ) : inCart ? (
                            <div className="inline-flex items-center gap-1 border border-zinc-200 rounded-xl p-1 shrink-0">
                              <button
                                type="button"
                                disabled={cartLocked}
                                aria-label={`Remove one ${item.name}`}
                                onClick={() => handleUpdateQty(inCart, -1)}
                                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 cursor-pointer"
                              >
                                <Minus className="w-4 h-4" />
                              </button>
                              <span className="font-mono text-sm font-bold w-6 text-center tabular-nums">
                                {inCart.quantity}
                              </span>
                              <button
                                type="button"
                                disabled={cartLocked}
                                aria-label={`Add one ${item.name}`}
                                onClick={() => handleUpdateQty(inCart, 1)}
                                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 cursor-pointer"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={cartLocked}
                              onClick={() => handleAddDish(item)}
                              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#FACC15] text-[#18181B] text-sm font-semibold hover:bg-[#EAB308] active:scale-[0.98] disabled:opacity-40 transition-all shrink-0 cursor-pointer"
                            >
                              Add
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Desktop Group / Pickup Cart Sidebar */}
          <aside className="hidden lg:block lg:col-span-4 min-w-0 w-full sticky top-20 bg-[#FFFDF9] border border-[#E7E2D8] rounded-2xl p-6">
            <div className="flex items-center justify-between pb-4 border-b border-[#E7E2D8] gap-2">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold text-[#1C1917] truncate">
                  {isPickup ? 'Pack & Pickup Basket' : `Table ${table.tableNumber} Group Cart`}
                </h2>
                <p className="text-xs text-stone-500">
                  {isPickup
                    ? 'Prepay online & collect freshly packed at your slot'
                    : cartLocked
                    ? `Locked by ${lockedBy || 'Host'} — ready to confirm`
                    : 'Shared live with everyone at your table'}
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-[#B45309] tabular-nums shrink-0">
                {totalItemsCount} items
              </span>
            </div>

            {cartItems.length === 0 ? (
              <div className="py-12 text-center">
                <UtensilsCrossed className="w-8 h-8 text-stone-300 mx-auto mb-2" />
                <p className="text-sm text-stone-500">
                  {isPickup
                    ? 'Tap Add on any dish to pack your prepaid pickup order.'
                    : "Tap Add on any dish to start your table's group order."}
                </p>
              </div>
            ) : (
              <>
                <div className="divide-y divide-zinc-100 max-h-64 overflow-y-auto my-3">
                  {cartItems.map((c) => {
                    const isEditingNote = editingNoteItemId === c.id;
                    return (
                      <div key={c.id} className="py-3 space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#18181B] truncate">
                              {c.name}
                            </div>
                            <div className="text-xs text-zinc-500">
                              Added by {c.addedBy} · ₹{c.price}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={cartLocked}
                              onClick={() => handleUpdateQty(c, -1)}
                              className="w-7 h-7 rounded-lg border border-zinc-200 flex items-center justify-center hover:bg-zinc-50 disabled:opacity-40 cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="font-mono text-xs font-bold w-5 text-center tabular-nums">
                              {c.quantity}
                            </span>
                            <button
                              type="button"
                              disabled={cartLocked}
                              onClick={() => handleUpdateQty(c, 1)}
                              className="w-7 h-7 rounded-lg border border-zinc-200 flex items-center justify-center hover:bg-zinc-50 disabled:opacity-40 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {isEditingNote ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              maxLength={160}
                              disabled={cartLocked}
                              value={c.notes || ''}
                              onChange={(e) => handleUpdateDishNote(c, e.target.value)}
                              placeholder="How should we cook this dish?"
                              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-amber-300 text-xs focus:outline-none focus:border-amber-500"
                            />
                            <button
                              type="button"
                              onClick={() => setEditingNoteItemId(null)}
                              className="px-2 py-1 text-[11px] font-semibold text-[#B45309] hover:bg-amber-50 rounded cursor-pointer shrink-0"
                            >
                              Done
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={cartLocked}
                            onClick={() => setEditingNoteItemId(c.id)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-[#B45309] disabled:opacity-50 cursor-pointer"
                          >
                            <MessageSquare className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              {c.notes ? `Prep note: ${c.notes}` : 'Add dish prep note (spice, butter, etc.)'}
                            </span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Cooking & Dining Preferences */}
                <div className="mb-3 pt-2 border-t border-zinc-100">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#18181B] mb-2">
                    <Flame className="w-3.5 h-3.5 text-[#B45309]" />
                    How would you like your food?
                  </div>
                  <div className="flex flex-wrap gap-1.5 mb-2.5">
                    {COOKING_PREFERENCE_CHIPS.map((pref) => {
                      const active = selectedPrefs.includes(pref);
                      return (
                        <button
                          key={pref}
                          type="button"
                          onClick={() => toggleCookingPref(pref)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                            active
                              ? 'border-amber-500 bg-amber-50 text-[#B45309]'
                              : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300'
                          }`}
                        >
                          {pref}
                        </button>
                      );
                    })}
                  </div>
                  <label className="block text-xs font-medium text-zinc-600 mb-1">
                    Custom Kitchen Note (Optional)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={220}
                    value={specialInstructions}
                    onChange={(e) => setSpecialInstructions(e.target.value)}
                    placeholder="e.g. No peanuts, serve starters first, extra chutney..."
                    className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs focus:outline-none focus:border-amber-500"
                  />
                </div>

                {renderPickupSchedulingControls()}
                {renderLoyaltyOptIn()}

                <div className="space-y-1.5 pt-3 mt-3 border-t border-[#E7E2D8] text-xs text-stone-600">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">₹{subtotal}</span>
                  </div>
                  {discountAmount > 0 && (
                    <div className="flex justify-between text-[#B45309] font-medium">
                      <span>Repeat Guest Discount ({repeatDiscountPct}%)</span>
                      <span className="font-mono tabular-nums">-₹{discountAmount}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>GST (5% · CGST + SGST)</span>
                    <span className="font-mono tabular-nums">₹{gst}</span>
                  </div>
                  <div className="flex justify-between text-base font-bold text-[#1C1917] pt-1">
                    <span>Total</span>
                    <span className="font-mono tabular-nums">₹{grandTotal}</span>
                  </div>
                </div>

                {submitError && (
                  <p className="text-xs text-red-600 mt-3">{submitError}</p>
                )}

                <button
                  type="button"
                  disabled={submitting}
                  onClick={handlePlaceOrder}
                  className="mt-4 w-full py-3 rounded-xl bg-[#FACC15] text-[#1C1917] text-sm font-semibold hover:bg-[#EAB308] disabled:opacity-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ChefHat className="w-4 h-4" />
                  {submitting
                    ? isPickup
                      ? 'Opening Online Payment...'
                      : 'Confirming Order...'
                    : isPickup
                    ? `Pay Online & Place Pickup · ₹${grandTotal}`
                    : `Confirm Group Order · ₹${grandTotal}`}
                </button>
              </>
            )}
          </aside>
        </div>
      </div>

      {/* Mobile Sticky Bottom Cart Trigger */}
      {totalItemsCount > 0 && (
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 p-3 bg-gradient-to-t from-[#FAF8F5] via-[#FAF8F5] to-transparent">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="w-full h-12 px-4 rounded-xl bg-[#FACC15] text-[#1C1917] font-semibold text-sm flex items-center justify-between gap-2 shadow-lg active:scale-[0.98] transition-transform cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 min-w-0 truncate">
              <ShoppingBag className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {totalItemsCount} items in {isPickup ? 'Pickup' : 'Group Cart'}
              </span>
            </span>
            <span className="font-mono tabular-nums shrink-0">₹{grandTotal} · Review</span>
          </button>
        </div>
      )}

      {/* Mobile Cart Bottom Sheet */}
      {cartOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-xs flex items-end">
          <div className="bg-[#FFFDF9] w-full max-w-full rounded-t-3xl p-4 sm:p-5 max-h-[88vh] flex flex-col">
            <div className="w-10 h-1.5 bg-stone-300 rounded-full mx-auto mb-3 shrink-0" />
            <div className="flex items-center justify-between pb-3 border-b border-[#E7E2D8] gap-2 shrink-0">
              <div className="min-w-0">
                <h3 className="font-display text-lg font-bold text-[#1C1917] truncate">
                  {isPickup ? 'Pack & Pickup Order' : `Table ${table.tableNumber} Group Order`}
                </h3>
                <p className="text-xs text-stone-500">
                  {isPickup
                    ? 'Prepay online & collect hot at your selected time'
                    : cartLocked
                    ? `Cart locked by ${lockedBy || 'Host'}`
                    : 'Review items from everyone at your table'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="min-w-[40px] min-h-[40px] shrink-0 flex items-center justify-center rounded-lg text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 my-2 pr-0.5">
              {cartItems.map((c) => {
                const isEditingNote = editingNoteItemId === c.id;
                return (
                  <div key={c.id} className="py-3 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#0F172A] truncate">{c.name}</div>
                        <div className="text-xs text-slate-500">
                          Added by {c.addedBy} · ₹{c.price}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={cartLocked}
                          onClick={() => handleUpdateQty(c, -1)}
                          className="min-w-[36px] min-h-[36px] rounded-lg border border-slate-200 flex items-center justify-center disabled:opacity-40"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="font-mono text-sm font-bold w-6 text-center tabular-nums">
                          {c.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={cartLocked}
                          onClick={() => handleUpdateQty(c, 1)}
                          className="min-w-[36px] min-h-[36px] rounded-lg border border-slate-200 flex items-center justify-center disabled:opacity-40"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    {isEditingNote ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          maxLength={160}
                          disabled={cartLocked}
                          value={c.notes || ''}
                          onChange={(e) => handleUpdateDishNote(c, e.target.value)}
                          placeholder="Spice level, Jain, less oil..."
                          className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-amber-300 text-xs focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setEditingNoteItemId(null)}
                          className="px-2.5 py-1.5 text-xs font-semibold text-[#B45309] shrink-0"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={cartLocked}
                        onClick={() => setEditingNoteItemId(c.id)}
                        className="inline-flex items-center gap-1.5 text-xs text-zinc-500 hover:text-[#B45309] disabled:opacity-40"
                      >
                        <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {c.notes ? `Prep note: ${c.notes}` : 'Add dish prep note'}
                        </span>
                      </button>
                    )}
                  </div>
                );
              })}

              <div className="pt-3 pb-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#18181B] mb-1.5">
                  <Flame className="w-3.5 h-3.5 text-[#B45309]" />
                  How should we cook &amp; serve?
                </div>
                <div className="flex flex-wrap gap-1.5 mb-2.5">
                  {COOKING_PREFERENCE_CHIPS.map((pref) => {
                    const active = selectedPrefs.includes(pref);
                    return (
                      <button
                        key={pref}
                        type="button"
                        onClick={() => toggleCookingPref(pref)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium ${
                          active
                            ? 'border-amber-500 bg-amber-50 text-[#B45309]'
                            : 'border-zinc-200 bg-white text-zinc-600'
                        }`}
                      >
                        {pref}
                      </button>
                    );
                  })}
                </div>
                <textarea
                  rows={2}
                  maxLength={220}
                  value={specialInstructions}
                  onChange={(e) => setSpecialInstructions(e.target.value)}
                  placeholder="Any allergy or cooking instruction for the chef..."
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-sm mb-2"
                />
                {renderPickupSchedulingControls()}
                {renderLoyaltyOptIn()}
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-stone-600 mb-3 px-1 pt-2 border-t border-[#E7E2D8] shrink-0">
              <span>
                Subtotal ₹{subtotal}
                {discountAmount > 0 ? ` - ₹${discountAmount}` : ''} + GST ₹{gst}
              </span>
              <span className="font-mono font-bold text-[#1C1917] tabular-nums">₹{grandTotal}</span>
            </div>

            {submitError && <p className="text-xs text-red-600 mb-2">{submitError}</p>}

            <button
              type="button"
              disabled={submitting || cartItems.length === 0}
              onClick={handlePlaceOrder}
              className="w-full h-12 rounded-xl bg-[#FACC15] text-[#1C1917] font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50 shrink-0"
            >
              {submitting
                ? isPickup
                  ? 'Opening Online Payment...'
                  : 'Confirming...'
                : isPickup
                ? `Pay Online & Place Pickup · ₹${grandTotal}`
                : `Place Group Order · ₹${grandTotal}`}
            </button>
          </div>
        </div>
      )}

      {/* Split Bill & Pay-at-Counter Modal */}
      {splitModalOpen && activeOrder && (
        <SplitBillModal
          order={activeOrder}
          onClose={() => setSplitModalOpen(false)}
          onRequestCounterPay={handleRequestCounterPay}
        />
      )}

      {/* Call Waiter Bottom Sheet / Modal */}
      {waiterOpen && (
        <div className="fixed inset-0 z-50 bg-zinc-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-[#18181B]">
                Call Waiter · Table {table.tableNumber}
              </h3>
              <button
                type="button"
                onClick={() => setWaiterOpen(false)}
                className="p-2 rounded-lg text-zinc-400 hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {waiterErrorMsg && (
              <div className="mb-3 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                {waiterErrorMsg}
              </div>
            )}

            {waiterSentMsg ? (
              <div className="py-6 text-center">
                <CheckCircle2 className="w-10 h-10 text-[#B45309] mx-auto mb-3" />
                <p className="text-sm font-medium text-[#18181B]">{waiterSentMsg}</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {WAITER_REASONS.map((reason) => (
                  <button
                    key={reason}
                    type="button"
                    disabled={waiterSending}
                    onClick={() => handleCallWaiter(reason)}
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-zinc-200 text-left text-xs sm:text-sm font-medium text-[#18181B] hover:border-amber-500 hover:bg-amber-50/50 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {reason}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
