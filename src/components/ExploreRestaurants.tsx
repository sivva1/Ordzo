import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Clock,
  Compass,
  ExternalLink,
  Filter,
  MapPin,
  Navigation,
  Search,
  Sparkles,
  Star,
  Store,
  X,
} from 'lucide-react';
import { DEMO_DISCOVERY_PROFILES } from '../data/demoData';
import { fetchPublishedPublicProfiles, trackDiscoveryMetric } from '../lib/firestoreService';
import {
  buildDirectionsUrl,
  getLiveOpenStatus,
  haversineKm,
  RESTAURANT_CATEGORY_TAGS,
} from '../lib/openingHours';
import { BudgetTier, PublicProfile } from '../types';
import { DishImage } from './DishImage';

interface ExploreRestaurantsProps {
  onOpenProfile: (slug: string) => void;
  onBackHome: () => void;
  onOpenOwnerPortal: () => void;
}

type SortOption = 'featured' | 'highest_rated' | 'popular' | 'newest' | 'nearest';

export const ExploreRestaurants: React.FC<ExploreRestaurantsProps> = ({
  onOpenProfile,
  onBackHome,
  onOpenOwnerPortal,
}) => {
  const [liveProfiles, setLiveProfiles] = useState<PublicProfile[]>([]);
  const [showSampleShowcase, setShowSampleShowcase] = useState(false);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCity, setSelectedCity] = useState('All Cities');
  const [selectedLocality, setSelectedLocality] = useState('All Localities');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [openNowOnly, setOpenNowOnly] = useState(false);
  const [budgetFilter, setBudgetFilter] = useState<'all' | BudgetTier>('all');
  const [sortBy, setSortBy] = useState<SortOption>('featured');

  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [detectedCity, setDetectedCity] = useState<string>('');
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const impressionLoggedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchPublishedPublicProfiles()
      .then((list) => {
        if (active) setLiveProfiles(list);
      })
      .catch(() => {
        if (active) setLiveProfiles([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Show only real live Firestore restaurants by default; sample showcase can be previewed optionally
  const allProfiles = useMemo(() => {
    if (!showSampleShowcase) return liveProfiles;
    const map = new Map<string, PublicProfile>();
    liveProfiles.forEach((p) => map.set(p.id, p));
    DEMO_DISCOVERY_PROFILES.forEach((d) => {
      if (!map.has(d.id)) {
        map.set(d.id, d);
      }
    });
    return Array.from(map.values());
  }, [liveProfiles, showSampleShowcase]);

  const cities = useMemo(() => {
    const set = new Set<string>();
    allProfiles.forEach((p) => {
      if (p.city) set.add(p.city.trim());
    });
    return ['All Cities', ...Array.from(set).sort()];
  }, [allProfiles]);

  const localities = useMemo(() => {
    const set = new Set<string>();
    allProfiles.forEach((p) => {
      if (selectedCity !== 'All Cities' && p.city !== selectedCity) return;
      if (p.locality) set.add(p.locality.trim());
    });
    return ['All Localities', ...Array.from(set).sort()];
  }, [allProfiles, selectedCity]);

  const enrichedProfiles = useMemo(() => {
    return allProfiles.map((p) => {
      const liveStatus = getLiveOpenStatus(p.openingHours);
      const hasValidCoords =
        typeof p.latitude === 'number' &&
        Number.isFinite(p.latitude) &&
        typeof p.longitude === 'number' &&
        Number.isFinite(p.longitude);
      const distanceKm =
        userCoords && hasValidCoords
          ? haversineKm(userCoords.lat, userCoords.lng, p.latitude!, p.longitude!)
          : null;
      const sameDetectedCity =
        Boolean(detectedCity) &&
        p.city.trim().toLowerCase() === detectedCity.trim().toLowerCase();
      return { profile: p, liveStatus, distanceKm, sameDetectedCity };
    });
  }, [allProfiles, userCoords, detectedCity]);

  const filteredProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = enrichedProfiles.filter(({ profile, liveStatus }) => {
      if (selectedCity !== 'All Cities' && profile.city !== selectedCity) return false;
      if (selectedLocality !== 'All Localities' && profile.locality !== selectedLocality) {
        return false;
      }
      if (selectedCategory !== 'All' && profile.categoryTag !== selectedCategory) return false;
      if (openNowOnly && !liveStatus.isOpen) return false;
      if (budgetFilter !== 'all' && profile.priceRange !== budgetFilter) return false;
      if (q) {
        const hay = [
          profile.name,
          profile.tagline,
          profile.city,
          profile.locality,
          profile.categoryTag,
          ...(profile.cuisines || []),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'nearest') {
        if (a.sameDetectedCity !== b.sameDetectedCity && a.distanceKm === null && b.distanceKm === null) {
          return a.sameDetectedCity ? -1 : 1;
        }
        const da = a.distanceKm ?? (a.sameDetectedCity ? 50000 : 99999);
        const db = b.distanceKm ?? (b.sameDetectedCity ? 50000 : 99999);
        return da - db;
      }
      if (sortBy === 'highest_rated') {
        if (b.profile.ratingAvg !== a.profile.ratingAvg) {
          return b.profile.ratingAvg - a.profile.ratingAvg;
        }
        return b.profile.reviewCount - a.profile.reviewCount;
      }
      if (sortBy === 'popular') {
        const scoreA = (a.profile.metrics?.profileVisits || 0) + a.profile.reviewCount * 10;
        const scoreB = (b.profile.metrics?.profileVisits || 0) + b.profile.reviewCount * 10;
        return scoreB - scoreA;
      }
      if (sortBy === 'newest') {
        return (b.profile.createdAtMs || 0) - (a.profile.createdAtMs || 0);
      }
      // Featured default: Sponsored/Featured first, then verified & rating
      const featA = (a.profile.isSponsored ? 2 : 0) + (a.profile.isFeatured ? 1 : 0);
      const featB = (b.profile.isSponsored ? 2 : 0) + (b.profile.isFeatured ? 1 : 0);
      if (featB !== featA) return featB - featA;
      return (b.profile.ratingAvg || 0) - (a.profile.ratingAvg || 0);
    });

    return list;
  }, [
    enrichedProfiles,
    searchQuery,
    selectedCity,
    selectedLocality,
    selectedCategory,
    openNowOnly,
    budgetFilter,
    sortBy,
  ]);

  // Track discovery card impressions once per visible live Firestore listing
  useEffect(() => {
    filteredProfiles.forEach(({ profile }) => {
      if (!profile.isDemo && !impressionLoggedRef.current.has(profile.id)) {
        impressionLoggedRef.current.add(profile.id);
        trackDiscoveryMetric(profile.id, 'impressions');
      }
    });
  }, [filteredProfiles]);

  const sponsoredMatch = useMemo(
    () => filteredProfiles.find((item) => item.profile.isSponsored) || null,
    [filteredProfiles]
  );

  const tryApproxIpLocation = async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/location/approx');
      const data = (await res.json()) as {
        ok?: boolean;
        city?: string;
        lat?: number;
        lng?: number;
      };
      if (data.ok && typeof data.lat === 'number' && typeof data.lng === 'number') {
        setUserCoords({ lat: data.lat, lng: data.lng });
        if (data.city) setDetectedCity(data.city);
        setSortBy('nearest');
        return true;
      }
    } catch {
      // fall through
    }
    return false;
  };

  const handleRequestLocation = async () => {
    setLocationError(null);
    setLocating(true);

    if (!navigator.geolocation) {
      const ok = await tryApproxIpLocation();
      if (!ok) {
        setLocationError('Location lookup is unavailable here. Choose your city from the dropdown.');
      }
      setLocating(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserCoords(coords);
        setSortBy('nearest');
        try {
          const rev = await fetch(
            `/api/location/reverse?lat=${encodeURIComponent(coords.lat)}&lng=${encodeURIComponent(coords.lng)}`
          );
          const geo = (await rev.json()) as { ok?: boolean; city?: string };
          if (geo.ok && geo.city) {
            setDetectedCity(geo.city);
          }
        } catch {
          // non-blocking
        }
        setLocating(false);
      },
      async () => {
        const ok = await tryApproxIpLocation();
        if (!ok) {
          setLocationError('GPS permission declined. Select your city manually in the dropdown.');
        }
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 120000 }
    );
  };

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedCity('All Cities');
    setSelectedLocality('All Localities');
    setSelectedCategory('All');
    setOpenNowOnly(false);
    setBudgetFilter('all');
    setSortBy('featured');
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#FAF8F5] text-[#1C1917]">
      {/* Top Navigation */}
      <header className="sticky top-0 z-40 bg-[#FFFDF9]/95 backdrop-blur-md border-b border-[#E7E2D8]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackHome}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 hover:bg-zinc-50 hover:text-[#18181B] cursor-pointer shrink-0"
              aria-label="Back to Ordzo home"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="font-display text-lg font-extrabold tracking-tight text-[#18181B] truncate">
                Ordzo Explore
              </div>
              <div className="text-[11px] text-zinc-500 truncate">
                Discover local restaurants, cafes &amp; live QR menus
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenOwnerPortal}
            className="px-3.5 sm:px-4 py-2 rounded-lg bg-[#FACC15] text-[#18181B] text-xs sm:text-sm font-semibold hover:bg-[#EAB308] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            List Your Restaurant
          </button>
        </div>
      </header>

      {/* Search & Location Hero */}
      <section className="bg-white border-b border-zinc-200 py-8 sm:py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#B45309] mb-2">
              Local Dining Discovery
            </p>
            <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#18181B]">
              Find top restaurants, cafes, and street food spots near you.
            </h1>
            <p className="text-sm sm:text-base text-zinc-600 mt-2">
              Browse verified opening hours, complete digital menus, diner reviews, and direct table
              QR ordering with zero middlemen.
            </p>
          </div>

          {/* Primary Search & Location Controls */}
          <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-5 relative">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search restaurant, biryani, dosa, chaat, locality..."
                className="w-full h-11 pl-10 pr-4 rounded-xl border border-zinc-200 bg-[#FAFAFA] text-sm text-[#18181B] focus:outline-none focus:bg-white focus:border-amber-500"
              />
            </div>

            <div className="lg:col-span-2">
              <select
                value={selectedCity}
                onChange={(e) => {
                  setSelectedCity(e.target.value);
                  setSelectedLocality('All Localities');
                }}
                aria-label="Filter by city"
                className="w-full h-11 px-3 rounded-xl border border-zinc-200 bg-white text-sm text-[#18181B] focus:outline-none focus:border-amber-500"
              >
                {cities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={selectedLocality}
                onChange={(e) => setSelectedLocality(e.target.value)}
                aria-label="Filter by locality"
                className="w-full h-11 px-3 rounded-xl border border-zinc-200 bg-white text-sm text-[#18181B] focus:outline-none focus:border-amber-500"
              >
                {localities.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-3 flex items-center gap-2">
              {userCoords ? (
                <button
                  type="button"
                  onClick={() => {
                    setUserCoords(null);
                    setDetectedCity('');
                    if (sortBy === 'nearest') setSortBy('featured');
                  }}
                  className="flex-1 h-11 px-3.5 rounded-xl border border-amber-300 bg-amber-50 text-[#B45309] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Compass className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {detectedCity ? `Near ${detectedCity}` : 'Near Me Active'}
                  </span>
                  <X className="w-3.5 h-3.5 ml-1 shrink-0" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={locating}
                  onClick={handleRequestLocation}
                  className="flex-1 h-11 px-3.5 rounded-xl border border-[#E2DCD0] bg-white text-[#1C1917] text-xs font-semibold hover:bg-[#F4F1EA] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Compass className="w-4 h-4 text-[#B45309] shrink-0" />
                  {locating ? 'Locating...' : 'Use My Location'}
                </button>
              )}
            </div>
          </div>

          {locationError && (
            <p className="mt-2 text-xs text-amber-800">{locationError}</p>
          )}

          {/* Filter Strip: Categories, Open Now, Budget, Sort */}
          <div className="mt-5 flex flex-col gap-3">
            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
              <button
                type="button"
                onClick={() => setSelectedCategory('All')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  selectedCategory === 'All'
                    ? 'bg-[#18181B] text-white'
                    : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                }`}
              >
                All Dining
              </button>
              {RESTAURANT_CATEGORY_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedCategory(tag)}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    selectedCategory === tag
                      ? 'bg-[#18181B] text-white'
                      : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOpenNowOnly(!openNowOnly)}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    openNowOnly
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  Open Now
                </button>

                <div className="inline-flex items-center p-1 rounded-lg border border-zinc-200 bg-white">
                  {(['all', '₹', '₹₹', '₹₹₹'] as const).map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => setBudgetFilter(tier)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                        budgetFilter === tier
                          ? 'bg-[#FACC15] text-[#18181B]'
                          : 'text-zinc-600 hover:text-[#18181B]'
                      }`}
                    >
                      {tier === 'all' ? 'Any Budget' : tier}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Filter className="w-3.5 h-3.5 text-zinc-500" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  aria-label="Sort restaurants"
                  className="h-9 px-3 rounded-lg border border-zinc-200 bg-white text-xs font-semibold text-[#18181B] focus:outline-none focus:border-amber-500"
                >
                  <option value="featured">Featured &amp; Recommended</option>
                  <option value="highest_rated">Highest Rated</option>
                  <option value="popular">Popular Places</option>
                  <option value="newest">Recently Added</option>
                  {userCoords && <option value="nearest">Nearest to Me</option>}
                </select>
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Explicitly Labeled Sponsored Highlight */}
        {sponsoredMatch && (
          <section className="rounded-2xl bg-[#18181B] text-white border border-zinc-800 overflow-hidden">
            <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
              <div className="lg:col-span-5 aspect-video lg:aspect-auto bg-zinc-900 overflow-hidden">
                <DishImage
                  src={sponsoredMatch.profile.coverImageUrl}
                  alt={sponsoredMatch.profile.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="lg:col-span-7 p-5 sm:p-7 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <span className="px-2 py-0.5 rounded bg-[#FACC15] text-[#18181B] text-[11px] font-bold uppercase tracking-wide">
                      Sponsored
                    </span>
                    <span className="text-xs text-amber-300 font-medium">
                      {sponsoredMatch.profile.sponsoredBannerText ||
                        `${sponsoredMatch.profile.locality}, ${sponsoredMatch.profile.city}`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                      {sponsoredMatch.profile.name}
                    </h2>
                    {sponsoredMatch.profile.isVerified && (
                      <BadgeCheck
                        className="w-5 h-5 text-[#FACC15] shrink-0"
                        aria-label="Verified restaurant"
                      />
                    )}
                  </div>
                  <p className="text-sm text-zinc-300 mt-1.5 line-clamp-2">
                    {sponsoredMatch.profile.tagline || sponsoredMatch.profile.description}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-800">
                  <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-300">
                    {sponsoredMatch.profile.reviewCount > 0 ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-white">
                        <Star className="w-3.5 h-3.5 text-[#FACC15] fill-[#FACC15]" />
                        {sponsoredMatch.profile.ratingAvg.toFixed(1)} ({sponsoredMatch.profile.reviewCount})
                      </span>
                    ) : (
                      <span>New Listing</span>
                    )}
                    <span>
                      {sponsoredMatch.profile.priceRange} · Approx ₹
                      {sponsoredMatch.profile.approxCostForTwo} for two
                    </span>
                    <span>
                      {sponsoredMatch.profile.locality}, {sponsoredMatch.profile.city}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenProfile(sponsoredMatch.profile.slug)}
                    className="px-4 py-2.5 rounded-xl bg-[#FACC15] text-[#18181B] text-xs font-semibold hover:bg-[#EAB308] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    View Profile &amp; Menu
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Directory Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#B45309]" />
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#18181B]">
              {loading
                ? 'Loading restaurants...'
                : `${filteredProfiles.length} ${
                    filteredProfiles.length === 1 ? 'Restaurant' : 'Restaurants'
                  } Found`}
            </h2>
          </div>

          {(searchQuery ||
            selectedCity !== 'All Cities' ||
            selectedLocality !== 'All Localities' ||
            selectedCategory !== 'All' ||
            openNowOnly ||
            budgetFilter !== 'all') && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-semibold text-[#B45309] hover:underline cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>

        {/* Listings Grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-80 bg-[#FFFDF9] border border-[#E7E2D8] rounded-2xl animate-pulse" />
            ))}
          </div>
        ) : filteredProfiles.length === 0 ? (
          <div className="bg-[#FFFDF9] border border-[#E7E2D8] rounded-2xl p-10 text-center space-y-3">
            <Store className="w-10 h-10 text-stone-300 mx-auto" />
            <h3 className="font-display text-lg font-bold text-[#1C1917]">
              {liveProfiles.length === 0 && !showSampleShowcase
                ? 'Restaurants in your area are onboarding now'
                : 'No restaurants match these filters'}
            </h3>
            <p className="text-sm text-stone-600 max-w-md mx-auto">
              {liveProfiles.length === 0 && !showSampleShowcase
                ? 'Launch directory is clean and ready for live restaurants. Register your outlet in 2 minutes or preview sample showcase listings.'
                : 'Try clearing your locality or budget filter to explore all dining spaces.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              {liveProfiles.length === 0 && !showSampleShowcase ? (
                <>
                  <button
                    type="button"
                    onClick={onOpenOwnerPortal}
                    className="px-4 py-2 rounded-lg bg-[#FACC15] text-[#1C1917] text-xs font-semibold hover:bg-[#EAB308] cursor-pointer"
                  >
                    List Your Restaurant (₹1/day)
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSampleShowcase(true)}
                    className="px-4 py-2 rounded-lg border border-[#E2DCD0] bg-white text-[#1C1917] text-xs font-semibold hover:bg-[#F4F1EA] cursor-pointer"
                  >
                    Preview Sample Profiles
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-4 py-2 rounded-lg bg-[#FACC15] text-[#1C1917] text-xs font-semibold hover:bg-[#EAB308] cursor-pointer"
                >
                  Show All Restaurants
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredProfiles.map(({ profile, liveStatus, distanceKm }) => {
              const directionsUrl = buildDirectionsUrl(profile);
              return (
                <article
                  key={profile.id}
                  className="bg-white border border-zinc-200 rounded-2xl overflow-hidden flex flex-col justify-between transition-transform duration-150 hover:-translate-y-0.5"
                >
                  <div>
                    <div
                      onClick={() => onOpenProfile(profile.slug)}
                      className="aspect-video bg-zinc-100 relative overflow-hidden cursor-pointer"
                    >
                      <DishImage
                        src={profile.coverImageUrl || profile.galleryImages?.[0] || ''}
                        alt={profile.name}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute top-3 left-3 flex items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold backdrop-blur-xs ${
                            liveStatus.isOpen
                              ? 'bg-emerald-950/85 text-emerald-100'
                              : 'bg-zinc-900/85 text-zinc-200'
                          }`}
                        >
                          {liveStatus.label}
                        </span>
                        {profile.isSponsored && (
                          <span className="px-2 py-0.5 rounded-md bg-[#FACC15] text-[#18181B] text-[10px] font-bold uppercase tracking-wide">
                            Sponsored
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="p-4 sm:p-5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h3
                              onClick={() => onOpenProfile(profile.slug)}
                              className="font-display text-lg font-bold text-[#18181B] truncate cursor-pointer hover:text-[#B45309]"
                            >
                              {profile.name}
                            </h3>
                            {profile.isVerified && (
                              <BadgeCheck
                                className="w-4 h-4 text-[#B45309] shrink-0"
                                aria-label="Verified listing"
                              />
                            )}
                          </div>
                          <p className="text-xs text-zinc-500 truncate mt-0.5">
                            {(profile.cuisines || []).slice(0, 3).join(' · ') || profile.categoryTag}
                          </p>
                        </div>

                        {profile.reviewCount > 0 ? (
                          <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-xs font-bold text-[#18181B] shrink-0 tabular-nums">
                            <Star className="w-3.5 h-3.5 text-[#F59E0B] fill-[#F59E0B]" />
                            <span>{profile.ratingAvg.toFixed(1)}</span>
                            <span className="text-zinc-500 font-normal">({profile.reviewCount})</span>
                          </div>
                        ) : (
                          <span className="px-2 py-1 rounded-lg bg-zinc-100 text-[11px] font-medium text-zinc-600 shrink-0">
                            New
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs text-zinc-600 pt-1">
                        <span className="inline-flex items-center gap-1 min-w-0 truncate">
                          <MapPin className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
                          <span className="truncate">
                            {profile.locality ? `${profile.locality}, ` : ''}
                            {profile.city}
                          </span>
                        </span>
                        {distanceKm !== null && (
                          <span className="font-mono text-[11px] font-semibold text-[#B45309] shrink-0 tabular-nums">
                            {distanceKm} km
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-xs text-zinc-500 pt-1">
                        <span className="font-mono font-semibold text-[#18181B] tabular-nums">
                          {profile.priceRange} · ₹{profile.approxCostForTwo} for two
                        </span>
                        <span className="truncate">{liveStatus.detail}</span>
                      </div>
                    </div>
                  </div>

                  <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-3 border-t border-zinc-100 flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(profile.slug)}
                      className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl bg-[#FACC15] text-[#18181B] text-xs font-semibold hover:bg-[#EAB308] transition-colors cursor-pointer"
                    >
                      View Profile
                    </button>
                    <a
                      href={directionsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => trackDiscoveryMetric(profile.id, 'directionClicks')}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl border border-zinc-200 bg-white text-xs font-semibold text-[#18181B] hover:bg-zinc-50 inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Navigation className="w-3.5 h-3.5 text-[#B45309]" />
                      Directions
                      <ExternalLink className="w-3 h-3 text-zinc-400" />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
};
