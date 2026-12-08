import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, LogIn, Store } from 'lucide-react';
import { User } from 'firebase/auth';
import { signInWithGoogle } from '../lib/firebase';
import { createRestaurantWithProfile } from '../lib/firestoreService';
import { Restaurant } from '../types';

interface OwnerOnboardingProps {
  user: User | null;
  onRestaurantCreated: (restaurant: Restaurant) => void;
  onBackHome: () => void;
}

export const OwnerOnboarding: React.FC<OwnerOnboardingProps> = ({
  user,
  onRestaurantCreated,
  onBackHome,
}) => {
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: '',
    cuisine: 'North & South Indian · Cafe',
    city: 'Bengaluru',
    tagline: 'Freshly prepared dishes ordered right from your table.',
    phone: '',
    address: '',
    upiId: '',
    withStarterMenu: true,
  });
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in was cancelled or blocked.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleCreateRestaurant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.name.trim().length < 2) {
      setFormError('Please enter your restaurant name (at least 2 characters).');
      return;
    }
    setFormError(null);
    setCreating(true);
    try {
      const created = await createRestaurantWithProfile(form);
      onRestaurantCreated(created);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create restaurant profile.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-[#FAFAFA] flex flex-col justify-center py-10 px-4 sm:px-6">
      <div className="max-w-lg w-full mx-auto">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 text-sm font-medium text-zinc-600 hover:text-[#18181B] mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Ordzo
        </button>

        {!user ? (
          <div className="bg-white border border-zinc-200 rounded-2xl p-6 sm:p-8">
            <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 text-[#B45309] flex items-center justify-center mb-5">
              <Store className="w-5 h-5" />
            </div>
            <h1 className="font-display text-2xl font-bold text-[#18181B] mb-2">
              Ordzo Partner Portal
            </h1>
            <p className="text-sm text-zinc-600 leading-relaxed mb-6">
              Sign in with Google to launch your digital menu, generate table QR standees, print
              GST bills, and manage live kitchen orders for ₹1/day (₹30/month).
            </p>

            {authError && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {authError}
              </div>
            )}

            <button
              type="button"
              disabled={signingIn}
              onClick={handleGoogleLogin}
              className="w-full py-3 px-4 rounded-lg bg-[#FACC15] text-[#18181B] text-sm font-semibold hover:bg-[#EAB308] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              {signingIn ? 'Connecting Google Account...' : 'Continue with Google'}
            </button>

            <div className="mt-6 pt-5 border-t border-zinc-100 space-y-2 text-xs text-zinc-500">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
                <span>Strict per-restaurant data isolation &amp; owner-only access</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
                <span>GST tax invoice printing &amp; diner cooking preferences included</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
                <span>Diners never need to log in or install an app</span>
              </div>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleCreateRestaurant}
            className="bg-white border border-zinc-200 rounded-2xl p-6 sm:p-8 space-y-5"
          >
            <div>
              <p className="text-xs font-semibold text-[#B45309] mb-1 truncate">
                Signed in as {user.email}
              </p>
              <h1 className="font-display text-2xl font-bold text-[#18181B]">
                Set up your restaurant profile
              </h1>
              <p className="text-sm text-zinc-600 mt-1">
                Your menu and table QR codes will be ready immediately after saving.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Restaurant / Cafe Name *
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Dakshin Spice Kitchen"
                className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-200 text-sm focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Cuisine / Category *
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={form.cuisine}
                  onChange={(e) => setForm({ ...form, cuisine: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-200 text-sm focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">City *</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-200 text-sm focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Short Welcome Tagline
              </label>
              <input
                type="text"
                maxLength={160}
                value={form.tagline}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-200 text-sm focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Contact Phone (Private)
                </label>
                <input
                  type="tel"
                  maxLength={30}
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+91 98765 43210"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-200 text-sm focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  UPI ID (Optional)
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={form.upiId}
                  onChange={(e) => setForm({ ...form, upiId: e.target.value })}
                  placeholder="restaurant@okicici"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-200 text-sm focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <label className="flex items-start gap-3 p-3.5 rounded-xl border border-zinc-200 bg-zinc-50 cursor-pointer">
              <input
                type="checkbox"
                checked={form.withStarterMenu}
                onChange={(e) => setForm({ ...form, withStarterMenu: e.target.checked })}
                className="mt-0.5 rounded accent-[#B45309]"
              />
              <span className="text-xs text-zinc-700 leading-relaxed">
                <strong className="block text-[#18181B]">
                  Start with 5 sample dishes &amp; 3 tables
                </strong>
                Quickly preview QR scanning and kitchen ordering—you can edit or delete them anytime.
              </span>
            </label>

            {formError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {formError}
              </div>
            )}

            <button
              type="submit"
              disabled={creating}
              className="w-full py-3 px-4 rounded-lg bg-[#FACC15] text-[#18181B] text-sm font-semibold hover:bg-[#EAB308] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {creating ? 'Creating Restaurant...' : 'Launch Ordzo Dashboard'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
