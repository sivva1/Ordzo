import React, { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  MapPin,
  MessageSquareReply,
  Plus,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import { STOREFRONT_IMAGES } from '../data/demoData';
import { replyToReview, slugify, upsertOwnerPublicProfile } from '../lib/firestoreService';
import {
  calculateProfileCompletion,
  DEFAULT_OPENING_HOURS,
  parseCoordinatesFromMapsUrl,
  RESTAURANT_CATEGORY_TAGS,
  STANDARD_FACILITIES,
} from '../lib/openingHours';
import {
  BudgetTier,
  CustomerReview,
  OpeningHourSlot,
  ProfileOffer,
  PublicProfile,
  Restaurant,
  RestaurantSettings,
} from '../types';

interface OwnerPublicProfileTabProps {
  restaurant: Restaurant;
  settings: RestaurantSettings | null;
  profile: PublicProfile | null;
  reviews: CustomerReview[];
  dark: boolean;
  onProfileSaved: (saved: PublicProfile) => void;
  onPreviewPublicProfile?: (slug: string) => void;
  onToast: (msg: string) => void;
  compressImageToDataUrl: (file: File) => Promise<string>;
}

const COVER_PRESETS = [
  { label: 'Courtyard', url: STOREFRONT_IMAGES.courtyard },
  { label: 'Tandoor Bistro', url: STOREFRONT_IMAGES.tandoor },
  { label: 'South Cafe', url: STOREFRONT_IMAGES.southCafe },
  { label: 'Street Chaat', url: STOREFRONT_IMAGES.streetChaat },
];

export const OwnerPublicProfileTab: React.FC<OwnerPublicProfileTabProps> = ({
  restaurant,
  settings,
  profile,
  reviews,
  dark,
  onProfileSaved,
  onPreviewPublicProfile,
  onToast,
  compressImageToDataUrl,
}) => {
  const [name, setName] = useState(profile?.name || restaurant.name);
  const [slug, setSlug] = useState(profile?.slug || restaurant.slug || slugify(restaurant.name));
  const [tagline, setTagline] = useState(profile?.tagline || restaurant.tagline || '');
  const [description, setDescription] = useState(
    profile?.description ||
      `${restaurant.name} serves freshly prepared ${restaurant.cuisine} in ${restaurant.city}. Scan table QR codes to order instantly without app downloads.`
  );
  const [logoUrl, setLogoUrl] = useState(profile?.logoUrl || '');
  const [coverImageUrl, setCoverImageUrl] = useState(
    profile?.coverImageUrl || STOREFRONT_IMAGES.courtyard
  );
  const [galleryImages, setGalleryImages] = useState<string[]>(profile?.galleryImages || []);
  const [galleryInput, setGalleryInput] = useState('');
  const [cuisinesText, setCuisinesText] = useState(
    profile?.cuisines?.length ? profile.cuisines.join(', ') : restaurant.cuisine
  );
  const [categoryTag, setCategoryTag] = useState(
    profile?.categoryTag || RESTAURANT_CATEGORY_TAGS[0]
  );
  const [city, setCity] = useState(profile?.city || restaurant.city);
  const [locality, setLocality] = useState(profile?.locality || '');
  const [address, setAddress] = useState(profile?.address || settings?.address || '');
  const [mapsUrl, setMapsUrl] = useState(profile?.mapsUrl || '');
  const [latitude, setLatitude] = useState(
    profile?.latitude !== null && profile?.latitude !== undefined ? String(profile.latitude) : ''
  );
  const [longitude, setLongitude] = useState(
    profile?.longitude !== null && profile?.longitude !== undefined ? String(profile.longitude) : ''
  );
  const [contactPhone, setContactPhone] = useState(profile?.contactPhone || settings?.phone || '');
  const [whatsappNumber, setWhatsappNumber] = useState(
    profile?.whatsappNumber || settings?.phone || ''
  );
  const [priceRange, setPriceRange] = useState<BudgetTier>(profile?.priceRange || '₹₹');
  const [approxCostForTwo, setApproxCostForTwo] = useState(
    String(profile?.approxCostForTwo || 550)
  );
  const [openingHours, setOpeningHours] = useState<OpeningHourSlot[]>(
    profile?.openingHours?.length === 7 ? profile.openingHours : DEFAULT_OPENING_HOURS
  );
  const [facilities, setFacilities] = useState<string[]>(
    profile?.facilities?.length ? profile.facilities : ['UPI & Card Accepted', 'Family Friendly']
  );
  const [offers, setOffers] = useState<ProfileOffer[]>(profile?.offers || []);
  const [newOffer, setNewOffer] = useState({ title: '', code: '', description: '' });
  const [published, setPublished] = useState(profile?.published ?? true);
  const [saving, setSaving] = useState(false);

  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyingId, setReplyingId] = useState<string | null>(null);

  useEffect(() => {
    setName(profile?.name || restaurant.name);
    setSlug(profile?.slug || restaurant.slug || slugify(restaurant.name));
    setTagline(profile?.tagline || restaurant.tagline || '');
    setDescription(
      profile?.description ||
        `${restaurant.name} serves freshly prepared ${restaurant.cuisine} in ${restaurant.city}.`
    );
    setLogoUrl(profile?.logoUrl || '');
    setCoverImageUrl(profile?.coverImageUrl || STOREFRONT_IMAGES.courtyard);
    setGalleryImages(profile?.galleryImages || []);
    setCuisinesText(profile?.cuisines?.length ? profile.cuisines.join(', ') : restaurant.cuisine);
    setCategoryTag(profile?.categoryTag || RESTAURANT_CATEGORY_TAGS[0]);
    setCity(profile?.city || restaurant.city);
    setLocality(profile?.locality || '');
    setAddress(profile?.address || settings?.address || '');
    setMapsUrl(profile?.mapsUrl || '');
    setLatitude(
      profile?.latitude !== null && profile?.latitude !== undefined ? String(profile.latitude) : ''
    );
    setLongitude(
      profile?.longitude !== null && profile?.longitude !== undefined ? String(profile.longitude) : ''
    );
    setContactPhone(profile?.contactPhone || settings?.phone || '');
    setWhatsappNumber(profile?.whatsappNumber || settings?.phone || '');
    setPriceRange(profile?.priceRange || '₹₹');
    setApproxCostForTwo(String(profile?.approxCostForTwo || 550));
    setOpeningHours(
      profile?.openingHours?.length === 7 ? profile.openingHours : DEFAULT_OPENING_HOURS
    );
    setFacilities(
      profile?.facilities?.length ? profile.facilities : ['UPI & Card Accepted', 'Family Friendly']
    );
    setOffers(profile?.offers || []);
    setPublished(profile?.published ?? true);
  }, [profile, restaurant, settings]);

  const parsedCuisines = useMemo(
    () =>
      cuisinesText
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean)
        .slice(0, 8),
    [cuisinesText]
  );

  const completion = useMemo(
    () =>
      calculateProfileCompletion({
        logoUrl,
        coverImageUrl,
        description,
        address,
        locality,
        contactPhone,
        mapsUrl,
        cuisines: parsedCuisines,
        approxCostForTwo: Number(approxCostForTwo) || 0,
        openingHours,
        facilities,
        galleryImages,
      }),
    [
      logoUrl,
      coverImageUrl,
      description,
      address,
      locality,
      contactPhone,
      mapsUrl,
      parsedCuisines,
      approxCostForTwo,
      openingHours,
      facilities,
      galleryImages,
    ]
  );

  const cardSurface = dark ? 'bg-[#1D1D20] border-[#2C2C32]' : 'bg-[#FFFDF9] border-[#E7E2D8]';
  const mutedText = dark ? 'text-stone-400' : 'text-stone-600';
  const inputSurface = dark
    ? 'bg-[#26262B] border-[#35353D] text-stone-100 placeholder:text-stone-500'
    : 'bg-white border-[#E2DCD0] text-[#1C1917]';
  const borderSub = dark ? 'border-[#2C2C32]' : 'border-[#E7E2D8]';
  const accentText = dark ? 'text-amber-400' : 'text-[#B45309]';

  const handleUploadImage = async (
    file: File | undefined,
    onDone: (dataUrl: string) => void
  ) => {
    if (!file) return;
    const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (!allowedTypes.includes(file.type.toLowerCase())) {
      onToast('Please upload a PNG, JPG, or WebP image file.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      onToast('Image file must be under 8 MB.');
      return;
    }
    try {
      const url = await compressImageToDataUrl(file);
      onDone(url);
      onToast('Photo compressed & ready.');
    } catch {
      onToast('Could not read image file.');
    }
  };

  const handleUseCurrentCoords = () => {
    if (!navigator.geolocation) {
      onToast('Location detection is unavailable in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setLatitude(String(lat));
        setLongitude(String(lng));
        if (!mapsUrl.trim()) {
          setMapsUrl(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`);
        }
        onToast('Coordinates filled from browser location.');
      },
      () => onToast('Location permission denied — enter address or map URL manually.')
    );
  };

  const handleAddOffer = () => {
    if (!newOffer.title.trim()) return;
    setOffers((prev) => [
      ...prev.slice(0, 5),
      {
        id: `offer_${Date.now()}`,
        title: newOffer.title.trim(),
        code: newOffer.code.trim().toUpperCase(),
        description: newOffer.description.trim(),
      },
    ]);
    setNewOffer({ title: '', code: '', description: '' });
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const latNum = latitude.trim() ? Number(latitude) : null;
      const lngNum = longitude.trim() ? Number(longitude) : null;
      const saved = await upsertOwnerPublicProfile(restaurant, {
        slug: slugify(slug || name),
        name,
        tagline,
        description,
        logoUrl,
        coverImageUrl,
        galleryImages,
        cuisines: parsedCuisines.length ? parsedCuisines : [restaurant.cuisine],
        categoryTag,
        city,
        locality,
        address,
        latitude: latNum !== null && Number.isFinite(latNum) ? latNum : null,
        longitude: lngNum !== null && Number.isFinite(lngNum) ? lngNum : null,
        mapsUrl,
        contactPhone,
        whatsappNumber,
        priceRange,
        approxCostForTwo: Number(approxCostForTwo) || 500,
        openingHours,
        facilities,
        offers,
        published,
        sponsoredCampaignRequested: profile?.sponsoredCampaignRequested ?? false,
      });
      onProfileSaved(saved);
      onToast(
        saved.moderationStatus === 'pending'
          ? 'Public profile saved & queued for Ordzo moderation review.'
          : 'Public business profile updated!'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save public profile.');
    } finally {
      setSaving(false);
    }
  };

  const handlePostReply = async (reviewId: string) => {
    const text = (replyDrafts[reviewId] || '').trim();
    if (!text) return;
    setReplyingId(reviewId);
    try {
      await replyToReview(restaurant.id, reviewId, text);
      onToast('Owner reply posted.');
    } catch {
      onToast('Could not post reply.');
    } finally {
      setReplyingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Completion Bar */}
      <div className={`border rounded-2xl p-5 sm:p-6 space-y-4 ${cardSurface}`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display text-xl font-bold">My Public Profile</h2>
              <span
                className={`text-[11px] font-mono font-semibold uppercase px-2.5 py-0.5 rounded ${
                  profile?.moderationStatus === 'approved'
                    ? 'bg-emerald-50 text-emerald-700'
                    : profile?.moderationStatus === 'rejected' ||
                      profile?.moderationStatus === 'suspended'
                    ? 'bg-red-100 text-red-700'
                    : 'bg-amber-50 text-[#B45309]'
                }`}
              >
                {profile?.moderationStatus || 'Not Submitted Yet'}
              </span>
              {profile?.isVerified && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded bg-amber-50 text-[#B45309]">
                  <BadgeCheck className="w-3.5 h-3.5" />
                  Verified by Ordzo
                </span>
              )}
            </div>
            <p className={`text-xs ${mutedText}`}>
              Public Page URL:{' '}
              <span className={`font-mono font-semibold ${accentText}`}>
                /restaurant/{slugify(slug || name)}
              </span>
            </p>
            {profile?.moderationNote && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg mt-1">
                Moderator note: {profile.moderationNote}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onPreviewPublicProfile && (
              <button
                type="button"
                onClick={() => onPreviewPublicProfile(slugify(slug || name))}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${borderSub}`}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Preview Public Profile
              </button>
            )}
          </div>
        </div>

        {/* Completion Progress */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold">Listing Completion</span>
            <span className={`font-mono font-bold ${accentText}`}>{completion.percent}%</span>
          </div>
          <div className={`h-2 rounded-full overflow-hidden ${dark ? 'bg-zinc-800' : 'bg-zinc-100'}`}>
            <div
              className="h-full bg-[#FACC15] transition-all duration-300"
              style={{ width: `${completion.percent}%` }}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 pt-1">
            {completion.checks.map((c) => (
              <div key={c.label} className={`flex items-center gap-1.5 text-[11px] ${mutedText}`}>
                <CheckCircle2
                  className={`w-3.5 h-3.5 shrink-0 ${
                    c.done ? 'text-emerald-600' : 'text-zinc-400'
                  }`}
                />
                <span className={c.done ? 'line-through opacity-75' : ''}>{c.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Profile Editor Form */}
      <form onSubmit={handleSaveProfile} className="space-y-6">
        <div className={`border rounded-2xl p-5 sm:p-6 space-y-5 ${cardSurface}`}>
          <h3 className="font-display text-base font-bold">1. Brand Identity &amp; Story</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={`block text-xs font-medium mb-1 ${mutedText}`}>
                Public Restaurant Name *
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={`w-full px-3.5 py-2 rounded-lg border text-sm ${inputSurface}`}
              />
            </div>
            <div>
              <label className={`block text-xs font-medium mb-1 ${mutedText}`}>
                Custom URL Slug (/restaurant/slug) *
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={slug}
                onChange={(e) => setSlug(slugify(e.target.value))}
                className={`w-full px-3.5 py-2 rounded-lg border text-sm font-mono ${inputSurface}`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={`block text-xs font-medium mb-1 ${mutedText}`}>
                Category Tag
              </label>
              <select
                value={categoryTag}
                onChange={(e) => setCategoryTag(e.target.value)}
                className={`w-full px-3.5 py-2 rounded-lg border text-sm ${inputSurface}`}
              >
                {RESTAURANT_CATEGORY_TAGS.map((tag) => (
                  <option key={tag} value={tag}>
                    {tag}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={`block text-xs font-medium mb-1 ${mutedText}`}>
                Cuisines (Comma separated)
              </label>
              <input
                type="text"
                value={cuisinesText}
                onChange={(e) => setCuisinesText(e.target.value)}
                placeholder="North Indian, Tandoor, Filter Coffee"
                className={`w-full px-3.5 py-2 rounded-lg border text-sm ${inputSurface}`}
              />
            </div>
          </div>

          <div>
            <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Short Tagline</label>
            <input
              type="text"
              maxLength={160}
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="Wood-fired tandoor & specialty chai in Koramangala"
              className={`w-full px-3.5 py-2 rounded-lg border text-sm ${inputSurface}`}
            />
          </div>

          <div>
            <label className={`block text-xs font-medium mb-1 ${mutedText}`}>
              Business Description (Shown on public profile &amp; search snippets)
            </label>
            <textarea
              rows={3}
              maxLength={800}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={`w-full px-3.5 py-2 rounded-lg border text-sm ${inputSurface}`}
            />
          </div>
        </div>

        {/* Visuals: Logo, Cover & Gallery */}
        <div className={`border rounded-2xl p-5 sm:p-6 space-y-5 ${cardSurface}`}>
          <div className="flex items-center gap-2">
            <ImageIcon className={`w-4 h-4 ${accentText}`} />
            <h3 className="font-display text-base font-bold">2. Logo, Cover Banner &amp; Gallery</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-2">
              <label className={`block text-xs font-medium ${mutedText}`}>Restaurant Logo</label>
              <div className="flex items-center gap-3">
                <div
                  className={`w-14 h-14 rounded-xl border flex items-center justify-center overflow-hidden shrink-0 ${borderSub}`}
                >
                  {logoUrl ? (
                    <img src={logoUrl} alt="Logo" className="w-full h-full object-cover" />
                  ) : (
                    <span className="font-display font-bold text-lg">{name.slice(0, 2)}</span>
                  )}
                </div>
                <div className="flex-1 space-y-1.5">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-xs font-semibold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    Upload Logo
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleUploadImage(e.target.files?.[0], setLogoUrl)}
                      className="hidden"
                    />
                  </label>
                  <input
                    type="text"
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="Or paste logo image URL"
                    className={`w-full px-3 py-1.5 rounded-lg border text-xs font-mono ${inputSurface}`}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label className={`block text-xs font-medium ${mutedText}`}>Cover Banner Photo</label>
              <div className="flex flex-wrap gap-1.5">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-xs font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Upload Cover
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleUploadImage(e.target.files?.[0], setCoverImageUrl)}
                    className="hidden"
                  />
                </label>
                {COVER_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setCoverImageUrl(preset.url)}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer ${
                      coverImageUrl === preset.url
                        ? 'border-amber-400 bg-amber-50 text-[#B45309]'
                        : borderSub
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              {coverImageUrl && (
                <div className="h-24 rounded-xl overflow-hidden border border-zinc-200">
                  <img src={coverImageUrl} alt="Cover preview" className="w-full h-full object-cover" />
                </div>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <label className={`block text-xs font-medium ${mutedText}`}>
              Food &amp; Ambience Gallery (up to 6 photos)
            </label>
            <div className="flex flex-wrap gap-2">
              <label className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${borderSub}`}>
                <Upload className="w-3.5 h-3.5" />
                Upload Photo
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) =>
                    handleUploadImage(e.target.files?.[0], (url) =>
                      setGalleryImages((prev) => [...prev, url].slice(0, 6))
                    )
                  }
                  className="hidden"
                />
              </label>
              <input
                type="text"
                value={galleryInput}
                onChange={(e) => setGalleryInput(e.target.value)}
                placeholder="Paste image URL to add to gallery..."
                className={`flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border text-xs font-mono ${inputSurface}`}
              />
              <button
                type="button"
                onClick={() => {
                  if (!galleryInput.trim()) return;
                  setGalleryImages((prev) => [...prev, galleryInput.trim()].slice(0, 6));
                  setGalleryInput('');
                }}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${borderSub}`}
              >
                Add URL
              </button>
            </div>

            {galleryImages.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-1">
                {galleryImages.map((img, i) => (
                  <div key={`${i}-${img.slice(0, 16)}`} className="relative aspect-square rounded-lg overflow-hidden border border-zinc-200">
                    <img src={img} alt="" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setGalleryImages((prev) => prev.filter((_, idx) => idx !== i))}
                      className="absolute top-1 right-1 p-1 rounded bg-zinc-950/75 text-white cursor-pointer"
                      aria-label="Remove gallery photo"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Location, Contact & Budget */}
        <div className={`border rounded-2xl p-5 sm:p-6 space-y-4 ${cardSurface}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin className={`w-4 h-4 ${accentText}`} />
              <h3 className="font-display text-base font-bold">3. Address, Map &amp; Contact</h3>
            </div>
            <button
              type="button"
              onClick={handleUseCurrentCoords}
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${borderSub}`}
            >
              Detect Current GPS
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={`block text-xs font-medium mb-1 ${mutedText}`}>City *</label>
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className={`w-full px-3.5 py-2 rounded-lg border text-sm ${inputSurface}`}
              />
            </div>
            <div>
              <label className={`block text-xs font-medium mb-1 ${mutedText}`}>
                Locality / Neighbourhood *
              </label>
              <input
                type="text"
                required
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                placeholder="e.g. Koramangala, Indiranagar, Bandra West"
                className={`w-full px-3.5 py-2 rounded-lg border text-sm ${inputSurface}`}
              />
            </div>
          </div>

          <div>
            <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Full Street Address</label>
            <input
              type="text"
              maxLength={250}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className={`w-full px-3.5 py-2 rounded-lg border text-sm ${inputSurface}`}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-1">
              <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Latitude</label>
              <input
                type="text"
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                placeholder="12.9304"
                className={`w-full px-3 py-2 rounded-lg border text-xs font-mono ${inputSurface}`}
              />
            </div>
            <div className="sm:col-span-1">
              <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Longitude</label>
              <input
                type="text"
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
                placeholder="77.5838"
                className={`w-full px-3 py-2 rounded-lg border text-xs font-mono ${inputSurface}`}
              />
            </div>
            <div className="sm:col-span-1">
              <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Google Maps Link</label>
              <input
                type="url"
                value={mapsUrl}
                onChange={(e) => {
                  const nextUrl = e.target.value;
                  setMapsUrl(nextUrl);
                  const extracted = parseCoordinatesFromMapsUrl(nextUrl);
                  if (extracted) {
                    setLatitude(String(extracted.lat));
                    setLongitude(String(extracted.lng));
                  }
                }}
                placeholder="https://maps.google.com/..."
                className={`w-full px-3 py-2 rounded-lg border text-xs font-mono ${inputSurface}`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Phone Number</label>
              <input
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="+91 98..."
                className={`w-full px-3 py-2 rounded-lg border text-sm ${inputSurface}`}
              />
            </div>
            <div>
              <label className={`block text-xs font-medium mb-1 ${mutedText}`}>WhatsApp Number</label>
              <input
                type="tel"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="9198..."
                className={`w-full px-3 py-2 rounded-lg border text-sm ${inputSurface}`}
              />
            </div>
            <div>
              <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Budget Tier</label>
              <select
                value={priceRange}
                onChange={(e) => setPriceRange(e.target.value as BudgetTier)}
                className={`w-full px-3 py-2 rounded-lg border text-sm ${inputSurface}`}
              >
                <option value="₹">₹ (Budget)</option>
                <option value="₹₹">₹₹ (Mid-Range)</option>
                <option value="₹₹₹">₹₹₹ (Premium)</option>
              </select>
            </div>
            <div>
              <label className={`block text-xs font-medium mb-1 ${mutedText}`}>Cost for Two (₹)</label>
              <input
                type="number"
                min={50}
                max={20000}
                value={approxCostForTwo}
                onChange={(e) => setApproxCostForTwo(e.target.value)}
                className={`w-full px-3 py-2 rounded-lg border text-sm font-mono ${inputSurface}`}
              />
            </div>
          </div>
        </div>

        {/* Opening Hours & Facilities */}
        <div className={`border rounded-2xl p-5 sm:p-6 space-y-5 ${cardSurface}`}>
          <div className="flex items-center gap-2">
            <Clock className={`w-4 h-4 ${accentText}`} />
            <h3 className="font-display text-base font-bold">4. Opening Hours &amp; Facilities</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {openingHours.map((slot, idx) => (
              <div
                key={slot.day}
                className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${borderSub}`}
              >
                <span className="font-semibold w-24">{slot.label}</span>
                {!slot.closed ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="time"
                      value={slot.open}
                      onChange={(e) =>
                        setOpeningHours((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, open: e.target.value } : s))
                        )
                      }
                      className={`px-2 py-1 rounded border font-mono ${inputSurface}`}
                    />
                    <span>to</span>
                    <input
                      type="time"
                      value={slot.close}
                      onChange={(e) =>
                        setOpeningHours((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, close: e.target.value } : s))
                        )
                      }
                      className={`px-2 py-1 rounded border font-mono ${inputSurface}`}
                    />
                  </div>
                ) : (
                  <span className="text-red-600 font-semibold">Closed</span>
                )}
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={slot.closed}
                    onChange={(e) =>
                      setOpeningHours((prev) =>
                        prev.map((s, i) => (i === idx ? { ...s, closed: e.target.checked } : s))
                      )
                    }
                  />
                  <span>Closed</span>
                </label>
              </div>
            ))}
          </div>

          <div>
            <label className={`block text-xs font-medium mb-2 ${mutedText}`}>
              Restaurant Facilities
            </label>
            <div className="flex flex-wrap gap-2">
              {STANDARD_FACILITIES.map((fac) => {
                const selected = facilities.includes(fac);
                return (
                  <button
                    key={fac}
                    type="button"
                    onClick={() =>
                      setFacilities((prev) =>
                        selected ? prev.filter((f) => f !== fac) : [...prev, fac]
                      )
                    }
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      selected
                        ? 'bg-[#FACC15] border-[#FACC15] text-[#18181B]'
                        : `${borderSub} ${mutedText}`
                    }`}
                  >
                    {fac}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Special Offers & Visibility */}
        <div className={`border rounded-2xl p-5 sm:p-6 space-y-5 ${cardSurface}`}>
          <div className="flex items-center gap-2">
            <Tag className={`w-4 h-4 ${accentText}`} />
            <h3 className="font-display text-base font-bold">5. Diner Offers &amp; Publishing</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input
              type="text"
              value={newOffer.title}
              onChange={(e) => setNewOffer({ ...newOffer, title: e.target.value })}
              placeholder="Offer title (e.g. 15% Off Lunch)"
              className={`sm:col-span-2 px-3 py-2 rounded-lg border text-xs ${inputSurface}`}
            />
            <input
              type="text"
              value={newOffer.code}
              onChange={(e) => setNewOffer({ ...newOffer, code: e.target.value })}
              placeholder="Code (LUNCH15)"
              className={`px-3 py-2 rounded-lg border text-xs font-mono ${inputSurface}`}
            />
            <button
              type="button"
              onClick={handleAddOffer}
              className={`inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${borderSub}`}
            >
              <Plus className="w-3.5 h-3.5" />
              Add Offer
            </button>
          </div>
          <input
            type="text"
            value={newOffer.description}
            onChange={(e) => setNewOffer({ ...newOffer, description: e.target.value })}
            placeholder="Offer details (e.g. Valid on dine-in QR orders above ₹499)"
            className={`w-full px-3 py-2 rounded-lg border text-xs ${inputSurface}`}
          />

          {offers.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {offers.map((of) => (
                <div
                  key={of.id}
                  className={`p-3 rounded-xl border flex items-start justify-between gap-2 text-xs ${borderSub}`}
                >
                  <div>
                    <div className="font-bold">
                      {of.title}{' '}
                      {of.code && (
                        <span className="font-mono text-[11px] bg-amber-50 text-[#B45309] px-1.5 py-0.5 rounded ml-1">
                          {of.code}
                        </span>
                      )}
                    </div>
                    {of.description && <div className={mutedText}>{of.description}</div>}
                  </div>
                  <button
                    type="button"
                    onClick={() => setOffers((prev) => prev.filter((x) => x.id !== of.id))}
                    className="text-red-600 p-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-zinc-200/70">
            <label className="flex items-center gap-2.5 cursor-pointer text-sm font-medium">
              <input
                type="checkbox"
                checked={published}
                onChange={(e) => setPublished(e.target.checked)}
              />
              <span>Publish my listing on Ordzo Explore Directory</span>
            </label>

            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-xl bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-sm font-semibold shadow-sm cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving Profile...' : 'Save Public Profile'}
            </button>
          </div>
        </div>
      </form>

      {/* Guest Reviews & Owner Replies */}
      <div className={`border rounded-2xl p-5 sm:p-6 space-y-4 ${cardSurface}`}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className={`w-4 h-4 ${accentText}`} />
            <h3 className="font-display text-base font-bold">
              Guest Reviews &amp; Owner Replies ({reviews.length})
            </h3>
          </div>
          {profile && profile.ratingAvg > 0 && (
            <div className="inline-flex items-center gap-1 font-mono text-sm font-bold text-[#B45309]">
              <Star className="w-4 h-4 fill-[#FACC15] text-[#FACC15]" />
              {profile.ratingAvg} ({profile.reviewCount})
            </div>
          )}
        </div>

        {reviews.length === 0 ? (
          <p className={`text-xs ${mutedText}`}>
            No customer reviews yet. Diners can leave reviews directly on your public profile or after a table order.
          </p>
        ) : (
          <div className="space-y-3">
            {reviews.map((rev) => (
              <div key={rev.id} className={`p-4 rounded-xl border space-y-2.5 ${borderSub}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm">{rev.reviewerName}</span>
                    {rev.isVerifiedVisit && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">
                        <BadgeCheck className="w-3 h-3" />
                        Verified Order
                      </span>
                    )}
                  </div>
                  <div className="inline-flex items-center gap-0.5 text-[#FACC15]">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star
                        key={i}
                        className={`w-3.5 h-3.5 ${
                          i < rev.rating ? 'fill-[#FACC15] text-[#FACC15]' : 'text-zinc-300'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <p className="text-xs sm:text-sm">{rev.comment}</p>

                {rev.ownerReply && (
                  <div
                    className={`p-2.5 rounded-lg text-xs border ${
                      dark
                        ? 'bg-zinc-800/70 border-zinc-700 text-zinc-200'
                        : 'bg-amber-50/70 border-amber-200 text-zinc-800'
                    }`}
                  >
                    <strong className={accentText}>Your Reply:</strong> {rev.ownerReply}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={replyDrafts[rev.id] ?? rev.ownerReply ?? ''}
                    onChange={(e) =>
                      setReplyDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))
                    }
                    placeholder="Write a polite response to this guest..."
                    className={`flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border text-xs ${inputSurface}`}
                  />
                  <button
                    type="button"
                    disabled={replyingId === rev.id}
                    onClick={() => handlePostReply(rev.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18181B] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <MessageSquareReply className="w-3.5 h-3.5 text-[#FACC15]" />
                    {rev.ownerReply ? 'Update Reply' : 'Post Reply'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
