import React, { useState } from 'react';
import {
  BadgeCheck,
  Compass,
  ExternalLink,
  Eye,
  MapPin,
  PhoneCall,
  QrCode,
  Sparkles,
  TrendingUp,
  UtensilsCrossed,
} from 'lucide-react';
import { PublicProfile, Restaurant } from '../types';

interface OwnerPromotionsTabProps {
  restaurant: Restaurant;
  profile: PublicProfile | null;
  dark: boolean;
  onToggleSponsoredRequest: (requested: boolean) => Promise<void>;
  onOpenPublicProfileTab: () => void;
  onPreviewPublicProfile?: (slug: string) => void;
}

export const OwnerPromotionsTab: React.FC<OwnerPromotionsTabProps> = ({
  restaurant,
  profile,
  dark,
  onToggleSponsoredRequest,
  onOpenPublicProfileTab,
  onPreviewPublicProfile,
}) => {
  const [submitting, setSubmitting] = useState(false);

  const cardSurface = dark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-zinc-200';
  const mutedText = dark ? 'text-zinc-400' : 'text-zinc-600';
  const borderSub = dark ? 'border-zinc-800' : 'border-zinc-200';
  const accentText = dark ? 'text-amber-400' : 'text-[#B45309]';

  const metrics = profile?.metrics || {
    impressions: 0,
    profileVisits: 0,
    contactClicks: 0,
    directionClicks: 0,
    menuViews: 0,
    qrOrdersFromDiscovery: 0,
  };

  const handleToggleSponsor = async () => {
    setSubmitting(true);
    try {
      await onToggleSponsoredRequest(!profile?.sponsoredCampaignRequested);
    } finally {
      setSubmitting(false);
    }
  };

  if (!profile) {
    return (
      <div className={`border rounded-2xl p-8 text-center space-y-4 ${cardSurface}`}>
        <Sparkles className={`w-10 h-10 mx-auto ${accentText}`} />
        <div className="space-y-1 max-w-md mx-auto">
          <h2 className="font-display text-xl font-bold">
            Launch Your Public Discovery Listing First
          </h2>
          <p className={`text-sm ${mutedText}`}>
            Complete and save your listing in &ldquo;My Public Profile&rdquo; to track directory impressions, map direction clicks, QR menu opens, and sponsored promotions.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenPublicProfileTab}
          className="px-5 py-2.5 rounded-xl bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B] text-sm font-semibold cursor-pointer"
        >
          Set Up My Public Profile
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Status Banner */}
      <div className={`border rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 ${cardSurface}`}>
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-display text-xl font-bold">Discovery Reach &amp; Promotions</h2>
            {profile.isVerified && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded bg-amber-50 text-[#B45309]">
                <BadgeCheck className="w-3.5 h-3.5" />
                Verified by Ordzo
              </span>
            )}
            {profile.isFeatured && (
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded bg-[#18181B] text-[#FACC15]">
                Featured
              </span>
            )}
            {profile.isSponsored && (
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded bg-[#FACC15] text-[#18181B]">
                Sponsored Active
              </span>
            )}
          </div>
          <p className={`text-xs ${mutedText}`}>
            Moderation status: <strong className="uppercase">{profile.moderationStatus}</strong> ·
            Visibility: <strong>{profile.published ? 'Published' : 'Unpublished Draft'}</strong>
          </p>
          {profile.moderationNote && (
            <p className="text-xs text-[#B45309]">Note: {profile.moderationNote}</p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onOpenPublicProfileTab}
            className={`px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${borderSub}`}
          >
            Edit Profile
          </button>
          {onPreviewPublicProfile && (
            <button
              type="button"
              onClick={() => onPreviewPublicProfile(profile.slug || restaurant.slug)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#18181B] text-white text-xs font-semibold cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#FACC15]" />
              Open Public Page
            </button>
          )}
        </div>
      </div>

      {/* Reach Metrics Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <div className={`border rounded-xl p-5 ${cardSurface}`}>
          <div className={`flex items-center gap-1.5 text-xs ${mutedText}`}>
            <Eye className="w-3.5 h-3.5" />
            Directory Impressions
          </div>
          <div className="font-mono text-2xl sm:text-3xl font-bold mt-2 tabular-nums">
            {metrics.impressions}
          </div>
        </div>

        <div className={`border rounded-xl p-5 ${cardSurface}`}>
          <div className={`flex items-center gap-1.5 text-xs ${mutedText}`}>
            <Compass className="w-3.5 h-3.5" />
            Profile Visits
          </div>
          <div className={`font-mono text-2xl sm:text-3xl font-bold mt-2 tabular-nums ${accentText}`}>
            {metrics.profileVisits}
          </div>
        </div>

        <div className={`border rounded-xl p-5 ${cardSurface}`}>
          <div className={`flex items-center gap-1.5 text-xs ${mutedText}`}>
            <PhoneCall className="w-3.5 h-3.5" />
            Call &amp; WhatsApp Clicks
          </div>
          <div className="font-mono text-2xl sm:text-3xl font-bold mt-2 tabular-nums">
            {metrics.contactClicks}
          </div>
        </div>

        <div className={`border rounded-xl p-5 ${cardSurface}`}>
          <div className={`flex items-center gap-1.5 text-xs ${mutedText}`}>
            <MapPin className="w-3.5 h-3.5" />
            Map Directions Clicks
          </div>
          <div className="font-mono text-2xl sm:text-3xl font-bold mt-2 tabular-nums">
            {metrics.directionClicks}
          </div>
        </div>

        <div className={`border rounded-xl p-5 ${cardSurface}`}>
          <div className={`flex items-center gap-1.5 text-xs ${mutedText}`}>
            <UtensilsCrossed className="w-3.5 h-3.5" />
            Menu Views
          </div>
          <div className="font-mono text-2xl sm:text-3xl font-bold mt-2 tabular-nums">
            {metrics.menuViews}
          </div>
        </div>

        <div className={`border rounded-xl p-5 ${cardSurface}`}>
          <div className={`flex items-center gap-1.5 text-xs ${mutedText}`}>
            <QrCode className="w-3.5 h-3.5" />
            QR Orders via Discovery
          </div>
          <div className={`font-mono text-2xl sm:text-3xl font-bold mt-2 tabular-nums ${accentText}`}>
            {metrics.qrOrdersFromDiscovery}
          </div>
        </div>
      </div>

      {/* Sponsored Highlight Request */}
      <div className={`border rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 ${cardSurface}`}>
        <div className="space-y-1 max-w-xl">
          <div className="flex items-center gap-2 font-display text-base font-bold">
            <TrendingUp className={`w-4 h-4 ${accentText}`} />
            Sponsored Hero Highlight on Ordzo Explore
          </div>
          <p className={`text-xs leading-relaxed ${mutedText}`}>
            {profile.isSponsored
              ? `Your outlet is currently running a Sponsored highlight on Explore${
                  profile.sponsoredBannerText ? `: "${profile.sponsoredBannerText}"` : '.'
                }`
              : 'Request a clearly labeled Sponsored spotlight at the top of the Explore Restaurants directory in your city. Super Admin reviews and activates placements.'}
          </p>
        </div>

        <button
          type="button"
          disabled={submitting}
          onClick={handleToggleSponsor}
          className={`px-4 py-2.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-60 ${
            profile.sponsoredCampaignRequested
              ? `border ${borderSub}`
              : 'bg-[#FACC15] hover:bg-[#EAB308] text-[#18181B]'
          }`}
        >
          {profile.sponsoredCampaignRequested
            ? 'Sponsored Highlight Requested (Click to Cancel)'
            : 'Request Sponsored Highlight on Explore'}
        </button>
      </div>
    </div>
  );
};
