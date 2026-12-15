import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flag,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  QrCode,
  Search,
  Share2,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Tag,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {
  DEMO_CATEGORIES,
  DEMO_DISCOVERY_MENUS,
  DEMO_DISCOVERY_PROFILES,
  DEMO_REVIEWS_BY_RESTAURANT,
} from '../data/demoData';
import {
  fetchPublicMenuAndCategories,
  fetchPublicProfileById,
  fetchPublicProfileBySlug,
  reportReviewOrListing,
  submitVerifiedReview,
  subscribeProfileReviews,
  trackDiscoveryMetric,
} from '../lib/firestoreService';
import { buildDirectionsUrl, getLiveOpenStatus } from '../lib/openingHours';
import { sanitizePhoneNumber } from '../lib/sanitizeUrl';
import { applyPageSeo, buildRestaurantJsonLd } from '../lib/seo';
import { CustomerReview, MenuCategory, MenuItem, PublicProfile } from '../types';
import { DishImage } from './DishImage';

interface PublicRestaurantProfileProps {
  slug: string;
  currentUserUid?: string | null;
  onBackExplore: () => void;
  onBackHome: () => void;
  onOpenDemoQrMenu: (restaurantId: string, tableId: string, token: string) => void;
  onOpenPickupOrder?: (restaurantId: string) => void;
}

export const PublicRestaurantProfile: React.FC<PublicRestaurantProfileProps> = ({
  slug,
  currentUserUid,
  onBackExplore,
  onBackHome,
  onOpenDemoQrMenu,
  onOpenPickupOrder,
}) => {
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [reviews, setReviews] = useState<CustomerReview[]>([]);

  const [menuSearch, setMenuSearch] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [showAllHours, setShowAllHours] = useState(false);
  const [qrEntryOpen, setQrEntryOpen] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  // Review form state
  const [reviewerName, setReviewerName] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSuccess, setReviewSuccess] = useState<string | null>(null);

  // Report modal state
  const [reportTarget, setReportTarget] = useState<{
    reportType: 'listing' | 'review';
    reviewId?: string;
    label: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState('Inaccurate restaurant info');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSent, setReportSent] = useState(false);

  const visitTrackedRef = useRef<string>('');
  const menuViewTrackedRef = useRef<string>('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setProfile(null);

    const demoMatch = DEMO_DISCOVERY_PROFILES.find(
      (p) => p.slug === slug || p.id === slug
    );
    if (demoMatch) {
      setProfile(demoMatch);
      setMenuItems(DEMO_DISCOVERY_MENUS[demoMatch.id] || []);
      setCategories(DEMO_CATEGORIES);
      setReviews(DEMO_REVIEWS_BY_RESTAURANT[demoMatch.id] || []);
      setLoading(false);
      return;
    }

    fetchPublicProfileBySlug(slug)
      .then(async (found) => {
        if (!found) {
          found = await fetchPublicProfileById(slug).catch(() => null);
        }
        if (!active) return;
        setProfile(found);
        if (found) {
          const menuData = await fetchPublicMenuAndCategories(found.restaurantId);
          if (!active) return;
          setCategories(menuData.categories);
          setMenuItems(menuData.items);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (!profile || profile.isDemo) return;
    return subscribeProfileReviews(profile.restaurantId, setReviews);
  }, [profile]);

  // SEO metadata & JSON-LD structured data
  useEffect(() => {
    if (!profile) return;
    const canonicalPath = `/restaurant/${profile.slug}`;
    const isPublicIndexable =
      profile.published && profile.moderationStatus === 'approved';
    applyPageSeo({
      title: `${profile.name} (${profile.locality || profile.city}) · Menu, Reviews & Table QR | Ordzo`,
      description:
        profile.tagline ||
        profile.description ||
        `Explore menu, opening hours, directions and table QR ordering for ${profile.name}.`,
      canonicalPath,
      robots: isPublicIndexable ? 'index, follow' : 'noindex, nofollow',
      ogImage: profile.coverImageUrl,
      schemaJson: buildRestaurantJsonLd(profile, canonicalPath),
    });
  }, [profile]);

  // Track profile visit & menu view once
  useEffect(() => {
    if (!profile || profile.isDemo) return;
    if (visitTrackedRef.current !== profile.id) {
      visitTrackedRef.current = profile.id;
      trackDiscoveryMetric(profile.id, 'profileVisits');
    }
    if (menuItems.length > 0 && menuViewTrackedRef.current !== profile.id) {
      menuViewTrackedRef.current = profile.id;
      trackDiscoveryMetric(profile.id, 'menuViews');
    }
  }, [profile, menuItems.length]);

  const filteredMenu = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    return menuItems.filter((it) => {
      if (selectedCategory !== 'all' && it.categoryId !== selectedCategory) return false;
      if (vegOnly && !it.isVeg) return false;
      if (q && !it.name.toLowerCase().includes(q) && !it.description.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [menuItems, selectedCategory, vegOnly, menuSearch]);

  const isOwnListing = Boolean(currentUserUid && profile?.ownerId === currentUserUid);

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || submittingReview || isOwnListing) return;
    if (comment.trim().length < 5) {
      setReviewError('Please write at least 5 characters about your dining experience.');
      return;
    }
    setReviewError(null);
    setReviewSuccess(null);
    setSubmittingReview(true);
    try {
      const created = await submitVerifiedReview({
        profile,
        reviewerName: reviewerName.trim() || 'Guest Diner',
        rating,
        comment,
        orderNumber,
      });
      if (profile.isDemo) {
        setReviews((prev) => [created, ...prev]);
        setProfile((prev) => {
          if (!prev) return prev;
          const nextCount = prev.reviewCount + 1;
          const nextAvg = Number(
            (((prev.ratingAvg * prev.reviewCount) + created.rating) / nextCount).toFixed(2)
          );
          return { ...prev, reviewCount: nextCount, ratingAvg: nextAvg };
        });
      }
      setReviewerName('');
      setComment('');
      setOrderNumber('');
      setRating(5);
      setReviewSuccess(
        created.isVerifiedVisit
          ? 'Review published with Verified Diner Visit badge!'
          : 'Thank you! Your review is now live.'
      );
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Unable to submit review.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !reportTarget) return;
    await reportReviewOrListing({
      restaurantId: profile.restaurantId,
      restaurantName: profile.name,
      reportType: reportTarget.reportType,
      reviewId: reportTarget.reviewId,
      reason: reportReason,
      details: reportDetails,
    });
    setReportSent(true);
    setTimeout(() => {
      setReportTarget(null);
      setReportSent(false);
      setReportDetails('');
    }, 1500);
  };

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/restaurant/${profile?.slug || slug}`;
    try {
      if (navigator.share && profile) {
        await navigator.share({ title: profile.name, url: shareUrl });
        return;
      }
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] p-4 sm:p-8 max-w-6xl mx-auto space-y-4">
        <div className="h-64 bg-[#FFFDF9] border border-[#E7E2D8] rounded-2xl animate-pulse" />
        <div className="h-40 bg-[#FFFDF9] border border-[#E7E2D8] rounded-2xl animate-pulse" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-[#FFFDF9] border border-[#E7E2D8] rounded-2xl p-8 text-center space-y-4">
          <Store className="w-10 h-10 text-stone-300 mx-auto" />
          <h1 className="font-display text-xl font-bold text-[#1C1917]">
            Restaurant Profile Not Found
          </h1>
          <p className="text-sm text-zinc-600">
            This restaurant listing may be hidden or pending verification.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={onBackExplore}
              className="px-4 py-2 rounded-lg bg-[#FACC15] text-[#18181B] text-xs font-semibold hover:bg-[#EAB308] cursor-pointer"
            >
              Browse Explore Directory
            </button>
            <button
              type="button"
              onClick={onBackHome}
              className="px-4 py-2 rounded-lg border border-zinc-200 text-xs font-semibold text-zinc-700 cursor-pointer"
            >
              Ordzo Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  const liveStatus = getLiveOpenStatus(profile.openingHours);
  const directionsUrl = buildDirectionsUrl(profile);
  const safePhone = sanitizePhoneNumber(profile.contactPhone);
  const cleanWa = (profile.whatsappNumber || profile.contactPhone || '').replace(/[^0-9]/g, '');
  const whatsappHref = cleanWa
    ? `https://wa.me/${cleanWa.length === 10 ? `91${cleanWa}` : cleanWa}`
    : '';
  const gallery = [
    ...(profile.coverImageUrl ? [profile.coverImageUrl] : []),
    ...(profile.galleryImages || []),
  ].filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#FAF8F5] text-[#1C1917] pb-16">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-[#FFFDF9]/95 backdrop-blur-md border-b border-[#E7E2D8]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBackExplore}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E7E2D8] text-xs font-semibold text-[#1C1917] hover:bg-[#FAF8F5] cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Explore
            </button>
            <span className="font-display text-sm sm:text-base font-bold truncate">
              {profile.name}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E7E2D8] bg-[#FFFDF9] text-xs font-semibold text-stone-700 hover:bg-[#FAF8F5] cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 text-[#B45309]" />
              {copiedShare ? 'Link Copied' : 'Share'}
            </button>
            {onOpenPickupOrder && (
              <button
                type="button"
                onClick={() => onOpenPickupOrder(profile.restaurantId)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1C1917] text-white text-xs font-semibold hover:bg-stone-800 cursor-pointer"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-[#FACC15]" />
                <span className="hidden sm:inline">Pack &amp; Pickup</span>
                <span className="sm:hidden">Pickup</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (profile.id === 'demo_sandbox') {
                  onOpenDemoQrMenu('demo_sandbox', 'tbl_1', 'ordzo_t1_98f2a1');
                } else {
                  setQrEntryOpen(true);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FACC15] text-[#1C1917] text-xs font-semibold hover:bg-[#EAB308] cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Order via Table QR</span>
              <span className="sm:hidden">Table QR</span>
            </button>
          </div>
        </div>
      </header>

      {/* Owner Preview Notice if unpublished or pending */}
      {(!profile.published || profile.moderationStatus !== 'approved') && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-center text-xs font-semibold text-amber-900">
          Owner Preview Mode · Status: {profile.moderationStatus} ·{' '}
          {profile.published ? 'Published' : 'Hidden from public directory'}
        </div>
      )}

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 space-y-8">
        {/* Hero Cover & Core Business Header */}
        <section className="bg-[#FFFDF9] border border-[#E7E2D8] rounded-2xl overflow-hidden">
          <div className="aspect-[16/7] sm:aspect-[21/7] bg-zinc-200 relative overflow-hidden">
            <DishImage
              src={profile.coverImageUrl || profile.galleryImages?.[0] || ''}
              alt={`${profile.name} dining space`}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
            <div className="absolute bottom-4 left-4 right-4 sm:bottom-6 sm:left-6 sm:right-6 flex flex-wrap items-end justify-between gap-4">
              <div className="flex items-end gap-3.5 min-w-0">
                {profile.logoUrl && (
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border-2 border-white bg-white overflow-hidden shrink-0 shadow-md">
                    <DishImage
                      src={profile.logoUrl}
                      alt={`${profile.name} logo`}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className="min-w-0 text-white">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                        liveStatus.isOpen
                          ? 'bg-emerald-600 text-white'
                          : 'bg-zinc-800 text-zinc-200'
                      }`}
                    >
                      {liveStatus.label} · {liveStatus.detail}
                    </span>
                    {profile.isSponsored && (
                      <span className="px-2 py-0.5 rounded bg-[#FACC15] text-[#18181B] text-[10px] font-bold uppercase">
                        Sponsored
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <h1 className="font-display text-2xl sm:text-3xl font-bold truncate">
                      {profile.name}
                    </h1>
                    {profile.isVerified && (
                      <BadgeCheck
                        className="w-5 h-5 text-[#FACC15] shrink-0"
                        aria-label="Verified by Ordzo"
                      />
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-zinc-200 truncate">
                    {(profile.cuisines || []).join(' · ')} · {profile.locality}, {profile.city}
                  </p>
                </div>
              </div>

              <div className="bg-white/95 text-[#18181B] rounded-xl px-3.5 py-2 flex items-center gap-2.5 shrink-0">
                {profile.reviewCount > 0 ? (
                  <>
                    <Star className="w-4 h-4 text-[#F59E0B] fill-[#F59E0B]" />
                    <div className="tabular-nums">
                      <span className="font-display text-base font-bold">
                        {profile.ratingAvg.toFixed(1)}
                      </span>
                      <span className="text-xs text-zinc-500 ml-1">
                        ({profile.reviewCount} {profile.reviewCount === 1 ? 'review' : 'reviews'})
                      </span>
                    </div>
                  </>
                ) : (
                  <span className="text-xs font-semibold text-zinc-700">New · No reviews yet</span>
                )}
              </div>
            </div>
          </div>

          {/* Action Bar & Quick Summary */}
          <div className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="max-w-2xl space-y-1.5">
                {profile.tagline && (
                  <p className="font-display text-base font-semibold text-[#18181B]">
                    {profile.tagline}
                  </p>
                )}
                {profile.description && (
                  <p className="text-sm text-zinc-600 leading-relaxed">{profile.description}</p>
                )}
              </div>

              <div className="text-left sm:text-right shrink-0">
                <div className="font-mono text-sm font-bold text-[#18181B] tabular-nums">
                  {profile.priceRange} · Approx ₹{profile.approxCostForTwo} for two
                </div>
                <div className="text-xs text-zinc-500 mt-0.5">{profile.categoryTag}</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-zinc-100">
              {safePhone && (
                <a
                  href={`tel:${safePhone}`}
                  onClick={() => trackDiscoveryMetric(profile.id, 'contactClicks')}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#18181B] text-white text-xs font-semibold hover:bg-zinc-800"
                >
                  <Phone className="w-3.5 h-3.5 text-[#FACC15]" />
                  Call {profile.contactPhone}
                </a>
              )}
              {whatsappHref && (
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackDiscoveryMetric(profile.id, 'contactClicks')}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-zinc-200 bg-white text-[#18181B] text-xs font-semibold hover:bg-zinc-50"
                >
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                  WhatsApp
                </a>
              )}
              <a
                href={directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackDiscoveryMetric(profile.id, 'directionClicks')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-zinc-200 bg-white text-[#18181B] text-xs font-semibold hover:bg-zinc-50"
              >
                <Navigation className="w-3.5 h-3.5 text-[#B45309]" />
                Get Directions
                <ExternalLink className="w-3 h-3 text-zinc-400" />
              </a>
              {onOpenPickupOrder && (
                <button
                  type="button"
                  onClick={() => onOpenPickupOrder(profile.restaurantId)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#FACC15] text-[#1C1917] text-xs font-semibold hover:bg-[#EAB308] cursor-pointer"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  Order &amp; Pay for Pickup
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (profile.id === 'demo_sandbox') {
                    onOpenDemoQrMenu('demo_sandbox', 'tbl_1', 'ordzo_t1_98f2a1');
                  } else {
                    setQrEntryOpen(true);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#E7E2D8] bg-[#FFFDF9] text-[#1C1917] text-xs font-semibold hover:bg-[#FAF8F5] cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5 text-[#B45309]" />
                {profile.id === 'demo_sandbox' ? 'Try Live Table QR Ordering' : 'Table QR Ordering'}
              </button>
              <button
                type="button"
                onClick={() =>
                  setReportTarget({
                    reportType: 'listing',
                    label: `Report ${profile.name}`,
                  })
                }
                className="ml-auto inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-red-600 cursor-pointer"
              >
                <Flag className="w-3.5 h-3.5" />
                Report Listing
              </button>
            </div>
          </div>
        </section>

        {/* Active Offers */}
        {profile.offers && profile.offers.length > 0 && (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {profile.offers.map((offer) => (
              <div
                key={offer.id}
                className="bg-amber-50/80 border border-amber-200 rounded-2xl p-4 sm:p-5 flex items-start gap-3"
              >
                <div className="w-9 h-9 rounded-xl bg-[#FACC15] text-[#18181B] flex items-center justify-center shrink-0">
                  <Tag className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-sm font-bold text-[#18181B]">
                      {offer.title}
                    </h2>
                    {offer.code && (
                      <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-white border border-amber-300 text-[#B45309]">
                        {offer.code}
                      </span>
                    )}
                  </div>
                  {offer.description && (
                    <p className="text-xs text-zinc-700 mt-1">{offer.description}</p>
                  )}
                </div>
              </div>
            ))}
          </section>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 8 Cols: Complete Digital Menu + Gallery + Reviews */}
          <div className="lg:col-span-8 space-y-8 min-w-0">
            {/* Digital Menu */}
            <section className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#18181B] flex items-center gap-2">
                    <UtensilsCrossed className="w-5 h-5 text-[#B45309]" />
                    Complete Digital Menu
                  </h2>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    {menuItems.length} dishes · Scan the QR standee on your dining table to order live
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setVegOnly(!vegOnly)}
                  className={`px-3.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                    vegOnly
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                      : 'border-zinc-200 text-zinc-700'
                  }`}
                >
                  Veg Only
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={menuSearch}
                    onChange={(e) => setMenuSearch(e.target.value)}
                    placeholder="Search dishes on this menu..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-zinc-200 text-sm focus:outline-none focus:border-amber-500"
                  />
                </div>
                {categories.length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                    <button
                      type="button"
                      onClick={() => setSelectedCategory('all')}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
                        selectedCategory === 'all'
                          ? 'bg-[#18181B] text-white'
                          : 'bg-zinc-100 text-zinc-700'
                      }`}
                    >
                      All
                    </button>
                    {categories
                      .filter((c) => c.isActive)
                      .map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedCategory(c.id)}
                          className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
                            selectedCategory === c.id
                              ? 'bg-[#18181B] text-white'
                              : 'bg-zinc-100 text-zinc-700'
                          }`}
                        >
                          {c.name}
                        </button>
                      ))}
                  </div>
                )}
              </div>

              {filteredMenu.length === 0 ? (
                <div className="py-10 text-center text-sm text-zinc-500">
                  No menu dishes found matching your filter.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {filteredMenu.map((item) => (
                    <div
                      key={item.id}
                      className="border border-zinc-200 rounded-xl p-3 flex items-center gap-3 bg-[#FAFAFA]"
                    >
                      <DishImage
                        src={item.imageUrl}
                        alt={item.name}
                        className="w-20 h-20 rounded-lg object-cover shrink-0 bg-zinc-200"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                          <span
                            className={`inline-block w-2.5 h-2.5 rounded-xs ${
                              item.isVeg ? 'bg-emerald-600' : 'bg-red-600'
                            }`}
                          />
                          <span>{item.isVeg ? 'Veg' : 'Non-Veg'}</span>
                          {!item.isAvailable && (
                            <span className="ml-auto font-semibold text-red-600">Sold Out</span>
                          )}
                        </div>
                        <h3 className="font-display text-sm font-bold text-[#18181B] truncate mt-0.5">
                          {item.name}
                        </h3>
                        <p className="text-xs text-zinc-600 line-clamp-2 mt-0.5">
                          {item.description}
                        </p>
                        <div className="font-mono text-sm font-bold text-[#18181B] mt-1.5 tabular-nums">
                          ₹{item.price}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Food & Ambience Gallery */}
            {gallery.length > 0 && (
              <section className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 space-y-4">
                <h2 className="font-display text-lg font-bold text-[#18181B]">
                  Ambience &amp; Food Gallery
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {gallery.map((img, idx) => (
                    <div
                      key={`${img.slice(0, 32)}-${idx}`}
                      className="aspect-[4/3] rounded-xl overflow-hidden bg-zinc-100 border border-zinc-200"
                    >
                      <DishImage
                        src={img}
                        alt={`${profile.name} gallery ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Customer Ratings & Reviews */}
            <section className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#18181B]">
                    Diner Ratings &amp; Reviews
                  </h2>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    {profile.reviewCount > 0
                      ? `${profile.ratingAvg.toFixed(1)} average from ${profile.reviewCount} ${
                          profile.reviewCount === 1 ? 'review' : 'reviews'
                        }`
                      : 'No reviews yet — share your dining experience below'}
                  </p>
                </div>
              </div>

              {/* Write Review Form */}
              {isOwnListing ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  You are viewing your own restaurant listing. Owners cannot post customer reviews
                  on their own profile, but you can reply to guest reviews from your Owner
                  Dashboard.
                </div>
              ) : (
                <form
                  onSubmit={handleSubmitReview}
                  className="p-4 sm:p-5 rounded-xl border border-zinc-200 bg-[#FAFAFA] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-[#18181B]">
                      Leave a Review
                    </span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRating(star)}
                          aria-label={`Rate ${star} stars`}
                          className="p-1 cursor-pointer"
                        >
                          <Star
                            className={`w-5 h-5 ${
                              star <= rating
                                ? 'text-[#F59E0B] fill-[#F59E0B]'
                                : 'text-zinc-300'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      maxLength={60}
                      value={reviewerName}
                      onChange={(e) => setReviewerName(e.target.value)}
                      placeholder="Your Name"
                      required
                      className="px-3 py-2 rounded-lg border border-zinc-200 bg-white text-sm focus:outline-none focus:border-amber-500"
                    />
                    <input
                      type="text"
                      maxLength={24}
                      value={orderNumber}
                      onChange={(e) => setOrderNumber(e.target.value)}
                      placeholder="Ordzo Order # (Optional, e.g. ORD-1042)"
                      className="px-3 py-2 rounded-lg border border-zinc-200 bg-white text-sm font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <textarea
                    rows={3}
                    maxLength={600}
                    required
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="How were the dishes, service speed, and dining atmosphere?"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 bg-white text-sm focus:outline-none focus:border-amber-500"
                  />

                  {reviewError && <p className="text-xs text-red-600">{reviewError}</p>}
                  {reviewSuccess && (
                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{reviewSuccess}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submittingReview}
                    className="px-4 py-2 rounded-lg bg-[#FACC15] text-[#18181B] text-xs font-semibold hover:bg-[#EAB308] disabled:opacity-50 cursor-pointer"
                  >
                    {submittingReview ? 'Verifying & Posting...' : 'Post Review'}
                  </button>
                </form>
              )}

              {/* Reviews List */}
              <div className="divide-y divide-zinc-100">
                {reviews.length === 0 ? (
                  <p className="py-6 text-center text-sm text-zinc-500">
                    No published reviews yet.
                  </p>
                ) : (
                  reviews.map((rev) => (
                    <div key={rev.id} className="py-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-display text-sm font-bold text-[#18181B]">
                            {rev.reviewerName}
                          </span>
                          {rev.isVerifiedVisit && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-[11px] font-semibold text-[#B45309]">
                              <BadgeCheck className="w-3 h-3" />
                              Verified Diner Visit
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="inline-flex items-center gap-0.5 text-xs font-bold text-[#18181B]">
                            <Star className="w-3.5 h-3.5 text-[#F59E0B] fill-[#F59E0B]" />
                            {rev.rating}.0
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setReportTarget({
                                reportType: 'review',
                                reviewId: rev.id,
                                label: `Report review by ${rev.reviewerName}`,
                              })
                            }
                            className="text-[11px] text-zinc-400 hover:text-red-600 cursor-pointer"
                          >
                            Report
                          </button>
                        </div>
                      </div>
                      <p className="text-sm text-zinc-700 leading-relaxed">{rev.comment}</p>
                      {rev.ownerReply && (
                        <div className="ml-3 pl-3 border-l-2 border-amber-400 bg-amber-50/50 rounded-r-lg p-2.5 text-xs text-zinc-700">
                          <span className="font-semibold text-[#18181B]">Owner Response: </span>
                          {rev.ownerReply}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>

          {/* Right 4 Cols: Location, Hours, Facilities */}
          <aside className="lg:col-span-4 space-y-5">
            {/* Address & Map */}
            <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-3">
              <h2 className="font-display text-base font-bold text-[#18181B] flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#B45309]" />
                Address &amp; Location
              </h2>
              <p className="text-sm text-zinc-600 leading-relaxed">
                {profile.address || `${profile.locality}, ${profile.city}`}
              </p>
              {profile.latitude !== null && profile.longitude !== null && (
                <div className="rounded-xl border border-zinc-200 bg-[#FAFAFA] p-3 text-xs text-zinc-500 flex items-center justify-between">
                  <span className="font-mono tabular-nums">
                    {profile.latitude.toFixed(4)}, {profile.longitude.toFixed(4)}
                  </span>
                  <span className="text-[#B45309] font-semibold">Pinned Location</span>
                </div>
              )}
              <a
                href={directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackDiscoveryMetric(profile.id, 'directionClicks')}
                className="w-full py-2.5 px-4 rounded-xl bg-[#18181B] text-white text-xs font-semibold hover:bg-zinc-800 inline-flex items-center justify-center gap-2"
              >
                <Navigation className="w-3.5 h-3.5 text-[#FACC15]" />
                Open in Google Maps
              </a>
            </div>

            {/* Opening Hours */}
            <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-[#18181B] flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#B45309]" />
                  Opening Hours
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAllHours(!showAllHours)}
                  className="text-xs font-semibold text-[#B45309] cursor-pointer"
                >
                  {showAllHours ? 'Hide' : 'Full Week'}
                </button>
              </div>
              <div className="text-xs font-semibold text-zinc-700">
                {liveStatus.label} · {liveStatus.detail}
              </div>
              {showAllHours && (
                <div className="divide-y divide-zinc-100 pt-2">
                  {(profile.openingHours || []).map((slot) => (
                    <div key={slot.day} className="py-1.5 flex justify-between text-xs">
                      <span className="text-zinc-600">{slot.label}</span>
                      <span className="font-mono font-medium text-[#18181B]">
                        {slot.closed ? 'Closed' : `${slot.open} – ${slot.close}`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Facilities */}
            {profile.facilities && profile.facilities.length > 0 && (
              <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-3">
                <h2 className="font-display text-base font-bold text-[#18181B] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#B45309]" />
                  Facilities &amp; Dining Info
                </h2>
                <div className="flex flex-wrap gap-2">
                  {profile.facilities.map((fac) => (
                    <span
                      key={fac}
                      className="px-2.5 py-1 rounded-lg bg-zinc-100 text-xs font-medium text-zinc-700"
                    >
                      {fac}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      </main>

      {/* QR Table Entry Info Modal (for live outlets) */}
      {qrEntryOpen && (
        <div className="fixed inset-0 z-50 bg-zinc-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-zinc-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#18181B]">
                Order from Your Table
              </h3>
              <button
                type="button"
                onClick={() => setQrEntryOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-zinc-600 leading-relaxed">
              To protect {profile.name}’s kitchen from remote or prank tickets, live table orders
              are unlocked by scanning the unique Ordzo QR standee placed on your dining table.
            </p>
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Already seated at {profile.name}? Point your phone camera at the table QR code to
              start your shared group basket instantly.
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setQrEntryOpen(false)}
                className="px-4 py-2 rounded-lg border border-zinc-200 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setQrEntryOpen(false);
                  onOpenDemoQrMenu('demo_sandbox', 'tbl_1', 'ordzo_t1_98f2a1');
                }}
                className="px-4 py-2 rounded-lg bg-[#FACC15] text-[#18181B] text-xs font-semibold hover:bg-[#EAB308] cursor-pointer"
              >
                Try Interactive Table QR Demo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Modal */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 bg-zinc-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitReport}
            className="bg-white border border-zinc-200 rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#18181B]">
                {reportTarget.label}
              </h3>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {reportSent ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                <p className="text-sm font-medium text-[#18181B]">
                  Report submitted to Ordzo moderation team.
                </p>
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Reason</label>
                  <select
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 text-sm"
                  >
                    <option value="Inaccurate restaurant info">Inaccurate restaurant info</option>
                    <option value="Spam or fake review">Spam or fake review</option>
                    <option value="Offensive or inappropriate content">
                      Offensive or inappropriate content
                    </option>
                    <option value="Permanently closed">Permanently closed</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">
                    Additional Details (Optional)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={400}
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setReportTarget(null)}
                    className="px-4 py-2 rounded-lg border border-zinc-200 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-[#18181B] text-white text-xs font-semibold cursor-pointer"
                  >
                    Submit Report
                  </button>
                </div>
              </>
            )}
          </form>
        </div>
      )}
    </div>
  );
};
