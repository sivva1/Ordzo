import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  DEMO_CATEGORIES,
  DEMO_MENU_ITEMS,
  DEMO_RESTAURANT,
  DEMO_TABLES,
  INITIAL_DEMO_ORDERS,
  INITIAL_DEMO_WAITER_CALLS,
} from '../data/demoData';
import { prepareOrderOnServer } from '../lib/firestoreService';
import {
  CartItem,
  LoyaltyCustomer,
  MenuCategory,
  MenuItem,
  Order,
  OrderStatus,
  PaymentVerificationStatus,
  Restaurant,
  RestaurantTable,
  WaiterCall,
  WaiterCallStatus,
} from '../types';

interface DemoContextValue {
  restaurant: Restaurant;
  categories: MenuCategory[];
  menuItems: MenuItem[];
  tables: RestaurantTable[];
  orders: Order[];
  waiterCalls: WaiterCall[];
  groupCart: Record<string, CartItem[]>;
  cartLockedByTable: Record<string, { locked: boolean; lockedBy: string }>;
  activeOrderIdByTable: Record<string, string>;
  demoCustomers: LoyaltyCustomer[];
  addToDemoGroupCart: (tableId: string, item: MenuItem, addedBy: string, notes?: string) => void;
  updateDemoCartQty: (tableId: string, menuItemId: string, delta: number) => void;
  updateDemoCartNotes: (tableId: string, menuItemId: string, notes: string) => void;
  toggleDemoCartLock: (tableId: string, locked: boolean, lockedBy: string) => void;
  placeDemoOrder: (input: {
    tableId: string;
    customerName: string;
    specialInstructions: string;
    loyaltyPhone?: string;
    applyRepeatDiscount?: boolean;
  }) => Promise<Order>;
  updateDemoOrderStatus: (orderId: string, status: OrderStatus) => void;
  updateDemoOrderPayment: (
    orderId: string,
    paymentStatus: PaymentVerificationStatus,
    paymentMethod?: 'pay_at_counter' | 'upi_counter'
  ) => void;
  toggleDemoItemAvailability: (itemId: string) => void;
  triggerDemoWaiterCall: (tableId: string, reason: string) => WaiterCall;
  updateDemoWaiterCallStatus: (callId: string, status: WaiterCallStatus) => void;
  resetDemoSandbox: () => void;
}

const DemoContext = createContext<DemoContextValue | null>(null);

const CHANNEL_NAME = 'ordzo_demo_sync_v2';

const INITIAL_DEMO_CUSTOMERS: LoyaltyCustomer[] = [
  {
    id: 'demo_cust_1',
    restaurantId: 'demo_sandbox',
    name: 'Aarav Mehta',
    phone: '9845012345',
    consentGiven: true,
    visitCount: 4,
    pointsBalance: 240,
    totalSpent: 2450,
    lastOrderNumber: 'ORD-1041',
  },
  {
    id: 'demo_cust_2',
    restaurantId: 'demo_sandbox',
    name: 'Ananya Rao',
    phone: '9900112233',
    consentGiven: true,
    visitCount: 2,
    pointsBalance: 110,
    totalSpent: 1180,
    lastOrderNumber: 'ORD-1042',
  },
];

export const DemoProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [menuItems, setMenuItems] = useState<MenuItem[]>(DEMO_MENU_ITEMS);
  const [orders, setOrders] = useState<Order[]>(INITIAL_DEMO_ORDERS);
  const [waiterCalls, setWaiterCalls] = useState<WaiterCall[]>(INITIAL_DEMO_WAITER_CALLS);
  const [demoCustomers, setDemoCustomers] = useState<LoyaltyCustomer[]>(INITIAL_DEMO_CUSTOMERS);
  const [cartLockedByTable, setCartLockedByTable] = useState<
    Record<string, { locked: boolean; lockedBy: string }>
  >({});
  const [groupCart, setGroupCart] = useState<Record<string, CartItem[]>>({
    tbl_1: [
      {
        id: 'item_paneer_tikka',
        menuItemId: 'item_paneer_tikka',
        name: 'Charcoal Malai Paneer Tikka',
        price: 290,
        isVeg: true,
        imageUrl: DEMO_MENU_ITEMS[0].imageUrl,
        quantity: 1,
        addedBy: 'Aarav',
        notes: 'Extra mint chutney',
      },
      {
        id: 'item_filter_coffee',
        menuItemId: 'item_filter_coffee',
        name: 'Coorg Estate Iced Filter Latte',
        price: 150,
        isVeg: true,
        imageUrl: DEMO_MENU_ITEMS[4].imageUrl,
        quantity: 1,
        addedBy: 'Neha',
        notes: '',
      },
    ],
  });
  const [activeOrderIdByTable, setActiveOrderIdByTable] = useState<Record<string, string>>({
    tbl_2: 'demo_ord_1041',
    tbl_3: 'demo_ord_1042',
  });

  // Sync demo actions across browser tabs in real time via BroadcastChannel
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(CHANNEL_NAME);
    ch.onmessage = (event) => {
      const payload = event.data as {
        type: string;
        orders?: Order[];
        waiterCalls?: WaiterCall[];
        groupCart?: Record<string, CartItem[]>;
        cartLockedByTable?: Record<string, { locked: boolean; lockedBy: string }>;
        activeOrderIdByTable?: Record<string, string>;
        menuItems?: MenuItem[];
      };
      if (payload.type === 'sync') {
        if (payload.orders) setOrders(payload.orders);
        if (payload.waiterCalls) setWaiterCalls(payload.waiterCalls);
        if (payload.groupCart) setGroupCart(payload.groupCart);
        if (payload.cartLockedByTable) setCartLockedByTable(payload.cartLockedByTable);
        if (payload.activeOrderIdByTable) setActiveOrderIdByTable(payload.activeOrderIdByTable);
        if (payload.menuItems) setMenuItems(payload.menuItems);
      }
    };
    return () => ch.close();
  }, []);

  const broadcast = useCallback(
    (patch: {
      orders?: Order[];
      waiterCalls?: WaiterCall[];
      groupCart?: Record<string, CartItem[]>;
      cartLockedByTable?: Record<string, { locked: boolean; lockedBy: string }>;
      activeOrderIdByTable?: Record<string, string>;
      menuItems?: MenuItem[];
    }) => {
      if (typeof BroadcastChannel === 'undefined') return;
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage({ type: 'sync', ...patch });
      ch.close();
    },
    []
  );

  const toggleDemoCartLock = useCallback(
    (tableId: string, locked: boolean, lockedBy: string) => {
      setCartLockedByTable((prev) => {
        const next = { ...prev, [tableId]: { locked, lockedBy: locked ? lockedBy : '' } };
        broadcast({ cartLockedByTable: next });
        return next;
      });
    },
    [broadcast]
  );

  const addToDemoGroupCart = useCallback(
    (tableId: string, item: MenuItem, addedBy: string, notes = '') => {
      if (!item.isAvailable) return;
      if (cartLockedByTable[tableId]?.locked) return;
      setGroupCart((prev) => {
        const list = prev[tableId] ? [...prev[tableId]] : [];
        const idx = list.findIndex((c) => c.menuItemId === item.id);
        if (idx >= 0) {
          list[idx] = {
            ...list[idx],
            quantity: Math.min(50, list[idx].quantity + 1),
            notes: notes || list[idx].notes,
          };
        } else {
          list.push({
            id: item.id,
            menuItemId: item.id,
            name: item.name,
            price: item.price,
            isVeg: item.isVeg,
            imageUrl: item.imageUrl,
            quantity: 1,
            addedBy: addedBy || 'Guest',
            notes,
          });
        }
        const next = { ...prev, [tableId]: list };
        broadcast({ groupCart: next });
        return next;
      });
    },
    [broadcast, cartLockedByTable]
  );

  const updateDemoCartQty = useCallback(
    (tableId: string, menuItemId: string, delta: number) => {
      if (cartLockedByTable[tableId]?.locked) return;
      setGroupCart((prev) => {
        const list = prev[tableId] ? [...prev[tableId]] : [];
        const idx = list.findIndex((c) => c.menuItemId === menuItemId);
        if (idx === -1) return prev;
        const nextQty = list[idx].quantity + delta;
        if (nextQty <= 0) {
          list.splice(idx, 1);
        } else {
          list[idx] = { ...list[idx], quantity: Math.min(50, nextQty) };
        }
        const next = { ...prev, [tableId]: list };
        broadcast({ groupCart: next });
        return next;
      });
    },
    [broadcast, cartLockedByTable]
  );

  const updateDemoCartNotes = useCallback(
    (tableId: string, menuItemId: string, notes: string) => {
      if (cartLockedByTable[tableId]?.locked) return;
      setGroupCart((prev) => {
        const list = prev[tableId] ? [...prev[tableId]] : [];
        const idx = list.findIndex((c) => c.menuItemId === menuItemId);
        if (idx === -1) return prev;
        list[idx] = { ...list[idx], notes: notes.slice(0, 160) };
        const next = { ...prev, [tableId]: list };
        broadcast({ groupCart: next });
        return next;
      });
    },
    [broadcast, cartLockedByTable]
  );

  const placeDemoOrder = useCallback(
    async (input: {
      tableId: string;
      customerName: string;
      specialInstructions: string;
      loyaltyPhone?: string;
      applyRepeatDiscount?: boolean;
    }) => {
      const table = DEMO_TABLES.find((t) => t.id === input.tableId) || DEMO_TABLES[0];
      const cartItems = groupCart[table.id] || [];
      if (cartItems.length === 0) {
        throw new Error('Your table cart is empty.');
      }

      const idempotencyKey = `demo_ord_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const validated = await prepareOrderOnServer({
        restaurantId: DEMO_RESTAURANT.id,
        tableId: table.id,
        tableToken: table.qrToken,
        idempotencyKey,
        customerName: input.customerName || `Table ${table.tableNumber} Guest`,
        specialInstructions: input.specialInstructions,
        applyRepeatDiscount: input.applyRepeatDiscount,
        items: cartItems.map((c) => ({
          menuItemId: c.menuItemId,
          quantity: c.quantity,
          addedBy: c.addedBy,
          notes: c.notes,
        })),
      });

      if (input.loyaltyPhone && input.loyaltyPhone.trim().length >= 7) {
        const cleanPhone = input.loyaltyPhone.trim();
        const earned = Math.floor(validated.total / 100) * 10;
        setDemoCustomers((prev) => {
          const idx = prev.findIndex((c) => c.phone === cleanPhone);
          if (idx >= 0) {
            return prev.map((c, i) =>
              i === idx
                ? {
                    ...c,
                    visitCount: c.visitCount + 1,
                    pointsBalance: c.pointsBalance + earned,
                    totalSpent: c.totalSpent + validated.total,
                    lastOrderNumber: validated.orderNumber,
                  }
                : c
            );
          }
          return [
            {
              id: `demo_cust_${Date.now()}`,
              restaurantId: DEMO_RESTAURANT.id,
              name: input.customerName || 'Guest',
              phone: cleanPhone,
              consentGiven: true,
              visitCount: 1,
              pointsBalance: earned,
              totalSpent: validated.total,
              lastOrderNumber: validated.orderNumber,
            },
            ...prev,
          ];
        });
      }

      const nextOrders = [validated, ...orders];
      const nextCart = { ...groupCart, [table.id]: [] };
      const nextActive = { ...activeOrderIdByTable, [table.id]: validated.id };
      const nextLock = { ...cartLockedByTable, [table.id]: { locked: false, lockedBy: '' } };

      setOrders(nextOrders);
      setGroupCart(nextCart);
      setActiveOrderIdByTable(nextActive);
      setCartLockedByTable(nextLock);
      broadcast({
        orders: nextOrders,
        groupCart: nextCart,
        activeOrderIdByTable: nextActive,
        cartLockedByTable: nextLock,
      });

      return validated;
    },
    [groupCart, orders, activeOrderIdByTable, cartLockedByTable, broadcast]
  );

  const updateDemoOrderStatus = useCallback(
    (orderId: string, status: OrderStatus) => {
      setOrders((prev) => {
        const next = prev.map((o) => (o.id === orderId ? { ...o, status } : o));
        broadcast({ orders: next });
        return next;
      });
    },
    [broadcast]
  );

  const updateDemoOrderPayment = useCallback(
    (
      orderId: string,
      paymentStatus: PaymentVerificationStatus,
      paymentMethod: 'pay_at_counter' | 'upi_counter' = 'pay_at_counter'
    ) => {
      setOrders((prev) => {
        const next = prev.map((o) =>
          o.id === orderId ? { ...o, paymentStatus, paymentMethod } : o
        );
        broadcast({ orders: next });
        return next;
      });
    },
    [broadcast]
  );

  const toggleDemoItemAvailability = useCallback(
    (itemId: string) => {
      setMenuItems((prev) => {
        const next = prev.map((m) =>
          m.id === itemId ? { ...m, isAvailable: !m.isAvailable } : m
        );
        broadcast({ menuItems: next });
        return next;
      });
    },
    [broadcast]
  );

  const triggerDemoWaiterCall = useCallback(
    (tableId: string, reason: string) => {
      const table = DEMO_TABLES.find((t) => t.id === tableId) || DEMO_TABLES[0];
      const newCall: WaiterCall = {
        id: `demo_call_${Date.now()}`,
        restaurantId: DEMO_RESTAURANT.id,
        tableId: table.id,
        tableNumber: table.tableNumber,
        tableToken: table.qrToken,
        reason,
        status: 'pending',
        createdAtMs: Date.now(),
      };
      setWaiterCalls((prev) => {
        const next = [newCall, ...prev];
        broadcast({ waiterCalls: next });
        return next;
      });
      return newCall;
    },
    [broadcast]
  );

  const updateDemoWaiterCallStatus = useCallback(
    (callId: string, status: WaiterCallStatus) => {
      setWaiterCalls((prev) => {
        const next = prev.map((c) => (c.id === callId ? { ...c, status } : c));
        broadcast({ waiterCalls: next });
        return next;
      });
    },
    [broadcast]
  );

  const resetDemoSandbox = useCallback(() => {
    setMenuItems(DEMO_MENU_ITEMS);
    setOrders(INITIAL_DEMO_ORDERS);
    setWaiterCalls(INITIAL_DEMO_WAITER_CALLS);
    setGroupCart({});
    setCartLockedByTable({});
    setDemoCustomers(INITIAL_DEMO_CUSTOMERS);
    setActiveOrderIdByTable({ tbl_2: 'demo_ord_1041', tbl_3: 'demo_ord_1042' });
  }, []);

  return (
    <DemoContext.Provider
      value={{
        restaurant: DEMO_RESTAURANT,
        categories: DEMO_CATEGORIES,
        menuItems,
        tables: DEMO_TABLES,
        orders,
        waiterCalls,
        groupCart,
        cartLockedByTable,
        activeOrderIdByTable,
        demoCustomers,
        addToDemoGroupCart,
        updateDemoCartQty,
        updateDemoCartNotes,
        toggleDemoCartLock,
        placeDemoOrder,
        updateDemoOrderStatus,
        updateDemoOrderPayment,
        toggleDemoItemAvailability,
        triggerDemoWaiterCall,
        updateDemoWaiterCallStatus,
        resetDemoSandbox,
      }}
    >
      {children}
    </DemoContext.Provider>
  );
};

export function useDemo() {
  const ctx = useContext(DemoContext);
  if (!ctx) throw new Error('useDemo must be used within DemoProvider');
  return ctx;
}
