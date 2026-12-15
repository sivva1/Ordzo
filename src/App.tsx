import { useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { CustomerOrdering } from './components/CustomerOrdering';
import { DemoProvider, useDemo } from './components/DemoContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExploreRestaurants } from './components/ExploreRestaurants';
import { KitchenDisplay } from './components/KitchenDisplay';
import { LandingPage } from './components/LandingPage';
import { OwnerDashboard } from './components/OwnerDashboard';
import { OwnerOnboarding } from './components/OwnerOnboarding';
import { PublicRestaurantProfile } from './components/PublicRestaurantProfile';
import { SuperAdminDashboard } from './components/SuperAdminDashboard';
import { auth } from './lib/firebase';
import {
  checkIsSuperAdmin,
  fetchOwnerRestaurants,
  fetchPlatformPlanConfig,
} from './lib/firestoreService';
import { applyPageSeo } from './lib/seo';
import { PlatformPlanConfig, Restaurant } from './types';

type RouteView =
  | { type: 'landing' }
  | { type: 'explore' }
  | { type: 'public_profile'; slug: string }
  | { type: 'owner' }
  | { type: 'onboarding' }
  | { type: 'super_admin' }
  | { type: 'kds_demo' }
  | { type: 'pickup'; restaurantId: string }
  | {
      type: 'menu';
      restaurantId: string;
      tableId: string;
      token: string;
      fromDiscovery: boolean;
    };

const DEFAULT_PLATFORM_CONFIG: PlatformPlanConfig = {
  dailyPriceInr: 1,
  monthlyPriceInr: 30,
  yearlyPriceInr: 365,
  trialDays: 7,
  graceDays: 5,
  supportPhone: '+91 92587 46396',
  supportEmail: 'vrindart7@gmail.com',
};

function parseAppRoute(): RouteView {
  const hash = window.location.hash || '';
  if (hash && hash !== '#' && hash !== '#/') {
    const clean = hash.startsWith('#') ? hash.slice(1) : hash;
    const [pathPart, queryPart] = clean.split('?');
    const segments = pathPart.split('/').filter(Boolean);
    const params = new URLSearchParams(queryPart || '');

    if (segments[0] === 'explore') {
      return { type: 'explore' };
    }
    if (segments[0] === 'restaurant' && segments[1]) {
      return { type: 'public_profile', slug: decodeURIComponent(segments[1]) };
    }
    if (segments[0] === 'pickup' && segments[1]) {
      return {
        type: 'pickup',
        restaurantId: decodeURIComponent(segments[1]),
      };
    }
    if (segments[0] === 'menu' && segments[1] && segments[2]) {
      return {
        type: 'menu',
        restaurantId: segments[1],
        tableId: segments[2],
        token: params.get('t') || '',
        fromDiscovery: params.get('fromDiscovery') === '1',
      };
    }
    if (segments[0] === 'kds' && segments[1] === 'demo') {
      return { type: 'kds_demo' };
    }
    if (segments[0] === 'super-admin') {
      return { type: 'super_admin' };
    }
    if (segments[0] === 'dashboard') {
      return { type: 'owner' };
    }
    if (segments[0] === 'onboarding') {
      return { type: 'onboarding' };
    }
  }

  // Clean pathname support (/explore, /restaurant/:slug, /pickup/:restaurantId)
  const pathname = window.location.pathname || '/';
  const pathSegments = pathname.split('/').filter(Boolean);
  if (pathSegments[0] === 'explore') {
    return { type: 'explore' };
  }
  if (pathSegments[0] === 'restaurant' && pathSegments[1]) {
    return { type: 'public_profile', slug: decodeURIComponent(pathSegments[1]) };
  }
  if (pathSegments[0] === 'pickup' && pathSegments[1]) {
    return { type: 'pickup', restaurantId: decodeURIComponent(pathSegments[1]) };
  }

  return { type: 'landing' };
}

function AppRouter() {
  const demo = useDemo();
  const [route, setRoute] = useState<RouteView>(parseAppRoute);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [activeRestaurant, setActiveRestaurant] = useState<Restaurant | null>(null);
  const [loadingOwner, setLoadingOwner] = useState(false);
  const [platformConfig, setPlatformConfig] = useState<PlatformPlanConfig>(DEFAULT_PLATFORM_CONFIG);

  useEffect(() => {
    const sync = () => setRoute(parseAppRoute());
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);

  useEffect(() => {
    fetchPlatformPlanConfig()
      .then((cfg) => setPlatformConfig(cfg))
      .catch(() => {});
  }, []);

  // Route-level SEO metadata & robots control
  useEffect(() => {
    if (route.type === 'landing') {
      applyPageSeo({
        title: 'Ordzo · QR Table Ordering, GST Billing & Restaurant Discovery (₹1/day)',
        description:
          'Turn every dining table into a fast QR ordering counter with group carts, spice preferences, GST bill printing, and a local dining discovery profile for ₹1/day.',
        canonicalPath: '/',
        robots: 'index, follow',
      });
    } else if (route.type === 'explore') {
      applyPageSeo({
        title: 'Explore Restaurants, Cafes & Digital Menus Near You | Ordzo',
        description:
          'Discover verified local restaurants, cafes, opening hours, customer reviews, and direct QR table menus across Indian cities.',
        canonicalPath: '/explore',
        robots: 'index, follow',
      });
    } else if (route.type !== 'public_profile') {
      applyPageSeo({
        title: 'Ordzo Workspace',
        description: 'Ordzo QR Restaurant Ordering & Management Platform.',
        canonicalPath: window.location.pathname || '/',
        robots: 'noindex, nofollow',
      });
    }
  }, [route]);

  useEffect(() => {
    return onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        setLoadingOwner(true);
        try {
          const [list, adminFlag] = await Promise.all([
            fetchOwnerRestaurants(u.uid),
            checkIsSuperAdmin(u.uid, u.email),
          ]);
          setRestaurants(list);
          setActiveRestaurant(list[0] || null);
          setIsSuperAdmin(adminFlag);
        } catch {
          setRestaurants([]);
          setActiveRestaurant(null);
          setIsSuperAdmin(false);
        } finally {
          setLoadingOwner(false);
        }
      } else {
        setRestaurants([]);
        setActiveRestaurant(null);
        setIsSuperAdmin(false);
      }
    });
  }, []);

  const navigate = (target: string) => {
    if (target.startsWith('#')) {
      if (window.location.pathname !== '/') {
        window.history.pushState(null, '', '/');
      }
      window.location.hash = target;
    } else {
      window.history.pushState(null, '', target);
    }
    setRoute(parseAppRoute());
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  if (route.type === 'explore') {
    return (
      <ExploreRestaurants
        onOpenProfile={(slug) => navigate(`/restaurant/${encodeURIComponent(slug)}`)}
        onBackHome={() => navigate('/')}
        onOpenOwnerPortal={() => navigate('#/dashboard')}
      />
    );
  }

  if (route.type === 'public_profile') {
    return (
      <PublicRestaurantProfile
        slug={route.slug}
        currentUserUid={user?.uid || null}
        onBackExplore={() => navigate('/explore')}
        onBackHome={() => navigate('/')}
        onOpenDemoQrMenu={(restId, tblId, token) =>
          navigate(`#/menu/${restId}/${tblId}?t=${encodeURIComponent(token)}&fromDiscovery=1`)
        }
        onOpenPickupOrder={(restId) => navigate(`#/pickup/${encodeURIComponent(restId)}`)}
      />
    );
  }

  if (route.type === 'pickup') {
    return (
      <CustomerOrdering
        restaurantId={route.restaurantId}
        tableId="pickup"
        qrToken="pickup_prepaid"
        orderMode="pickup"
        fromDiscovery
        onOpenPublicProfile={(slug) => navigate(`/restaurant/${encodeURIComponent(slug)}`)}
        onBackHome={() => navigate('/')}
      />
    );
  }

  if (route.type === 'menu') {
    return (
      <CustomerOrdering
        restaurantId={route.restaurantId}
        tableId={route.tableId}
        qrToken={route.token}
        fromDiscovery={route.fromDiscovery}
        onOpenPublicProfile={(slug) => navigate(`/restaurant/${encodeURIComponent(slug)}`)}
        onBackHome={() => navigate('/')}
      />
    );
  }

  if (route.type === 'kds_demo') {
    return (
      <KitchenDisplay
        restaurantName={demo.restaurant.name}
        orders={demo.orders}
        waiterCalls={demo.waiterCalls}
        onUpdateStatus={demo.updateDemoOrderStatus}
        onUpdateWaiterCall={demo.updateDemoWaiterCallStatus}
        onBack={() => navigate('/')}
        isDemo
      />
    );
  }

  if (route.type === 'super_admin') {
    if (!authReady || loadingOwner) {
      return (
        <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-6">
          <div className="max-w-sm w-full bg-[#FFFDF9] border border-[#E7E2D8] rounded-2xl p-8 text-center">
            <div className="w-8 h-8 border-2 border-[#B45309] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm text-stone-600">Verifying platform access...</p>
          </div>
        </div>
      );
    }

    if (!user || !isSuperAdmin) {
      return (
        <OwnerOnboarding
          user={user}
          onRestaurantCreated={(created) => {
            setRestaurants((prev) => [created, ...prev]);
            setActiveRestaurant(created);
            navigate('#/dashboard');
          }}
          onBackHome={() => navigate('/')}
        />
      );
    }

    return (
      <SuperAdminDashboard
        user={user}
        platformConfig={platformConfig}
        onConfigUpdated={(cfg) => setPlatformConfig(cfg)}
        onBackToOwnerDashboard={() => navigate('#/dashboard')}
        onBackHome={() => navigate('/')}
      />
    );
  }

  if (route.type === 'owner' || route.type === 'onboarding') {
    if (!authReady || loadingOwner) {
      return (
        <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-6">
          <div className="max-w-sm w-full bg-[#FFFDF9] border border-[#E7E2D8] rounded-2xl p-8 text-center">
            <div className="w-8 h-8 border-2 border-[#B45309] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm text-stone-600">Loading your workspace...</p>
          </div>
        </div>
      );
    }

    if (!user || !activeRestaurant || route.type === 'onboarding') {
      return (
        <OwnerOnboarding
          user={user}
          onRestaurantCreated={(created) => {
            setRestaurants((prev) => [created, ...prev]);
            setActiveRestaurant(created);
            navigate('#/dashboard');
          }}
          onBackHome={() => navigate(activeRestaurant ? '#/dashboard' : '/')}
        />
      );
    }

    return (
      <OwnerDashboard
        user={user}
        restaurants={restaurants}
        activeRestaurant={activeRestaurant}
        platformConfig={platformConfig}
        isSuperAdmin={isSuperAdmin}
        onOpenSuperAdmin={() => navigate('#/super-admin')}
        onOpenPublicProfile={(slug) => navigate(`/restaurant/${encodeURIComponent(slug)}`)}
        onSelectRestaurant={(rest) => setActiveRestaurant(rest)}
        onCreateNewRestaurant={() => navigate('#/onboarding')}
        onOpenCustomerTable={(restId, tblId, token) =>
          navigate(`#/menu/${restId}/${tblId}?t=${encodeURIComponent(token)}`)
        }
        onBackHome={() => navigate('/')}
        onRestaurantUpdated={(updated) => {
          setRestaurants((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
          setActiveRestaurant(updated);
        }}
      />
    );
  }

  return (
    <LandingPage
      userEmail={user?.email}
      isSuperAdmin={isSuperAdmin}
      platformConfig={platformConfig}
      onOpenSuperAdmin={() => navigate('#/super-admin')}
      onGetStarted={() => navigate('#/dashboard')}
      onOpenOwnerPortal={() => navigate('#/dashboard')}
      onOpenExplore={() => navigate('/explore')}
      onOpenCustomerDemo={(tableId = 'tbl_1') => {
        const tbl = demo.tables.find((t) => t.id === tableId) || demo.tables[0];
        navigate(`#/menu/demo_sandbox/${tbl.id}?t=${encodeURIComponent(tbl.qrToken)}`);
      }}
      onOpenKdsDemo={() => navigate('#/kds/demo')}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DemoProvider>
        <AppRouter />
      </DemoProvider>
    </ErrorBoundary>
  );
}
