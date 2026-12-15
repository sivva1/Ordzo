import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BellRing,
  Check,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  Clock,
  EyeOff,
  Flame,
  LayoutGrid,
  Menu,
  Minus,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Send,
  ShieldCheck,
  Smartphone,
  Split,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { COOKING_PREFERENCE_CHIPS, DEMO_RESTAURANT, FAQ_ITEMS, HERO_IMAGE_URL } from '../data/demoData';
import { Order, OrderStatus, PlatformPlanConfig, RestaurantSettings } from '../types';
import { BillPrintModal } from './BillPrintModal';
import { useDemo } from './DemoContext';
import { DishImage } from './DishImage';
import { SplitBillModal } from './SplitBillModal';
import { StatusBadge } from './StatusBadge';

interface LandingPageProps {
  onGetStarted: () => void;
  onOpenOwnerPortal: () => void;
  onOpenExplore: () => void;
  onOpenCustomerDemo: (tableId?: string) => void;
  onOpenKdsDemo: () => void;
  userEmail?: string | null;
  isSuperAdmin?: boolean;
  onOpenSuperAdmin?: () => void;
  platformConfig?: PlatformPlanConfig;
}

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Scan Table Standee',
    desc: 'Diners point any phone camera at the table QR. Your menu loads in Chrome or Safari in under a second.',
    Icon: QrCode,
  },
  {
    step: '02',
    title: 'Pick & Customize Dishes',
    desc: 'Guests browse photos, check veg/non-veg marks, choose spice levels or Jain prep, and add dish notes.',
    Icon: Flame,
  },
  {
    step: '03',
    title: 'Confirm Table Basket',
    desc: 'Friends and family at the same table add dishes into one shared order before sending it to the kitchen.',
    Icon: Users,
  },
  {
    step: '04',
    title: 'Cook & Print GST Bill',
    desc: 'Kitchen staff move tickets from Accepted to Served while your counter prints 80mm CGST/SGST tax bills.',
    Icon: Receipt,
  },
];

const BENTO_CAPABILITIES = [
  {
    title: 'Shared Table Basket & Dish Prep Preferences',
    desc: 'Multiple guests at one table add items from their own phones into one live cart, picking Less Spicy, Extra Spicy, Jain (No Onion/Garlic), Less Oil, or individual chef notes per dish.',
    Icon: Users,
    spanClass: 'sm:col-span-2 bg-amber-50/70 border-amber-200',
  },
  {
    title: 'Instant Browser Menu',
    desc: 'Zero app downloads or logins. Showcase dish photography, prep times, and veg markers clearly.',
    Icon: Smartphone,
    spanClass: 'bg-white border-zinc-200',
  },
  {
    title: 'Live Kitchen Display',
    desc: 'Large-type kitchen columns track New, Accepted, Preparing, Ready, and Served tickets.',
    Icon: ChefHat,
    spanClass: 'bg-white border-zinc-200',
  },
  {
    title: 'One-Tap Waiter Call',
    desc: 'Guests request water, cutlery, or the bill in one tap, alerting staff with the exact table number.',
    Icon: BellRing,
    spanClass: 'bg-white border-zinc-200',
  },
  {
    title: 'Sold-Out Item Control',
    desc: 'Pause finished dishes instantly from your phone so guests never order unavailable plates.',
    Icon: EyeOff,
    spanClass: 'bg-white border-zinc-200',
  },
  {
    title: '80mm GST Billing, Analytics & Discovery Profile',
    desc: 'Print thermal or A4 GST tax invoices (CGST + SGST + GSTIN), track daily revenue and best-sellers, and attract local diners through your SEO public listing.',
    Icon: BarChart3,
    spanClass: 'sm:col-span-2 bg-[#18181B] text-white border-zinc-800',
    darkCard: true,
  },
  {
    title: 'Table QR Standees',
    desc: 'Create dining zones and download print-ready PNG table standees anytime.',
    Icon: LayoutGrid,
    spanClass: 'bg-white border-slate-200',
  },
  {
    title: 'Live Order Tracking',
    desc: 'Diners watch real-time kitchen status right on their phone without flagging waiters.',
    Icon: Clock,
    spanClass: 'bg-white border-slate-200',
  },
  {
    title: 'Custom Prep Instructions',
    desc: 'Every kitchen ticket highlights allergy alerts, Jain preferences, and serving sequence.',
    Icon: UtensilsCrossed,
    spanClass: 'bg-white border-slate-200',
  },
  {
    title: 'Owner-Only Security',
    desc: 'Verified Google login, token-checked QR tables, and server-verified pricing protect your outlet.',
    Icon: ShieldCheck,
    spanClass: 'bg-white border-slate-200',
  },
];

const PLAN_INCLUDED = [
  'Digital menu with dish photos & categories',
  'Diner spice, Jain & per-dish cooking notes',
  'Unique verifiable QR code for every table',
  '80mm & A4 GST tax invoice printing (CGST/SGST)',
  'Unlimited table QR scans every month',
  'Live shared group cart per dining table',
  'Dedicated 5-column Kitchen Display Board',
  'One-tap Call Waiter table alerts',
  'Zero commission on any dine-in order',
  'Strict per-restaurant data isolation',
];

const DEMO_BILL_SETTINGS: RestaurantSettings = {
  ownerId: 'demo_owner',
  ownerEmail: 'vrindart7@gmail.com',
  phone: '+91 92587 46396',
  address: '14th Main Road, Jayanagar, Bengaluru 560011',
  upiId: 'kaverikitchen@okicici',
  gstRate: 5,
  gstin: '29AABCO4182L1Z7',
  planStatus: 'active',
};

export const LandingPage: React.FC<LandingPageProps> = ({
  onGetStarted,
  onOpenOwnerPortal,
  onOpenExplore,
  onOpenCustomerDemo,
  onOpenKdsDemo,
  userEmail,
  isSuperAdmin = false,
  onOpenSuperAdmin,
  platformConfig,
}) => {
  const {
    restaurant,
    categories,
    menuItems,
    orders,
    groupCart,
    activeOrderIdByTable,
    addToDemoGroupCart,
    updateDemoCartQty,
    placeDemoOrder,
    updateDemoOrderStatus,
    updateDemoOrderPayment,
  } = useDemo();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState<'customer' | 'restaurant'>('customer');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [selectedPrefs, setSelectedPrefs] = useState<string[]>([]);
  const [guestName, setGuestName] = useState('Table 1 Group');
  const [placingOrder, setPlacingOrder] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewBillOrder, setPreviewBillOrder] = useState<Order | null>(null);
  const [previewSplitOrder, setPreviewSplitOrder] = useState<Order | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [infoModal, setInfoModal] = useState<'about' | 'privacy' | 'terms' | null>(null);

  const [contactForm, setContactForm] = useState({
    name: '',
    restaurantName: '',
    phone: '',
    city: '',
    message: '',
  });
  const [contactState, setContactState] = useState<{
    submitting: boolean;
    error: string | null;
    success: string | null;
  }>({ submitting: false, error: null, success: null });

  const previewTableId = 'tbl_1';
  const previewCart = groupCart[previewTableId] || [];
  const previewSubtotal = previewCart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const previewActiveOrderId = activeOrderIdByTable[previewTableId];
  const previewActiveOrder = orders.find((o) => o.id === previewActiveOrderId) || null;

  const filteredMenu = menuItems.filter(
    (item) => selectedCategory === 'all' || item.categoryId === selectedCategory
  );

  const SPICE_OPTIONS = ['Less Spicy', 'Medium Spice', 'Extra Spicy'];

  const togglePreviewPref = (pref: string) => {
    setSelectedPrefs((prev) => {
      if (prev.includes(pref)) return prev.filter((p) => p !== pref);
      const next = SPICE_OPTIONS.includes(pref)
        ? prev.filter((p) => !SPICE_OPTIONS.includes(p))
        : prev;
      return [...next, pref];
    });
  };

  const handlePlacePreviewOrder = async () => {
    setPreviewError(null);
    setPlacingOrder(true);
    const combinedInstructions = [...selectedPrefs, specialInstructions.trim()]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 300);
    try {
      await placeDemoOrder({
        tableId: previewTableId,
        customerName: guestName.trim() || 'Table 1 Guest',
        specialInstructions: combinedInstructions,
      });
      setSpecialInstructions('');
      setSelectedPrefs([]);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Unable to place demo order.');
    } finally {
      setPlacingOrder(false);
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactState({ submitting: true, error: null, success: null });
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(contactForm),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setContactState({
          submitting: false,
          error: data.error || 'Please verify all fields.',
          success: null,
        });
        return;
      }
      setContactState({
        submitting: false,
        error: null,
        success: data.message || 'Thank you! We will reach out shortly.',
      });
      setContactForm({ name: '', restaurantName: '', phone: '', city: '', message: '' });
    } catch {
      setContactState({
        submitting: false,
        error: 'Network error. Please try again.',
        success: null,
      });
    }
  };

  const nextStatusFor = (status: OrderStatus): OrderStatus | null => {
    if (status === 'new') return 'accepted';
    if (status === 'accepted') return 'preparing';
    if (status === 'preparing') return 'ready';
    if (status === 'ready') return 'served';
    return null;
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#FAFAFA] text-[#18181B]">
      {/* Top Bar Contract: [Brand title] — [4–5 nav links] — [1 primary action] */}
      <header className="sticky top-0 z-40 w-full bg-white/95 backdrop-blur-md border-b border-zinc-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="font-display text-xl font-extrabold tracking-tight text-[#18181B] whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <span className="w-2.5 h-2.5 rounded-sm bg-[#FACC15] border border-[#18181B]/20 shrink-0" />
            Ordzo
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-600">
            <button
              type="button"
              onClick={onOpenExplore}
              className="text-[#B45309] font-semibold hover:text-[#18181B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Explore Restaurants
            </button>
            <a href="#workflow" className="hover:text-[#18181B] transition-colors whitespace-nowrap shrink-0">
              Workflow
            </a>
            <a href="#sandbox" className="hover:text-[#18181B] transition-colors whitespace-nowrap shrink-0">
              Live Sandbox
            </a>
            <a href="#pricing" className="hover:text-[#18181B] transition-colors whitespace-nowrap shrink-0">
              Pricing
            </a>
            <button
              type="button"
              onClick={onOpenOwnerPortal}
              className="hover:text-[#18181B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {userEmail ? 'Dashboard' : 'Owner Portal'}
            </button>
            {isSuperAdmin && onOpenSuperAdmin && (
              <button
                type="button"
                onClick={onOpenSuperAdmin}
                className="text-[#B45309] font-semibold hover:text-[#18181B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Admin
              </button>
            )}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onGetStarted}
              className="px-4 py-2 rounded-lg bg-[#FACC15] text-[#18181B] text-sm font-semibold hover:bg-[#EAB308] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {userEmail ? 'Open Dashboard' : 'Start at ₹1/Day'}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Toggle navigation menu"
              className="md:hidden min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-zinc-200 text-zinc-700 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer Nav */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-zinc-200 bg-white px-4 py-3 space-y-1">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenExplore();
              }}
              className="block w-full text-left py-2.5 text-sm font-semibold text-[#B45309]"
            >
              Explore Restaurants
            </button>
            <a
              href="#workflow"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2.5 text-sm font-medium text-zinc-700"
            >
              Workflow
            </a>
            <a
              href="#capabilities"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2.5 text-sm font-medium text-zinc-700"
            >
              Capabilities
            </a>
            <a
              href="#sandbox"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2.5 text-sm font-medium text-zinc-700"
            >
              Live Sandbox
            </a>
            <a
              href="#pricing"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2.5 text-sm font-medium text-zinc-700"
            >
              Pricing (₹1/day)
            </a>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenOwnerPortal();
              }}
              className="block w-full text-left py-2.5 text-sm font-semibold text-[#18181B]"
            >
              {userEmail ? 'Open Owner Dashboard' : 'Owner Portal Sign In'}
            </button>
          </div>
        )}
      </header>

      {/* Hero Section */}
      <section className="pt-12 pb-16 lg:pt-20 lg:pb-24 bg-white border-b border-zinc-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 min-w-0 flex flex-col justify-center">
              <p className="text-sm font-semibold text-[#B45309] mb-4">
                Built for Indian Restaurants, Cafes &amp; Local Dining Discovery
              </p>
              <h1
                className="font-display font-bold tracking-tight text-[#18181B] leading-[1.08] mb-5"
                style={{ fontSize: 'clamp(2.1rem, 4vw, 3.6rem)', textWrap: 'balance' }}
              >
                Turn every dining table into your fastest order counter.
              </h1>
              <p className="text-base sm:text-lg text-zinc-600 leading-relaxed max-w-xl mb-7">
                Guests scan a table QR in their browser, explore your public directory listing,
                pick spice or Jain preferences, order together in one group basket, and your counter
                prints crisp GST bills—for just ₹1/day.
              </p>

              <div className="flex flex-wrap items-center gap-3 mb-8">
                <button
                  type="button"
                  onClick={onGetStarted}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-[#FACC15] text-[#18181B] text-sm font-semibold hover:bg-[#EAB308] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Launch Your Menu
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onOpenExplore}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#18181B] text-white text-sm font-semibold hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Explore Restaurants
                </button>
                <a
                  href="#sandbox"
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg border border-zinc-200 bg-white text-[#18181B] text-sm font-semibold hover:bg-zinc-50 transition-colors whitespace-nowrap shrink-0"
                >
                  Try Live Sandbox
                </a>
              </div>

              <div className="grid grid-cols-3 gap-4 sm:gap-6 pt-6 border-t border-zinc-200 max-w-lg">
                <div className="min-w-0">
                  <div className="font-mono text-lg sm:text-xl font-semibold text-[#18181B] tabular-nums">
                    ₹1/day
                  </div>
                  <div className="text-xs text-zinc-500 mt-0.5">₹30/month flat</div>
                </div>
                <div className="min-w-0">
                  <div className="font-mono text-lg sm:text-xl font-semibold text-[#18181B] tabular-nums">
                    0%
                  </div>
                  <div className="text-xs text-zinc-500 mt-0.5">Order commission</div>
                </div>
                <div className="min-w-0">
                  <div className="font-mono text-lg sm:text-xl font-semibold text-[#18181B] tabular-nums">
                    GST
                  </div>
                  <div className="text-xs text-zinc-500 mt-0.5">80mm bill print</div>
                </div>
              </div>

              <div className="mt-4 inline-flex items-center gap-2 text-xs text-zinc-500">
                <ShieldCheck className="w-4 h-4 text-[#B45309] shrink-0" />
                <span>Private owner sales, phone, UPI &amp; GSTIN stay strictly isolated per outlet</span>
              </div>
            </div>

            {/* Product Composition */}
            <div className="lg:col-span-6 min-w-0 flex flex-col justify-between">
              <div className="rounded-2xl border border-zinc-200 bg-[#FAFAFA] p-3 sm:p-4 h-full flex flex-col justify-between">
                <div className="overflow-hidden rounded-xl aspect-video bg-zinc-200">
                  <DishImage
                    src={HERO_IMAGE_URL}
                    alt="Dining table with Ordzo QR standee and mobile ordering view"
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-white border border-zinc-200 rounded-xl p-3.5 min-w-0">
                    <div className="text-xs font-medium text-zinc-500 mb-1">Table QR Basket</div>
                    <div className="text-sm font-semibold text-[#18181B] truncate">
                      {restaurant.name}
                    </div>
                    <div className="text-xs text-[#B45309] mt-1 font-semibold">
                      Shared live on Table 3
                    </div>
                  </div>
                  <div className="bg-white border border-zinc-200 rounded-xl p-3.5 min-w-0">
                    <div className="text-xs font-medium text-zinc-500 mb-1">Kitchen Prep Note</div>
                    <div className="text-sm font-semibold text-[#18181B] truncate">
                      Medium Spice · Jain
                    </div>
                    <div className="text-xs text-zinc-600 mt-1">
                      Server-verified totals
                    </div>
                  </div>
                  <div className="bg-white border border-zinc-200 rounded-xl p-3.5 min-w-0">
                    <div className="text-xs font-medium text-zinc-500 mb-1">Kitchen Queue</div>
                    <div className="font-mono text-sm font-semibold text-[#18181B] tabular-nums">
                      {orders.filter((o) => o.status !== 'served' && o.status !== 'rejected').length} Active Tickets
                    </div>
                    <div className="text-xs text-zinc-600 mt-1">One-click GST bill</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4-Step Workflow */}
      <section id="workflow" className="py-16 lg:py-20 border-b border-zinc-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl mb-10 sm:mb-12">
            <p className="text-sm font-semibold text-[#B45309] mb-2">How Ordzo Works</p>
            <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#18181B]">
              Four steps from table QR scan to printed GST invoice.
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {WORKFLOW_STEPS.map((item) => {
              const Icon = item.Icon;
              return (
                <div
                  key={item.step}
                  className="bg-white border border-zinc-200 rounded-xl p-6 min-w-0 transition-transform duration-150 hover:-translate-y-0.5"
                >
                  <div className="flex items-center justify-between mb-5">
                    <span className="font-mono text-sm font-semibold text-[#B45309]">
                      {item.step}
                    </span>
                    <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 text-[#B45309] flex items-center justify-center">
                      <Icon className="w-4 h-4" />
                    </div>
                  </div>
                  <h3 className="font-display text-lg font-semibold text-[#18181B] mb-2">
                    {item.title}
                  </h3>
                  <p className="text-sm text-zinc-600 leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Capabilities Asymmetric Bento Grid */}
      <section id="capabilities" className="py-16 lg:py-20 bg-white border-b border-zinc-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10 sm:mb-12">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-[#B45309] mb-2">Built for Guests &amp; Owners</p>
              <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#18181B]">
                Smooth for diners on mobile. Fast for your billing &amp; kitchen team.
              </h2>
            </div>
            <p className="text-sm text-zinc-600 max-w-sm">
              Engineered to load smoothly over 4G on everyday Android devices and counter tablets.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {BENTO_CAPABILITIES.map((feat) => {
              const Icon = feat.Icon;
              const isDark = Boolean(feat.darkCard);
              return (
                <div
                  key={feat.title}
                  className={`rounded-xl border p-5 sm:p-6 min-w-0 transition-transform duration-150 hover:-translate-y-0.5 ${feat.spanClass}`}
                >
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center mb-4 ${
                      isDark
                        ? 'bg-white/10 text-[#FACC15]'
                        : 'bg-amber-50 border border-amber-200 text-[#B45309]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <h3
                    className={`font-display text-base font-semibold mb-1.5 ${
                      isDark ? 'text-white' : 'text-[#18181B]'
                    }`}
                  >
                    {feat.title}
                  </h3>
                  <p
                    className={`text-xs sm:text-sm leading-relaxed ${
                      isDark ? 'text-zinc-300' : 'text-zinc-600'
                    }`}
                  >
                    {feat.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Interactive Live Sandbox */}
      <section id="sandbox" className="py-16 lg:py-20 border-b border-zinc-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8 sm:mb-10">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-[#B45309] mb-2">Interactive Ordzo Sandbox</p>
              <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#18181B]">
                Experience diner ordering, kitchen prep, and GST billing live.
              </h2>
              <p className="text-sm text-zinc-600 mt-2">
                Customize spice level and send a demo order in Customer View, then switch to
                Restaurant View to print its GST bill or move kitchen status.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
              <div className="inline-flex p-1 bg-slate-200/80 rounded-lg">
                <button
                  type="button"
                  onClick={() => setPreviewMode('customer')}
                  className={`px-3.5 sm:px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    previewMode === 'customer'
                      ? 'bg-white text-[#0F172A] shadow-sm'
                      : 'text-slate-600 hover:text-[#0F172A]'
                  }`}
                >
                  Customer View
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('restaurant')}
                  className={`px-3.5 sm:px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    previewMode === 'restaurant'
                      ? 'bg-white text-[#0F172A] shadow-sm'
                      : 'text-slate-600 hover:text-[#0F172A]'
                  }`}
                >
                  Restaurant View ({orders.filter((o) => o.status === 'new').length} New)
                </button>
              </div>

              <button
                type="button"
                onClick={() => onOpenCustomerDemo('tbl_1')}
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0F172A] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Mobile Menu
              </button>
              <button
                type="button"
                onClick={onOpenKdsDemo}
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0F172A] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Kitchen Screen
              </button>
            </div>
          </div>

          {previewMode === 'customer' ? (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-4 sm:px-6 py-4 sm:py-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span>{restaurant.city}</span>
                    <span aria-hidden="true">·</span>
                    <span>Table 1 · Courtyard</span>
                  </div>
                  <h3 className="font-display text-lg sm:text-xl font-bold text-[#0F172A] mt-0.5 truncate">
                    {restaurant.name}
                  </h3>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-1 scrollbar-none">
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      selectedCategory === 'all'
                        ? 'bg-[#0F172A] text-white'
                        : 'bg-slate-100 text-slate-600 hover:text-[#0F172A]'
                    }`}
                  >
                    All Dishes
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(cat.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        selectedCategory === cat.id
                          ? 'bg-[#0F172A] text-white'
                          : 'bg-slate-100 text-slate-600 hover:text-[#0F172A]'
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12">
                {/* Menu Items */}
                <div className="lg:col-span-8 min-w-0 p-4 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 border-b lg:border-b-0 lg:border-r border-slate-200">
                  {filteredMenu.map((item) => {
                    const inCart = previewCart.find((c) => c.menuItemId === item.id);
                    return (
                      <div
                        key={item.id}
                        className="border border-slate-200 rounded-xl overflow-hidden flex flex-col bg-white min-w-0"
                      >
                        <div className="aspect-[4/3] bg-slate-100 relative overflow-hidden">
                          <DishImage
                            src={item.imageUrl}
                            alt={item.name}
                            className="w-full h-full object-cover"
                          />
                          {!item.isAvailable && (
                            <div className="absolute inset-0 bg-slate-900/60 flex items-center justify-center">
                              <span className="px-3 py-1 rounded-md bg-white text-[#0F172A] text-xs font-semibold">
                                Sold Out
                              </span>
                            </div>
                          )}
                        </div>
                        <div className="p-4 flex-1 flex flex-col justify-between min-w-0">
                          <div className="min-w-0">
                            <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-1">
                              <span className="flex items-center gap-1.5">
                                <span
                                  className={`inline-block w-2.5 h-2.5 ${
                                    item.isVeg ? 'bg-emerald-600' : 'bg-red-600'
                                  } rounded-xs`}
                                />
                                {item.isVeg ? 'Veg' : 'Non-Veg'}
                              </span>
                              <span>{item.prepTimeMinutes} min</span>
                            </div>
                            <h4 className="font-display text-sm font-semibold text-[#0F172A] break-words">
                              {item.name}
                            </h4>
                            <p className="text-xs text-slate-600 mt-1 line-clamp-2 break-words">
                              {item.description}
                            </p>
                          </div>

                          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                            <span className="font-mono text-sm font-semibold text-[#0F172A] tabular-nums">
                              ₹{item.price}
                            </span>

                            {!item.isAvailable ? (
                              <span className="text-xs font-medium text-slate-400">Unavailable</span>
                            ) : inCart ? (
                              <div className="inline-flex items-center gap-2 border border-slate-200 rounded-lg px-2 py-1">
                                <button
                                  type="button"
                                  aria-label={`Decrease ${item.name}`}
                                  onClick={() => updateDemoCartQty(previewTableId, item.id, -1)}
                                  className="w-6 h-6 flex items-center justify-center text-slate-600 hover:text-[#0F172A] cursor-pointer"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span className="font-mono text-xs font-semibold w-4 text-center tabular-nums">
                                  {inCart.quantity}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Increase ${item.name}`}
                                  onClick={() => updateDemoCartQty(previewTableId, item.id, 1)}
                                  className="w-6 h-6 flex items-center justify-center text-slate-600 hover:text-[#0F172A] cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  addToDemoGroupCart(previewTableId, item, guestName || 'Guest')
                                }
                                className="px-3.5 py-1.5 rounded-lg bg-[#FACC15] text-[#18181B] text-xs font-semibold hover:bg-[#EAB308] transition-colors cursor-pointer"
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

                {/* Shared Table Cart & Live Tracker */}
                <div className="lg:col-span-4 min-w-0 p-4 sm:p-6 flex flex-col justify-between bg-zinc-50/70">
                  <div className="min-w-0">
                    <div className="flex items-center justify-between mb-4 gap-2">
                      <h4 className="font-display text-base font-semibold text-[#18181B] truncate">
                        Table 1 Shared Cart
                      </h4>
                      <span className="font-mono text-xs text-zinc-500 tabular-nums shrink-0">
                        {previewCart.reduce((s, c) => s + c.quantity, 0)} items
                      </span>
                    </div>

                    <div className="mb-4">
                      <label className="block text-xs font-medium text-zinc-600 mb-1">
                        Your Name (for group cart)
                      </label>
                      <input
                        type="text"
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                        maxLength={40}
                        className="w-full px-3 py-2 rounded-lg border border-zinc-200 bg-white text-sm text-[#18181B] focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    {previewCart.length === 0 ? (
                      <div className="py-8 text-center border border-dashed border-zinc-200 rounded-xl bg-white">
                        <p className="text-sm text-zinc-500">Add dishes from the menu to test ordering.</p>
                      </div>
                    ) : (
                      <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                        {previewCart.map((c) => (
                          <div
                            key={c.menuItemId}
                            className="p-3 rounded-lg border border-zinc-200 bg-white flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-[#18181B] truncate">{c.name}</div>
                              <div className="text-xs text-zinc-500 mt-0.5">
                                Added by {c.addedBy} · ₹{c.price}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => updateDemoCartQty(previewTableId, c.menuItemId, -1)}
                                className="w-6 h-6 rounded border border-zinc-200 flex items-center justify-center text-zinc-600 hover:bg-zinc-50 cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="font-mono text-xs font-semibold w-5 text-center tabular-nums">
                                {c.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateDemoCartQty(previewTableId, c.menuItemId, 1)}
                                className="w-6 h-6 rounded border border-zinc-200 flex items-center justify-center text-zinc-600 hover:bg-zinc-50 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="mt-4">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-[#18181B] mb-2">
                        <Flame className="w-3.5 h-3.5 text-[#B45309]" />
                        How should we prepare your food?
                      </div>
                      <div className="flex flex-wrap gap-1.5 mb-2.5">
                        {COOKING_PREFERENCE_CHIPS.slice(0, 6).map((pref) => {
                          const active = selectedPrefs.includes(pref);
                          return (
                            <button
                              key={pref}
                              type="button"
                              onClick={() => togglePreviewPref(pref)}
                              className={`px-2 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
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
                        Special Kitchen Instructions
                      </label>
                      <textarea
                        rows={2}
                        value={specialInstructions}
                        onChange={(e) => setSpecialInstructions(e.target.value)}
                        placeholder="Less spicy, serve starters first..."
                        className="w-full px-3 py-2 rounded-lg border border-zinc-200 bg-white text-sm text-[#18181B] focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>

                  <div className="mt-5 pt-4 border-t border-zinc-200">
                    <div className="flex justify-between text-xs text-zinc-600 mb-1">
                      <span>Subtotal</span>
                      <span className="font-mono tabular-nums">₹{previewSubtotal}</span>
                    </div>
                    <div className="flex justify-between text-xs text-zinc-600 mb-2">
                      <span>GST (5%)</span>
                      <span className="font-mono tabular-nums">₹{Math.round(previewSubtotal * 0.05)}</span>
                    </div>
                    <div className="flex justify-between text-base font-bold text-[#18181B] mb-4">
                      <span>Total</span>
                      <span className="font-mono tabular-nums">
                        ₹{previewSubtotal + Math.round(previewSubtotal * 0.05)}
                      </span>
                    </div>

                    {previewError && (
                      <p className="text-xs text-red-600 mb-2">{previewError}</p>
                    )}

                    <button
                      type="button"
                      disabled={previewCart.length === 0 || placingOrder}
                      onClick={handlePlacePreviewOrder}
                      className="w-full py-2.5 rounded-lg bg-[#FACC15] text-[#18181B] text-sm font-semibold hover:bg-[#EAB308] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      {placingOrder ? 'Verifying & Placing...' : 'Place Table Order'}
                    </button>

                    {previewActiveOrder && (
                      <div className="mt-4 p-3.5 rounded-xl bg-white border border-zinc-200">
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="font-mono text-xs font-semibold text-[#18181B]">
                            {previewActiveOrder.orderNumber}
                          </span>
                          <StatusBadge status={previewActiveOrder.status} />
                        </div>
                        <p className="text-xs text-zinc-600">
                          Switch to Restaurant View above to update status or print its GST bill.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden">
              <div className="px-4 sm:px-6 py-4 sm:py-5 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-zinc-500">Live Incoming Kitchen Queue</div>
                  <h3 className="font-display text-lg sm:text-xl font-bold text-[#18181B] mt-0.5">
                    {restaurant.name} · Order Console
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={onOpenKdsDemo}
                  className="px-4 py-2 rounded-lg bg-[#18181B] text-white text-xs font-medium hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  Launch Full Kitchen Display
                </button>
              </div>

              <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {orders.map((order) => {
                  const next = nextStatusFor(order.status);
                  return (
                    <div
                      key={order.id}
                      className="border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col justify-between bg-white min-w-0"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-3">
                          <div className="min-w-0">
                            <div className="font-mono text-sm font-bold text-[#0F172A] truncate">
                              Table {order.tableNumber} · {order.orderNumber}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5 truncate">
                              {order.customerName}
                            </div>
                          </div>
                          <StatusBadge status={order.status} />
                        </div>

                        <ul className="space-y-1.5 border-y border-slate-100 py-3 my-3">
                          {order.items.map((it, idx) => (
                            <li key={`${it.menuItemId}-${idx}`} className="flex justify-between gap-2 text-sm">
                              <span className="text-[#0F172A] min-w-0">
                                <span className="font-mono font-semibold">{it.quantity}×</span> {it.name}
                              </span>
                              <span className="font-mono text-slate-600 tabular-nums shrink-0">
                                ₹{it.lineTotal}
                              </span>
                            </li>
                          ))}
                        </ul>

                        {order.specialInstructions && (
                          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2 mb-3 break-words">
                            Prep: {order.specialInstructions}
                          </p>
                        )}
                      </div>

                      <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-sm font-bold text-[#0F172A] tabular-nums">
                          Total ₹{order.total}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewSplitOrder(order)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors cursor-pointer"
                          >
                            <Split className="w-3.5 h-3.5 text-[#B45309]" />
                            Split
                          </button>
                          <button
                            type="button"
                            onClick={() => setPreviewBillOrder(order)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 text-zinc-700 text-xs font-medium hover:bg-zinc-50 transition-colors cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            GST Bill
                          </button>
                          {order.status === 'new' && (
                            <button
                              type="button"
                              onClick={() => updateDemoOrderStatus(order.id, 'rejected')}
                              className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-medium hover:bg-red-50 transition-colors cursor-pointer"
                            >
                              Reject
                            </button>
                          )}
                          {next && (
                            <button
                              type="button"
                              onClick={() => updateDemoOrderStatus(order.id, next)}
                              className="px-3.5 py-1.5 rounded-lg bg-[#FACC15] text-[#18181B] text-xs font-semibold hover:bg-[#EAB308] transition-colors capitalize cursor-pointer"
                            >
                              Mark {next}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Pricing Section */}
      <section id="pricing" className="py-16 lg:py-20 bg-white border-b border-zinc-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl mx-auto text-center mb-10 sm:mb-12">
            <p className="text-sm font-semibold text-[#B45309] mb-2">Honest Pricing</p>
            <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#18181B]">
              One flat plan at ₹1 a day. Keep 100% of your table sales.
            </h2>
            <p className="text-sm text-zinc-600 mt-3">
              Guests scan and order straight in their phone browser—zero downloads, zero commission.
            </p>
          </div>

          <div className="max-w-xl mx-auto bg-[#FAFAFA] border border-zinc-200 rounded-2xl p-6 sm:p-10">
            <div className="flex flex-wrap items-baseline justify-between gap-4 pb-6 border-b border-zinc-200">
              <div>
                <h3 className="font-display text-xl font-bold text-[#18181B]">
                  Ordzo Complete Outlet Plan
                </h3>
                <p className="text-xs text-zinc-500 mt-1">
                  For restaurants, cafes, dhabas, cloud dine-ins &amp; food courts
                </p>
              </div>
              <div className="text-left sm:text-right">
                <div>
                  <span className="font-display text-4xl font-bold text-[#18181B] tabular-nums">
                    ₹{platformConfig?.dailyPriceInr ?? 1}
                  </span>
                  <span className="text-sm text-zinc-500">/day</span>
                </div>
                <div className="text-xs font-semibold text-[#B45309] mt-0.5">
                  ₹{platformConfig?.monthlyPriceInr ?? 30}/month · ₹{platformConfig?.yearlyPriceInr ?? 365}/year · Zero commission
                </div>
              </div>
            </div>

            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 py-7">
              {PLAN_INCLUDED.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm text-zinc-700">
                  <CheckCircle2 className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <button
              type="button"
              onClick={onGetStarted}
              className="w-full py-3.5 rounded-lg bg-[#FACC15] text-[#18181B] text-sm font-semibold hover:bg-[#EAB308] transition-colors cursor-pointer"
            >
              Start Now for ₹1/Day
            </button>
            <p className="text-center text-xs text-zinc-500 mt-3">
              Customers never install an app · Cancel anytime
            </p>
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" className="py-16 lg:py-20 border-b border-zinc-200">
        <div className="max-w-3xl mx-auto px-4 sm:px-6">
          <div className="mb-10">
            <p className="text-sm font-semibold text-[#B45309] mb-2">Frequently Asked Questions</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#18181B]">
              Straight answers before you launch.
            </h2>
          </div>

          <div className="divide-y divide-zinc-200 border border-zinc-200 bg-white rounded-xl overflow-hidden">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-5 sm:px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-zinc-50 transition-colors cursor-pointer"
                  >
                    <span className="font-display text-sm sm:text-base font-semibold text-[#18181B]">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform duration-150 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 sm:px-6 pb-5 text-sm text-zinc-600 leading-relaxed">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Contact Section */}
      <section id="contact" className="py-16 lg:py-20 bg-[#FFFDF9] border-b border-[#E7E2D8]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            <div className="lg:col-span-5 min-w-0">
              <p className="text-sm font-semibold text-[#B45309] mb-2">Onboarding Help</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1C1917] mb-3">
                Need help uploading your menu or setting up table QRs?
              </h2>
              <p className="text-sm text-stone-600 leading-relaxed mb-6">
                Leave your details and our support team will help configure your digital menu and
                printable table QR standees within 24 hours.
              </p>
              <div className="space-y-2.5 text-sm text-stone-700">
                <div>WhatsApp Support: +91 92587 46396</div>
                <div>Email: vrindart7@gmail.com</div>
                <div>Support Hours: 9:00 AM – 10:00 PM IST</div>
              </div>
            </div>

            <form
              onSubmit={handleContactSubmit}
              className="lg:col-span-7 min-w-0 w-full bg-[#FAF8F5] border border-[#E7E2D8] rounded-2xl p-5 sm:p-8 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Your Name</label>
                  <input
                    type="text"
                    required
                    value={contactForm.name}
                    onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                    placeholder="Rajesh Kulkarni"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-200 bg-white text-sm focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">
                    Restaurant / Cafe Name
                  </label>
                  <input
                    type="text"
                    required
                    value={contactForm.restaurantName}
                    onChange={(e) =>
                      setContactForm({ ...contactForm, restaurantName: e.target.value })
                    }
                    placeholder="Udupi Courtyard Cafe"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-200 bg-white text-sm focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">
                    Phone / WhatsApp
                  </label>
                  <input
                    type="tel"
                    required
                    value={contactForm.phone}
                    onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-200 bg-white text-sm focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">City</label>
                  <input
                    type="text"
                    value={contactForm.city}
                    onChange={(e) => setContactForm({ ...contactForm, city: e.target.value })}
                    placeholder="Pune"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-200 bg-white text-sm focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Message</label>
                <textarea
                  rows={3}
                  value={contactForm.message}
                  onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
                  placeholder="Number of tables or questions..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-200 bg-white text-sm focus:outline-none focus:border-amber-500"
                />
              </div>

              {contactState.error && (
                <p className="text-xs text-red-600">{contactState.error}</p>
              )}
              {contactState.success && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
                  <Check className="w-4 h-4 shrink-0 text-[#B45309]" />
                  <span>{contactState.success}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={contactState.submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#FACC15] text-[#18181B] text-sm font-semibold hover:bg-[#EAB308] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Send className="w-4 h-4" />
                {contactState.submitting ? 'Sending...' : 'Request Callback'}
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="py-12 bg-[#FAF8F5]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
          <div>
            <div className="font-display text-lg font-extrabold text-[#1C1917]">Ordzo</div>
            <p className="text-xs text-stone-500 mt-1">
              Scan. Customize. Order. Print GST Bills. · ₹1/day for Indian dining spaces.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-stone-600">
            <button
              type="button"
              onClick={onOpenExplore}
              className="text-[#B45309] font-semibold hover:text-[#1C1917] cursor-pointer"
            >
              Explore Restaurants
            </button>
            <button
              type="button"
              onClick={() => setInfoModal('about')}
              className="hover:text-[#1C1917] cursor-pointer"
            >
              About Ordzo
            </button>
            <a href="#capabilities" className="hover:text-[#1C1917]">
              Capabilities
            </a>
            <a href="#pricing" className="hover:text-[#1C1917]">
              Pricing
            </a>
            <a href="#contact" className="hover:text-[#1C1917]">
              Contact
            </a>
            <button
              type="button"
              onClick={() => setInfoModal('privacy')}
              className="hover:text-[#1C1917] cursor-pointer"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => setInfoModal('terms')}
              className="hover:text-[#1C1917] cursor-pointer"
            >
              Terms &amp; Conditions
            </button>
            <a
              href="https://wa.me/919258746396"
              target="_blank"
              rel="noreferrer"
              className="text-[#B45309] hover:text-[#1C1917]"
            >
              WhatsApp Support
            </a>
          </div>
        </div>
      </footer>

      {/* Legal / About Info Modal */}
      {infoModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 sm:p-8 relative">
            <button
              type="button"
              aria-label="Close modal"
              onClick={() => setInfoModal(null)}
              className="absolute top-4 right-4 p-2 rounded-lg text-slate-400 hover:text-[#0F172A] hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <h3 className="font-display text-xl font-bold text-[#0F172A] mb-3 capitalize">
              {infoModal === 'about'
                ? 'About Ordzo'
                : infoModal === 'privacy'
                ? 'Privacy Policy'
                : 'Terms & Conditions'}
            </h3>
            <div className="text-sm text-slate-600 leading-relaxed space-y-3">
              {infoModal === 'about' && (
                <>
                  <p>
                    Ordzo gives Indian restaurants, cafes, tiffin rooms, and food courts direct QR
                    table ordering and GST invoice printing without aggregator commissions.
                  </p>
                  <p>
                    For ₹1/day (₹30/month), every outlet receives unlimited QR scans, shared table
                    baskets, diner cooking preferences, kitchen board sync, and 80mm thermal bill printing.
                  </p>
                </>
              )}
              {infoModal === 'privacy' && (
                <>
                  <p>
                    Diners browsing and ordering via Ordzo table QR codes never have to create an
                    account or submit personal email addresses or phone numbers.
                  </p>
                  <p>
                    Restaurant owner credentials, GSTIN, UPI IDs, and private business settings are
                    strictly isolated per restaurant through verified Google Authentication and
                    database access rules.
                  </p>
                </>
              )}
              {infoModal === 'terms' && (
                <>
                  <p>
                    Ordzo provides QR dining software at ₹1/day (₹30/month) per active outlet with
                    zero commission per order.
                  </p>
                  <p>
                    Restaurants remain responsible for menu accuracy, food preparation, and local
                    GST billing compliance.
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {previewSplitOrder && (
        <SplitBillModal
          order={previewSplitOrder}
          upiId={DEMO_BILL_SETTINGS.upiId}
          onClose={() => setPreviewSplitOrder(null)}
          onRequestCounterPay={async (method) => {
            updateDemoOrderPayment(previewSplitOrder.id, 'counter_requested', method);
          }}
        />
      )}

      {previewBillOrder && (
        <BillPrintModal
          order={previewBillOrder}
          restaurant={DEMO_RESTAURANT}
          settings={DEMO_BILL_SETTINGS}
          onClose={() => setPreviewBillOrder(null)}
        />
      )}
    </div>
  );
};
