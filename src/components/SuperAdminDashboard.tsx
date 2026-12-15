import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Flag,
  Globe,
  LifeBuoy,
  Moon,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Sparkles,
  Store,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  adminDeleteRestaurantCascade,
  adminModeratePublicProfile,
  adminResolveReport,
  adminUpdateRestaurantStatusAndPlan,
  adminUpdateReviewStatus,
  fetchAllPublicProfilesForAdmin,
  fetchAllRestaurantsForAdmin,
  fetchRestaurantSettings,
  subscribeAllSupportTicketsForAdmin,
  subscribeReviewReportsForAdmin,
  updatePlatformPlanConfig,
  updateSupportTicketByAdmin,
} from '../lib/firestoreService';
import {
  DashboardTheme,
  ListingReport,
  ModerationStatus,
  PlanStatus,
  PlatformPlanConfig,
  PublicProfile,
  Restaurant,
  RestaurantSettings,
  SupportTicket,
} from '../types';

interface SuperAdminDashboardProps {
  user: User;
  platformConfig: PlatformPlanConfig;
  onConfigUpdated: (cfg: PlatformPlanConfig) => void;
  onBackToOwnerDashboard: () => void;
  onBackHome: () => void;
}

interface HealthResponse {
  status: string;
  service?: string;
  uptimeSeconds?: number;
  firestoreConfigured?: boolean;
  timestamp?: string;
}

export const SuperAdminDashboard: React.FC<SuperAdminDashboardProps> = ({
  user,
  platformConfig,
  onConfigUpdated,
  onBackToOwnerDashboard,
  onBackHome,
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

  const [tab, setTab] = useState<'restaurants' | 'moderation' | 'tickets' | 'pricing' | 'health'>(
    'restaurants'
  );
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [publicProfiles, setPublicProfiles] = useState<PublicProfile[]>([]);
  const [reports, setReports] = useState<ListingReport[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [profileSearch, setProfileSearch] = useState('');
  const [profileFilter, setProfileFilter] = useState<
    'all' | 'pending' | 'approved' | 'sponsored_requested'
  >('all');
  const [modNotes, setModNotes] = useState<Record<string, string>>({});
  const [sponsorTexts, setSponsorTexts] = useState<Record<string, string>>({});
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<string | null>(null);

  const [selectedRest, setSelectedRest] = useState<Restaurant | null>(null);
  const [selectedSettings, setSelectedSettings] = useState<RestaurantSettings | null>(null);
  const [editPlanStatus, setEditPlanStatus] = useState<PlanStatus>('active');
  const [editIsActive, setEditIsActive] = useState(true);
  const [editExpiryDate, setEditExpiryDate] = useState('');

  const [pricingForm, setPricingForm] = useState<PlatformPlanConfig>(platformConfig);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<{ mode: 'single'; restaurant: Restaurant } | { mode: 'all' } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const loadRestaurants = async () => {
    setLoading(true);
    try {
      const list = await fetchAllRestaurantsForAdmin();
      setRestaurants(list);
    } finally {
      setLoading(false);
    }
  };

  const loadPublicProfiles = async () => {
    try {
      const list = await fetchAllPublicProfilesForAdmin();
      setPublicProfiles(list);
    } catch {
      // handled by service
    }
  };

  const checkHealth = async () => {
    try {
      const res = await fetch('/api/health');
      const data = (await res.json()) as HealthResponse;
      setHealth(data);
    } catch {
      setHealth({ status: 'unreachable' });
    }
  };

  useEffect(() => {
    loadRestaurants();
    loadPublicProfiles();
    checkHealth();
    const unsubTickets = subscribeAllSupportTicketsForAdmin(setTickets);
    const unsubReports = subscribeReviewReportsForAdmin(setReports);
    return () => {
      unsubTickets();
      unsubReports();
    };
  }, []);

  useEffect(() => {
    setPricingForm(platformConfig);
  }, [platformConfig]);

  const metrics = useMemo(() => {
    const total = restaurants.length;
    const active = restaurants.filter((r) => r.isActive).length;
    const suspended = restaurants.filter((r) => !r.isActive || r.planStatus === 'suspended').length;
    const trialOrGrace = restaurants.filter(
      (r) => r.planStatus === 'trial' || r.planStatus === 'grace'
    ).length;
    const openTickets = tickets.filter((t) => t.status !== 'resolved').length;
    const pendingProfiles = publicProfiles.filter((p) => p.moderationStatus === 'pending').length;
    const openReports = reports.filter((r) => r.status === 'open').length;
    return {
      total,
      active,
      suspended,
      trialOrGrace,
      openTickets,
      pendingProfiles,
      openReports,
      moderationAttentionCount: pendingProfiles + openReports,
    };
  }, [restaurants, tickets, publicProfiles, reports]);

  const filteredRestaurants = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return restaurants;
    return restaurants.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.city.toLowerCase().includes(q) ||
        r.cuisine.toLowerCase().includes(q)
    );
  }, [restaurants, search]);

  const openManageModal = async (rest: Restaurant) => {
    setSelectedRest(rest);
    setEditIsActive(rest.isActive);
    setEditPlanStatus(rest.planStatus || 'active');
    const s = await fetchRestaurantSettings(rest.id);
    setSelectedSettings(s);
    if (s?.planStatus) setEditPlanStatus(s.planStatus);
    setEditExpiryDate(
      s?.subscriptionExpiryIso
        ? s.subscriptionExpiryIso.slice(0, 10)
        : new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
    );
  };

  const handleSaveRestaurantAdmin = async (verifyPaymentId?: string) => {
    if (!selectedRest) return;
    const updatedHistory = (selectedSettings?.paymentHistory || []).map((p) =>
      p.id === verifyPaymentId ? { ...p, status: 'paid' as const } : p
    );
    const expiryIso = editExpiryDate
      ? new Date(editExpiryDate + 'T23:59:59Z').toISOString()
      : undefined;
    await adminUpdateRestaurantStatusAndPlan(selectedRest.id, {
      isActive: editIsActive,
      planStatus: editPlanStatus,
      subscriptionExpiryIso: expiryIso,
      paymentHistory: updatedHistory,
    });
    setRestaurants((prev) =>
      prev.map((r) =>
        r.id === selectedRest.id
          ? { ...r, isActive: editIsActive, planStatus: editPlanStatus }
          : r
      )
    );
    if (selectedSettings) {
      setSelectedSettings({
        ...selectedSettings,
        planStatus: editPlanStatus,
        subscriptionExpiryIso: expiryIso,
        paymentHistory: updatedHistory,
      });
    }
    showToast(
      verifyPaymentId
        ? 'Renewal payment verified & outlet updated.'
        : 'Outlet status & plan updated.'
    );
  };

  const handleQuickToggleActive = async (rest: Restaurant) => {
    const nextActive = !rest.isActive;
    const nextPlan: PlanStatus = nextActive ? 'active' : 'suspended';
    await adminUpdateRestaurantStatusAndPlan(rest.id, {
      isActive: nextActive,
      planStatus: nextPlan,
    });
    setRestaurants((prev) =>
      prev.map((r) =>
        r.id === rest.id ? { ...r, isActive: nextActive, planStatus: nextPlan } : r
      )
    );
    showToast(`${rest.name} marked ${nextPlan}.`);
  };

  const handleSavePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    await updatePlatformPlanConfig(pricingForm);
    onConfigUpdated(pricingForm);
    showToast('Platform pricing updated.');
  };

  const filteredProfiles = useMemo(() => {
    const q = profileSearch.trim().toLowerCase();
    return publicProfiles.filter((p) => {
      if (profileFilter === 'pending' && p.moderationStatus !== 'pending') return false;
      if (profileFilter === 'approved' && p.moderationStatus !== 'approved') return false;
      if (profileFilter === 'sponsored_requested' && !p.sponsoredCampaignRequested && !p.isSponsored) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q) ||
        p.locality.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q)
      );
    });
  }, [publicProfiles, profileFilter, profileSearch]);

  const handleModerateProfile = async (
    profile: PublicProfile,
    patch: {
      moderationStatus?: ModerationStatus;
      moderationNote?: string;
      isVerified?: boolean;
      isFeatured?: boolean;
      isSponsored?: boolean;
      sponsoredBannerText?: string;
      published?: boolean;
    },
    successMsg: string
  ) => {
    await adminModeratePublicProfile(profile.restaurantId, patch);
    setPublicProfiles((prev) =>
      prev.map((p) => (p.restaurantId === profile.restaurantId ? { ...p, ...patch } : p))
    );
    showToast(successMsg);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      if (deleteTarget.mode === 'single') {
        const targetId = deleteTarget.restaurant.id;
        await adminDeleteRestaurantCascade(targetId);
        setRestaurants((prev) => prev.filter((r) => r.id !== targetId));
        setPublicProfiles((prev) => prev.filter((p) => p.restaurantId !== targetId));
        showToast(`${deleteTarget.restaurant.name} deleted permanently.`);
      } else {
        for (const rest of restaurants) {
          await adminDeleteRestaurantCascade(rest.id);
        }
        setRestaurants([]);
        setPublicProfiles([]);
        showToast('All test restaurants wiped clean for launch.');
      }
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const cardSurface = dark ? 'bg-[#1D1D20] border-[#2C2C32]' : 'bg-[#FFFDF9] border-[#E7E2D8]';
  const mutedText = dark ? 'text-stone-400' : 'text-stone-600';
  const inputSurface = dark
    ? 'bg-[#26262B] border-[#35353D] text-stone-100'
    : 'bg-white border-[#E2DCD0] text-[#1C1917]';
  const borderSub = dark ? 'border-[#2C2C32]' : 'border-[#E7E2D8]';
  const divideSub = dark ? 'divide-[#2C2C32]' : 'divide-[#EFECE4]';
  const accentText = dark ? 'text-amber-400' : 'text-[#B45309]';

  return (
    <div
      className={`min-h-screen w-full max-w-full overflow-x-clip transition-colors ${
        dark ? 'bg-[#141416] text-stone-100' : 'bg-[#FAF8F5] text-[#1C1917]'
      }`}
    >
      <header className={`h-16 border-b px-4 sm:px-6 flex items-center justify-between gap-3 ${cardSurface}`}>
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackHome}
            className={`p-2 rounded-lg border cursor-pointer ${borderSub}`}
            aria-label="Back to Ordzo home"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <Shield className={`w-5 h-5 shrink-0 ${accentText}`} />
            <div className="min-w-0">
              <h1 className="font-display text-sm sm:text-base font-bold truncate">
                Ordzo Super Admin Console
              </h1>
              <div className={`text-[11px] truncate ${mutedText}`}>{user.email}</div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className={`p-2 rounded-lg border cursor-pointer ${borderSub}`}
          >
            {dark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onBackToOwnerDashboard}
            className="px-3 py-1.5 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-xs font-semibold cursor-pointer"
          >
            Owner View
          </button>
        </div>
      </header>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#18181B] text-white px-4 py-2.5 rounded-xl text-xs font-medium shadow-lg flex items-center gap-2 border border-zinc-700">
          <CheckCircle2 className="w-4 h-4 text-[#FACC15]" />
          <span>{toast}</span>
        </div>
      )}

      <main className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Platform KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className={`border rounded-xl p-5 ${cardSurface}`}>
            <div className={`text-xs ${mutedText}`}>Registered Restaurants</div>
            <div className="font-mono text-2xl sm:text-3xl font-bold mt-2 tabular-nums">
              {metrics.total}
            </div>
          </div>
          <div className={`border rounded-xl p-5 ${cardSurface}`}>
            <div className={`text-xs ${mutedText}`}>Active Outlets</div>
            <div className={`font-mono text-2xl sm:text-3xl font-bold mt-2 tabular-nums ${accentText}`}>
              {metrics.active}
            </div>
          </div>
          <div className={`border rounded-xl p-5 ${cardSurface}`}>
            <div className={`text-xs ${mutedText}`}>Trial / Grace / Suspended</div>
            <div className="font-mono text-2xl sm:text-3xl font-bold mt-2 tabular-nums">
              {metrics.trialOrGrace} / {metrics.suspended}
            </div>
          </div>
          <div className={`border rounded-xl p-5 ${cardSurface}`}>
            <div className={`text-xs ${mutedText}`}>Tickets &amp; Discovery Flags</div>
            <div className={`font-mono text-2xl sm:text-3xl font-bold mt-2 tabular-nums ${accentText}`}>
              {metrics.openTickets} / {metrics.moderationAttentionCount}
            </div>
          </div>
        </div>

        {/* Section Tabs */}
        <div className={`flex flex-wrap gap-1.5 p-1.5 rounded-xl border w-fit ${cardSurface}`}>
          {(
            [
              { id: 'restaurants', label: 'Restaurants & Plans', Icon: Store },
              {
                id: 'moderation',
                label: `Discovery & Reports (${metrics.moderationAttentionCount})`,
                Icon: Globe,
              },
              { id: 'tickets', label: `Support Tickets (${metrics.openTickets})`, Icon: LifeBuoy },
              { id: 'pricing', label: 'Platform Pricing', Icon: CreditCard },
              { id: 'health', label: 'Growth & Health', Icon: Activity },
            ] as const
          ).map((t) => {
            const Icon = t.Icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                  tab === t.id
                    ? 'bg-[#FACC15] text-[#18181B]'
                    : `${mutedText} hover:opacity-80`
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* 1. RESTAURANTS */}
        {tab === 'restaurants' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search restaurant name, city, or cuisine..."
                  className={`w-full pl-10 pr-4 py-2 rounded-xl border text-sm ${inputSurface}`}
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={loadRestaurants}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${borderSub}`}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Refresh
                </button>
                {restaurants.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget({ mode: 'all' })}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-300 text-red-600 hover:bg-red-50 text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Reset All
                  </button>
                )}
              </div>
            </div>

            {loading ? (
              <div className={`border rounded-xl p-10 text-center text-sm ${cardSurface} ${mutedText}`}>
                Loading registered outlets...
              </div>
            ) : filteredRestaurants.length === 0 ? (
              <div className={`border rounded-xl p-10 text-center text-sm ${cardSurface} ${mutedText}`}>
                Clean launch state — 0 registered outlets in Firestore.
              </div>
            ) : (
              <div className={`border rounded-xl divide-y ${cardSurface} ${divideSub}`}>
                {filteredRestaurants.map((rest) => (
                  <div
                    key={rest.id}
                    className="px-5 py-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-display text-base font-bold">{rest.name}</span>
                        <span
                          className={`text-[11px] font-mono font-semibold uppercase px-2 py-0.5 rounded ${
                            rest.isActive
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-red-100 text-red-700'
                          }`}
                        >
                          {rest.isActive ? rest.planStatus || 'active' : 'suspended'}
                        </span>
                      </div>
                      <div className={`text-xs mt-0.5 ${mutedText}`}>
                        {rest.cuisine} · {rest.city} · ID: <span className="font-mono">{rest.id}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openManageModal(rest)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${borderSub}`}
                      >
                        Manage Plan / Payments
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickToggleActive(rest)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                          rest.isActive
                            ? 'border border-amber-300 text-[#B45309]'
                            : 'bg-[#FACC15] hover:bg-[#EAB308] text-[#1C1917]'
                        }`}
                      >
                        {rest.isActive ? 'Suspend' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ mode: 'single', restaurant: rest })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold cursor-pointer"
                        aria-label={`Delete ${rest.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 1B. DISCOVERY & REPORTS MODERATION */}
        {tab === 'moderation' && (
          <div className="space-y-6">
            {/* Public Profiles Queue */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: `All Profiles (${publicProfiles.length})` },
                      {
                        id: 'pending',
                        label: `Pending (${metrics.pendingProfiles})`,
                      },
                      { id: 'approved', label: 'Approved' },
                      { id: 'sponsored_requested', label: 'Sponsored Requests' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setProfileFilter(f.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer border ${
                        profileFilter === f.id
                          ? 'bg-[#FACC15] border-[#FACC15] text-[#18181B]'
                          : `${borderSub} ${mutedText}`
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 flex-1 min-w-[220px] max-w-sm">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={profileSearch}
                      onChange={(e) => setProfileSearch(e.target.value)}
                      placeholder="Filter public listings..."
                      className={`w-full pl-9 pr-3 py-1.5 rounded-lg border text-xs ${inputSurface}`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={loadPublicProfiles}
                    className={`p-2 rounded-lg border cursor-pointer ${borderSub}`}
                    aria-label="Refresh public profiles"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {filteredProfiles.length === 0 ? (
                <div className={`border rounded-xl p-10 text-center text-sm ${cardSurface} ${mutedText}`}>
                  No public directory profiles match this filter.
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredProfiles.map((p) => {
                    const noteVal = modNotes[p.restaurantId] ?? p.moderationNote ?? '';
                    const sponsorVal =
                      sponsorTexts[p.restaurantId] ?? p.sponsoredBannerText ?? '';
                    return (
                      <div key={p.restaurantId} className={`border rounded-xl p-5 space-y-4 ${cardSurface}`}>
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="font-display text-base font-bold">{p.name}</h3>
                              <span
                                className={`text-[11px] font-mono uppercase px-2 py-0.5 rounded font-semibold ${
                                  p.moderationStatus === 'approved'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : p.moderationStatus === 'pending'
                                    ? 'bg-amber-50 text-[#B45309]'
                                    : 'bg-red-100 text-red-700'
                                }`}
                              >
                                {p.moderationStatus}
                              </span>
                              {!p.published && (
                                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-zinc-200 text-zinc-700">
                                  Draft / Unpublished
                                </span>
                              )}
                              {p.sponsoredCampaignRequested && !p.isSponsored && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-100 text-[#B45309]">
                                  <Sparkles className="w-3 h-3" />
                                  Sponsored Requested
                                </span>
                              )}
                            </div>
                            <div className={`text-xs mt-1 ${mutedText}`}>
                              /restaurant/{p.slug} · {p.locality ? `${p.locality}, ` : ''}
                              {p.city} · {p.priceRange} · {p.ratingAvg > 0 ? `${p.ratingAvg}★ (${p.reviewCount})` : 'New'}
                            </div>
                            <div className={`text-[11px] font-mono mt-1 ${mutedText}`}>
                              Reach: {p.metrics?.impressions ?? 0} views · {p.metrics?.profileVisits ?? 0} visits ·{' '}
                              {p.metrics?.directionClicks ?? 0} directions · {p.metrics?.qrOrdersFromDiscovery ?? 0} QR orders
                            </div>
                          </div>

                          <a
                            href={`/restaurant/${encodeURIComponent(p.slug)}`}
                            target="_blank"
                            rel="noreferrer"
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-semibold ${borderSub}`}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Preview
                          </a>
                        </div>

                        {/* Badges & Sponsored Controls */}
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleModerateProfile(
                                p,
                                { isVerified: !p.isVerified },
                                `${p.name} ${!p.isVerified ? 'marked Verified' : 'unverified'}.`
                              )
                            }
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                              p.isVerified
                                ? 'bg-amber-50 border-amber-300 text-[#B45309]'
                                : `${borderSub} ${mutedText}`
                            }`}
                          >
                            <BadgeCheck className="w-3.5 h-3.5" />
                            {p.isVerified ? 'Verified by Ordzo' : 'Verify Outlet'}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleModerateProfile(
                                p,
                                { isFeatured: !p.isFeatured },
                                `${p.name} ${!p.isFeatured ? 'featured on Explore' : 'removed from Featured'}.`
                              )
                            }
                            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                              p.isFeatured
                                ? 'bg-[#18181B] border-[#18181B] text-[#FACC15]'
                                : `${borderSub} ${mutedText}`
                            }`}
                          >
                            {p.isFeatured ? 'Featured Listing' : 'Set Featured'}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleModerateProfile(
                                p,
                                {
                                  isSponsored: !p.isSponsored,
                                  sponsoredBannerText: sponsorVal,
                                },
                                `${p.name} sponsorship ${!p.isSponsored ? 'enabled' : 'disabled'}.`
                              )
                            }
                            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                              p.isSponsored
                                ? 'bg-[#FACC15] border-[#FACC15] text-[#18181B]'
                                : `${borderSub} ${mutedText}`
                            }`}
                          >
                            {p.isSponsored ? 'Sponsored Active' : 'Enable Sponsored'}
                          </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <input
                            type="text"
                            value={sponsorVal}
                            onChange={(e) =>
                              setSponsorTexts((prev) => ({
                                ...prev,
                                [p.restaurantId]: e.target.value,
                              }))
                            }
                            placeholder="Sponsored hero banner headline (if Sponsored)"
                            className={`px-3 py-2 rounded-lg border text-xs ${inputSurface}`}
                          />
                          <input
                            type="text"
                            value={noteVal}
                            onChange={(e) =>
                              setModNotes((prev) => ({
                                ...prev,
                                [p.restaurantId]: e.target.value,
                              }))
                            }
                            placeholder="Moderation note visible to owner..."
                            className={`px-3 py-2 rounded-lg border text-xs ${inputSurface}`}
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleModerateProfile(
                                p,
                                {
                                  moderationStatus: 'approved',
                                  moderationNote: noteVal,
                                  sponsoredBannerText: sponsorVal,
                                },
                                `${p.name} approved for public directory.`
                              )
                            }
                            className="px-3.5 py-1.5 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-xs font-semibold cursor-pointer"
                          >
                            Approve Listing
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleModerateProfile(
                                p,
                                { moderationStatus: 'pending', moderationNote: noteVal },
                                `${p.name} set to pending review.`
                              )
                            }
                            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${borderSub}`}
                          >
                            Set Pending
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleModerateProfile(
                                p,
                                {
                                  moderationStatus: 'rejected',
                                  moderationNote: noteVal || 'Please complete details before publishing.',
                                },
                                `${p.name} rejected.`
                              )
                            }
                            className="px-3 py-1.5 rounded-lg border border-red-200 text-red-600 text-xs font-semibold cursor-pointer"
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleModerateProfile(
                                p,
                                {
                                  moderationStatus: 'suspended',
                                  moderationNote: noteVal || 'Listing suspended by Ordzo moderation.',
                                },
                                `${p.name} suspended from Explore.`
                              )
                            }
                            className="px-3 py-1.5 rounded-lg border border-red-300 bg-red-50 text-red-700 text-xs font-semibold cursor-pointer"
                          >
                            Suspend Listing
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Review & Listing Reports */}
            <div className={`border rounded-xl overflow-hidden ${cardSurface}`}>
              <div className={`px-5 py-4 border-b flex items-center justify-between ${borderSub}`}>
                <div className="flex items-center gap-2 font-display text-base font-bold">
                  <Flag className={`w-4 h-4 ${accentText}`} />
                  Flagged Reviews &amp; Listing Reports ({reports.length})
                </div>
              </div>
              {reports.length === 0 ? (
                <div className={`p-8 text-center text-sm ${mutedText}`}>
                  No abuse or inaccurate listing reports submitted yet.
                </div>
              ) : (
                <div className={`divide-y ${divideSub}`}>
                  {reports.map((rpt) => (
                    <div key={rpt.id} className="p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-display text-sm font-bold">
                            {rpt.restaurantName} ·{' '}
                            <span className="uppercase font-mono text-xs">{rpt.reportType}</span>
                          </div>
                          <div className={`text-xs ${mutedText}`}>
                            Reason: {rpt.reason}
                            {rpt.reviewId ? ` · Review ID: ${rpt.reviewId}` : ''}
                          </div>
                        </div>
                        <span
                          className={`font-mono text-[11px] uppercase px-2.5 py-0.5 rounded font-semibold ${
                            rpt.status === 'open'
                              ? 'bg-amber-100 text-[#B45309]'
                              : rpt.status === 'reviewed'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-zinc-200 text-zinc-700'
                          }`}
                        >
                          {rpt.status}
                        </span>
                      </div>

                      {rpt.details && <p className="text-xs">{rpt.details}</p>}

                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={reportNotes[rpt.id] ?? rpt.adminNote ?? ''}
                          onChange={(e) =>
                            setReportNotes((prev) => ({ ...prev, [rpt.id]: e.target.value }))
                          }
                          placeholder="Resolution note..."
                          className={`flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border text-xs ${inputSurface}`}
                        />
                        {rpt.reviewId && (
                          <button
                            type="button"
                            onClick={async () => {
                              await adminUpdateReviewStatus(
                                rpt.restaurantId,
                                rpt.reviewId!,
                                'hidden'
                              );
                              await adminResolveReport(
                                rpt.id,
                                'reviewed',
                                reportNotes[rpt.id] || 'Flagged review hidden by admin.'
                              );
                              showToast('Review hidden & report marked reviewed.');
                            }}
                            className="px-3 py-1.5 rounded-lg border border-red-200 text-red-600 text-xs font-semibold cursor-pointer"
                          >
                            Hide Flagged Review
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            await adminResolveReport(
                              rpt.id,
                              'reviewed',
                              reportNotes[rpt.id] ?? rpt.adminNote ?? 'Reviewed by Ordzo team.'
                            );
                            showToast('Report marked reviewed.');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-xs font-semibold cursor-pointer"
                        >
                          Mark Reviewed
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminResolveReport(
                              rpt.id,
                              'dismissed',
                              reportNotes[rpt.id] ?? rpt.adminNote ?? 'No policy violation found.'
                            );
                            showToast('Report dismissed.');
                          }}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${borderSub}`}
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 2. SUPPORT TICKETS */}
        {tab === 'tickets' && (
          <div className={`border rounded-xl divide-y ${cardSurface} ${divideSub}`}>
            {tickets.length === 0 ? (
              <div className={`p-10 text-center text-sm ${mutedText}`}>
                No support tickets yet.
              </div>
            ) : (
              tickets.map((t) => (
                <div key={t.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-display text-base font-bold">{t.subject}</div>
                      <div className={`text-xs ${mutedText}`}>
                        {t.restaurantName} · {t.ownerEmail}
                      </div>
                    </div>
                    <span className="font-mono text-xs uppercase px-2.5 py-1 rounded bg-amber-100 text-amber-800 font-semibold">
                      {t.status}
                    </span>
                  </div>

                  <p className="text-sm">{t.message}</p>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={ticketReplies[t.id] ?? t.adminNotes ?? ''}
                      onChange={(e) =>
                        setTicketReplies((prev) => ({ ...prev, [t.id]: e.target.value }))
                      }
                      placeholder="Write admin response note..."
                      className={`flex-1 min-w-[220px] px-3 py-2 rounded-lg border text-xs ${inputSurface}`}
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await updateSupportTicketByAdmin(
                          t.id,
                          'in_progress',
                          ticketReplies[t.id] ?? t.adminNotes ?? ''
                        );
                        showToast('Ticket marked in progress.');
                      }}
                      className={`px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${borderSub}`}
                    >
                      In Progress
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await updateSupportTicketByAdmin(
                          t.id,
                          'resolved',
                          ticketReplies[t.id] ?? t.adminNotes ?? 'Resolved by Ordzo team.'
                        );
                        showToast('Ticket resolved.');
                      }}
                      className="px-3.5 py-2 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-xs font-semibold cursor-pointer"
                    >
                      Resolve
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* 3. PLATFORM PRICING CONFIG */}
        {tab === 'pricing' && (
          <form
            onSubmit={handleSavePricing}
            className={`max-w-2xl border rounded-xl p-6 space-y-4 ${cardSurface}`}
          >
            <div className="flex items-center gap-2 font-display text-lg font-bold">
              <Settings className={`w-5 h-5 ${accentText}`} />
              Global Pricing &amp; Trial Configuration
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Daily Price (₹)</label>
                <input
                  type="number"
                  min={1}
                  value={pricingForm.dailyPriceInr}
                  onChange={(e) =>
                    setPricingForm({ ...pricingForm, dailyPriceInr: Number(e.target.value) })
                  }
                  className={`w-full px-3 py-2 rounded-lg border text-sm font-mono ${inputSurface}`}
                />
              </div>
              <div>
                <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Monthly Price (₹)</label>
                <input
                  type="number"
                  min={1}
                  value={pricingForm.monthlyPriceInr}
                  onChange={(e) =>
                    setPricingForm({ ...pricingForm, monthlyPriceInr: Number(e.target.value) })
                  }
                  className={`w-full px-3 py-2 rounded-lg border text-sm font-mono ${inputSurface}`}
                />
              </div>
              <div>
                <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Yearly Price (₹)</label>
                <input
                  type="number"
                  min={1}
                  value={pricingForm.yearlyPriceInr}
                  onChange={(e) =>
                    setPricingForm({ ...pricingForm, yearlyPriceInr: Number(e.target.value) })
                  }
                  className={`w-full px-3 py-2 rounded-lg border text-sm font-mono ${inputSurface}`}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Trial Days</label>
                <input
                  type="number"
                  min={0}
                  value={pricingForm.trialDays}
                  onChange={(e) =>
                    setPricingForm({ ...pricingForm, trialDays: Number(e.target.value) })
                  }
                  className={`w-full px-3 py-2 rounded-lg border text-sm font-mono ${inputSurface}`}
                />
              </div>
              <div>
                <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Grace Days</label>
                <input
                  type="number"
                  min={0}
                  value={pricingForm.graceDays}
                  onChange={(e) =>
                    setPricingForm({ ...pricingForm, graceDays: Number(e.target.value) })
                  }
                  className={`w-full px-3 py-2 rounded-lg border text-sm font-mono ${inputSurface}`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Support Phone</label>
                <input
                  type="text"
                  value={pricingForm.supportPhone}
                  onChange={(e) => setPricingForm({ ...pricingForm, supportPhone: e.target.value })}
                  className={`w-full px-3 py-2 rounded-lg border text-sm ${inputSurface}`}
                />
              </div>
              <div>
                <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Support Email</label>
                <input
                  type="email"
                  value={pricingForm.supportEmail}
                  onChange={(e) => setPricingForm({ ...pricingForm, supportEmail: e.target.value })}
                  className={`w-full px-3 py-2 rounded-lg border text-sm ${inputSurface}`}
                />
              </div>
            </div>

            <button
              type="submit"
              className="px-5 py-2.5 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-sm font-semibold cursor-pointer"
            >
              Publish Global Config
            </button>
          </form>
        )}

        {/* 4. GROWTH & HEALTH */}
        {tab === 'health' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className={`border rounded-xl p-6 space-y-4 ${cardSurface}`}>
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold">API &amp; Firestore Health</h3>
                <button
                  type="button"
                  onClick={checkHealth}
                  className={`px-3 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${borderSub}`}
                >
                  Ping /api/health
                </button>
              </div>
              <div className="space-y-2 text-xs font-mono">
                <div className="flex justify-between">
                  <span className={mutedText}>Status</span>
                  <span className={`font-bold uppercase ${accentText}`}>
                    {health?.status || 'Checking...'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className={mutedText}>Firestore Server Validation</span>
                  <span>{health?.firestoreConfigured ? 'Connected' : 'Fallback'}</span>
                </div>
                <div className="flex justify-between">
                  <span className={mutedText}>Process Uptime</span>
                  <span>{health?.uptimeSeconds ?? 0}s</span>
                </div>
              </div>
            </div>

            <div className={`border rounded-xl p-6 space-y-3 ${cardSurface}`}>
              <h3 className="font-display text-base font-bold">City Distribution</h3>
              {restaurants.length === 0 ? (
                <p className={`text-xs ${mutedText}`}>No outlets registered yet.</p>
              ) : (
                <div className={`divide-y ${divideSub}`}>
                  {Array.from(
                    restaurants.reduce((map, r) => {
                      const city = r.city || 'Unknown';
                      map.set(city, (map.get(city) || 0) + 1);
                      return map;
                    }, new Map<string, number>())
                  ).map(([city, count]) => (
                    <div key={city} className="py-2 flex justify-between text-xs">
                      <span className="font-medium">{city}</span>
                      <span className={`font-mono font-bold ${accentText}`}>{count} outlets</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Manage Restaurant Plan Modal */}
      {selectedRest && (
        <div className="fixed inset-0 z-50 bg-zinc-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className={`border rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto ${cardSurface}`}>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold">{selectedRest.name}</h3>
                <p className={`text-xs ${mutedText}`}>
                  Owner: {selectedSettings?.ownerEmail || selectedRest.ownerId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRest(null)}
                className="p-1.5 rounded-lg text-zinc-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Plan Status</label>
                <select
                  value={editPlanStatus}
                  onChange={(e) => setEditPlanStatus(e.target.value as PlanStatus)}
                  className={`w-full px-3 py-2 rounded-lg border text-sm ${inputSurface}`}
                >
                  <option value="trial">Trial</option>
                  <option value="active">Active</option>
                  <option value="grace">Grace</option>
                  <option value="suspended">Suspended</option>
                </select>
              </div>
              <div>
                <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Expiry Date</label>
                <input
                  type="date"
                  value={editExpiryDate}
                  onChange={(e) => setEditExpiryDate(e.target.value)}
                  className={`w-full px-3 py-2 rounded-lg border text-sm font-mono ${inputSurface}`}
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={editIsActive}
                onChange={(e) => setEditIsActive(e.target.checked)}
              />
              <span>Restaurant menu &amp; ordering active</span>
            </label>

            {selectedSettings?.paymentHistory && selectedSettings.paymentHistory.length > 0 && (
              <div className={`border-t pt-3 space-y-2 ${borderSub}`}>
                <div className="text-xs font-bold">Renewal Payment Submissions</div>
                {selectedSettings.paymentHistory.map((p) => (
                  <div
                    key={p.id}
                    className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 text-xs ${borderSub}`}
                  >
                    <div>
                      <div className="font-semibold">
                        {p.planLabel} · ₹{p.amountInr}
                      </div>
                      <div className={`font-mono ${mutedText}`}>Ref: {p.reference}</div>
                    </div>
                    {p.status === 'pending_verification' ? (
                      <button
                        type="button"
                        onClick={() => handleSaveRestaurantAdmin(p.id)}
                        className="px-2.5 py-1 rounded bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] font-semibold cursor-pointer"
                      >
                        Verify Paid
                      </button>
                    ) : (
                      <span className={`font-mono uppercase ${accentText}`}>{p.status}</span>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedRest(null)}
                className={`px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${borderSub}`}
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => handleSaveRestaurantAdmin()}
                className="px-4 py-2 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-xs font-semibold cursor-pointer"
              >
                Save Plan &amp; Status
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Delete / Launch Wipe Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className={`border rounded-2xl max-w-md w-full p-6 space-y-4 ${cardSurface}`}>
            <h3 className="font-display text-lg font-bold text-red-600">
              {deleteTarget.mode === 'all'
                ? `Wipe All ${restaurants.length} Outlets?`
                : `Delete ${deleteTarget.restaurant.name}?`}
            </h3>
            <p className={`text-xs leading-relaxed ${mutedText}`}>
              {deleteTarget.mode === 'all'
                ? 'This removes every restaurant, menu, table, order history, and public discovery profile in Firestore so you can start with a clean launch directory. This action cannot be undone.'
                : 'This permanently removes the outlet, menu items, table QRs, orders, and public discovery page. This action cannot be undone.'}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className={`px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${borderSub}`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {deleting
                  ? 'Deleting...'
                  : deleteTarget.mode === 'all'
                  ? 'Wipe All Outlets'
                  : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
