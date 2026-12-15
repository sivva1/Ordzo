import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BellRing,
  CheckCircle2,
  ChefHat,
  Clock,
  Moon,
  Printer,
  Sun,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import {
  DashboardTheme,
  Order,
  OrderStatus,
  WaiterCall,
  WaiterCallStatus,
} from '../types';

interface KitchenDisplayProps {
  restaurantName: string;
  orders: Order[];
  waiterCalls: WaiterCall[];
  onUpdateStatus: (orderId: string, status: OrderStatus) => void;
  onUpdateWaiterCall: (callId: string, status: WaiterCallStatus) => void;
  onPrintBill?: (order: Order) => void;
  onBack: () => void;
  isDemo?: boolean;
  theme?: DashboardTheme;
  onToggleTheme?: () => void;
}

const COLUMNS: Array<{
  status: OrderStatus;
  title: string;
  lightHeader: string;
  darkHeader: string;
  borderTop: string;
  nextStatus?: OrderStatus;
  nextLabel?: string;
}> = [
  {
    status: 'new',
    title: 'New',
    lightHeader: 'bg-amber-50 text-amber-900',
    darkHeader: 'bg-amber-950/60 text-amber-200',
    borderTop: 'border-amber-300',
    nextStatus: 'accepted',
    nextLabel: 'Accept Order',
  },
  {
    status: 'accepted',
    title: 'Accepted',
    lightHeader: 'bg-sky-50 text-sky-900',
    darkHeader: 'bg-sky-950/60 text-sky-200',
    borderTop: 'border-sky-300',
    nextStatus: 'preparing',
    nextLabel: 'Start Preparing',
  },
  {
    status: 'preparing',
    title: 'Preparing',
    lightHeader: 'bg-indigo-50 text-indigo-900',
    darkHeader: 'bg-indigo-950/60 text-indigo-200',
    borderTop: 'border-indigo-300',
    nextStatus: 'ready',
    nextLabel: 'Mark Ready',
  },
  {
    status: 'ready',
    title: 'Ready',
    lightHeader: 'bg-emerald-50 text-emerald-900',
    darkHeader: 'bg-emerald-950/60 text-emerald-200',
    borderTop: 'border-emerald-300',
    nextStatus: 'served',
    nextLabel: 'Mark Served',
  },
  {
    status: 'served',
    title: 'Served',
    lightHeader: 'bg-slate-100 text-slate-800',
    darkHeader: 'bg-slate-800 text-slate-200',
    borderTop: 'border-slate-300',
  },
];

function formatElapsed(createdMs: number | undefined, nowMs: number): { label: string; minutes: number } {
  if (!createdMs) return { label: '0m', minutes: 0 };
  const diffSec = Math.max(0, Math.floor((nowMs - createdMs) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    return { label: `${hrs}h ${mins % 60}m`, minutes: mins };
  }
  return { label: `${mins}:${String(secs).padStart(2, '0')}`, minutes: mins };
}

function playKitchenChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [880, 1174.66].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      gain.gain.setValueAtTime(0.001, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.18, now + i * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.26);
    });
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 700);
  } catch {
    // Ignore autoplay blocks on un-interacted tabs
  }
}

export const KitchenDisplay: React.FC<KitchenDisplayProps> = ({
  restaurantName,
  orders,
  waiterCalls,
  onUpdateStatus,
  onUpdateWaiterCall,
  onPrintBill,
  onBack,
  isDemo = false,
  theme: externalTheme,
  onToggleTheme,
}) => {
  const [internalTheme, setInternalTheme] = useState<DashboardTheme>(() => {
    try {
      return localStorage.getItem('ordzo_dashboard_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const theme = externalTheme ?? internalTheme;
  const dark = theme === 'dark';

  const handleToggleTheme = () => {
    if (onToggleTheme) {
      onToggleTheme();
      return;
    }
    const next: DashboardTheme = dark ? 'light' : 'dark';
    setInternalTheme(next);
    try {
      localStorage.setItem('ordzo_dashboard_theme', next);
    } catch {
      // ignore
    }
  };

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const newOrderCount = orders.filter((o) => o.status === 'new').length;
  const prevNewCountRef = useRef(newOrderCount);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (newOrderCount > prevNewCountRef.current && soundEnabled) {
      playKitchenChime();
    }
    prevNewCountRef.current = newOrderCount;
  }, [newOrderCount, soundEnabled]);

  const activeWaiterCalls = waiterCalls.filter((c) => c.status !== 'resolved');

  return (
    <div
      className={`min-h-screen w-full max-w-full overflow-x-clip flex flex-col transition-colors ${
        dark ? 'bg-[#141416] text-stone-100' : 'bg-[#FAF8F5] text-[#1C1917]'
      }`}
    >
      <header className="bg-[#1C1917] text-white px-3 sm:px-6 h-16 flex items-center justify-between gap-3 shrink-0 border-b border-stone-800">
        <div className="flex items-center gap-2.5 sm:gap-4 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Exit KDS
          </button>
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <ChefHat className="w-5 h-5 text-[#FACC15] shrink-0" />
            <h1 className="font-display text-sm sm:text-lg font-bold truncate">
              {restaurantName} · Smart KDS
            </h1>
            {isDemo && (
              <span className="hidden sm:inline text-xs text-amber-300 font-medium whitespace-nowrap shrink-0">
                · Demo
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              if (next) playKitchenChime();
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              soundEnabled
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'bg-white/10 text-zinc-300'
            }`}
            title={soundEnabled ? 'Mute new-order chimes' : 'Enable new-order chimes'}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{soundEnabled ? 'Sound On' : 'Muted'}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleTheme}
            aria-label="Toggle KDS theme"
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-stone-200 cursor-pointer"
          >
            {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <span className="hidden md:inline text-xs font-mono tabular-nums text-stone-300">
            Active: {orders.filter((o) => !['served', 'rejected'].includes(o.status)).length}
          </span>
        </div>
      </header>

      {/* Active Waiter Calls Strip */}
      {activeWaiterCalls.length > 0 && (
        <div
          className={`px-4 sm:px-6 py-3 border-b ${
            dark ? 'bg-amber-950/35 border-amber-800/50' : 'bg-[#FEF7E0] border-amber-200'
          }`}
        >
          <div className="flex flex-wrap items-center gap-3">
            <div
              className={`flex items-center gap-2 text-xs font-bold ${
                dark ? 'text-amber-300' : 'text-amber-900'
              }`}
            >
              <BellRing className="w-4 h-4 text-amber-500" />
              Waiter Requests:
            </div>
            {activeWaiterCalls.map((call) => (
              <div
                key={call.id}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs border ${
                  dark ? 'bg-[#1D1D20] border-amber-700/50' : 'bg-[#FFFDF9] border-amber-200'
                }`}
              >
                <span className="font-mono font-bold">Table {call.tableNumber}</span>
                <span className={dark ? 'text-stone-300' : 'text-stone-600'}>{call.reason}</span>
                {call.status === 'pending' && (
                  <button
                    type="button"
                    onClick={() => onUpdateWaiterCall(call.id, 'acknowledged')}
                    className="px-2 py-0.5 rounded bg-amber-500 text-white font-medium hover:bg-amber-600 cursor-pointer"
                  >
                    Acknowledge
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onUpdateWaiterCall(call.id, 'resolved')}
                  className="px-2 py-0.5 rounded bg-[#FACC15] text-[#1C1917] font-semibold hover:bg-[#EAB308] cursor-pointer"
                >
                  Resolve
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5-Column Kitchen Kanban */}
      <main className="flex-1 p-3 sm:p-6 overflow-x-clip">
        <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-4 w-full">
          {COLUMNS.map((col) => {
            const colOrders = orders.filter((o) => o.status === col.status);
            return (
              <section
                key={col.status}
                className={`border rounded-xl flex flex-col min-w-0 md:max-h-[calc(100vh-140px)] ${
                  dark ? 'bg-[#1D1D20] border-[#2C2C32]' : 'bg-[#FFFDF9] border-[#E7E2D8]'
                }`}
              >
                <div
                  className={`px-4 py-3 rounded-t-xl border-b flex items-center justify-between ${
                    dark ? `${col.darkHeader} border-[#2C2C32]` : `${col.lightHeader} border-[#E7E2D8]`
                  }`}
                >
                  <h2 className="font-display text-base font-bold">{col.title}</h2>
                  <span className="font-mono text-sm font-bold tabular-nums">
                    {colOrders.length}
                  </span>
                </div>

                <div className="p-3 space-y-3 overflow-y-auto flex-1">
                  {colOrders.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400">
                      No {col.title.toLowerCase()} orders
                    </div>
                  ) : (
                    colOrders.map((order) => {
                      const elapsed = formatElapsed(order.createdAtMs, nowMs);
                      const thresholdMins = order.estimatedPrepMinutes || 15;
                      const isDelayed =
                        order.status !== 'served' &&
                        order.status !== 'rejected' &&
                        elapsed.minutes >= thresholdMins;

                      return (
                        <div
                          key={order.id}
                          className={`border rounded-xl p-4 min-w-0 transition-colors ${
                            isDelayed
                              ? dark
                                ? 'bg-red-950/30 border-red-500/70'
                                : 'bg-red-50/40 border-red-400'
                              : dark
                              ? `bg-slate-950/60 ${col.borderTop}`
                              : `bg-white ${col.borderTop}`
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2 mb-3">
                            <div className="min-w-0">
                              <div className="font-display text-xl font-extrabold leading-none">
                                {order.orderType === 'pickup'
                                  ? 'Pack & Pickup'
                                  : `Table ${order.tableNumber}`}
                              </div>
                              <div
                                className={`font-mono text-xs mt-1 truncate ${
                                  dark ? 'text-stone-400' : 'text-stone-500'
                                }`}
                              >
                                {order.orderNumber} · {order.customerName}
                              </div>
                              {order.orderType === 'pickup' && (
                                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold uppercase tracking-wider">
                                    PREPAID ONLINE
                                  </span>
                                  {order.pickupSlotLabel && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-semibold">
                                      {order.pickupSlotLabel}
                                    </span>
                                  )}
                                  {order.customerPhone && (
                                    <span className="font-mono text-[10px] text-stone-400">
                                      {order.customerPhone}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                            <div className="flex flex-col items-end gap-1 shrink-0">
                                <div
                                className={`inline-flex items-center gap-1 font-mono text-xs tabular-nums font-bold px-2 py-0.5 rounded ${
                                  isDelayed
                                    ? 'bg-red-600 text-white'
                                    : dark
                                    ? 'bg-zinc-800 text-amber-300'
                                    : 'bg-zinc-100 text-zinc-700'
                                }`}
                              >
                                {isDelayed ? (
                                  <AlertTriangle className="w-3 h-3" />
                                ) : (
                                  <Clock className="w-3 h-3" />
                                )}
                                {elapsed.label}
                              </div>
                              {isDelayed && (
                                <span className="text-[10px] font-bold uppercase tracking-wider text-red-500">
                                  Delayed (&gt;{thresholdMins}m)
                                </span>
                              )}
                            </div>
                          </div>

                          <ul
                            className={`space-y-2 border-y py-3 my-2 ${
                              dark ? 'border-slate-800' : 'border-slate-100'
                            }`}
                          >
                            {order.items.map((item, idx) => (
                              <li key={`${item.menuItemId}-${idx}`} className="text-base leading-snug">
                                <div className="flex items-start gap-2">
                                  <span className={`font-mono font-bold shrink-0 ${dark ? 'text-amber-400' : 'text-[#B45309]'}`}>
                                    {item.quantity}×
                                  </span>
                                  <span className="font-semibold break-words">{item.name}</span>
                                </div>
                                {item.notes && (
                                  <div
                                    className={`text-xs pl-6 mt-0.5 break-words ${
                                      dark ? 'text-amber-300' : 'text-slate-500'
                                    }`}
                                  >
                                    {item.notes}
                                  </div>
                                )}
                              </li>
                            ))}
                          </ul>

                          {order.specialInstructions && (
                            <div
                              className={`mt-2 mb-3 p-2.5 rounded-lg border text-xs font-medium break-words ${
                                dark
                                  ? 'bg-amber-950/50 border-amber-700/60 text-amber-200'
                                  : 'bg-amber-50 border-amber-200 text-amber-900'
                              }`}
                            >
                              Instructions: {order.specialInstructions}
                            </div>
                          )}

                          <div className="mt-3 flex flex-col gap-2">
                            {col.nextStatus && col.nextLabel && (
                              <button
                                type="button"
                                onClick={() => onUpdateStatus(order.id, col.nextStatus!)}
                                className="w-full py-2.5 px-3 rounded-lg bg-[#FACC15] text-[#18181B] text-sm font-semibold hover:bg-[#EAB308] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                {col.status === 'ready' ? (
                                  <UtensilsCrossed className="w-4 h-4" />
                                ) : (
                                  <CheckCircle2 className="w-4 h-4" />
                                )}
                                {col.nextLabel}
                              </button>
                            )}
                            {order.status === 'new' && (
                              <button
                                type="button"
                                onClick={() => onUpdateStatus(order.id, 'rejected')}
                                className={`w-full py-2 px-3 rounded-lg border text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                                  dark
                                    ? 'border-red-800 text-red-400 hover:bg-red-950/40'
                                    : 'border-red-200 text-red-700 hover:bg-red-50'
                                }`}
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Reject Order
                              </button>
                            )}
                            {onPrintBill && order.status !== 'rejected' && (
                              <button
                                type="button"
                                onClick={() => onPrintBill(order)}
                                className={`w-full py-2 px-3 rounded-lg border text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                                  dark
                                    ? 'border-slate-700 text-slate-200 hover:bg-slate-800'
                                    : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <Printer className="w-3.5 h-3.5" />
                                Print GST Bill · ₹{order.total}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </main>
    </div>
  );
};
