import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { RecoveryStageEvent } from '@kintex/self-healing-agent';
import { getStoreAgent, ManagedAppId } from '../../services/storeAgents';
import type {
  ApplicationDTO,
  CartItemDTO,
  OrderDTO,
  StoreFaultType,
  StoreProductDTO,
} from '../../types/kintex';
import { AppDeveloperDashboard } from './AppDeveloperDashboard';
import { KinTexDeveloperPanel } from './KinTexDeveloperPanel';

interface StorefrontViewProps {
  appId: ManagedAppId;
  appMeta: ApplicationDTO | undefined;
  onRefreshDashboard: () => void;
}

const STORE_COPY: Record<
  ManagedAppId,
  {
    brandTitle: string;
    heroKicker: string;
    heroHeadline: string;
    heroSubtitle: string;
    heroCta: string;
    accentText: string;
    accentBg: string;
    accentHex: string;
    craftHeadline: string;
    craftBody: string;
  }
> = {
  app_kintex_store: {
    brandTitle: 'KinTex Flagship Store',
    heroKicker: 'Precision Desk & Acoustic Hardware',
    heroHeadline: 'Machined Instruments for Focused Studios',
    heroSubtitle:
      'CNC-anodized aluminum keyboards, bi-amplified reference monitors, and spun-bronze task lighting engineered for daily permanence.',
    heroCta: 'Shop Hardware',
    accentText: 'text-[#D49A45]',
    accentBg: 'bg-[#D49A45] hover:bg-[#E0AA5B] text-[#0B0D10]',
    accentHex: '#D49A45',
    craftHeadline: 'Tolerance & Material Permanence',
    craftBody:
      'Every enclosure is milled from solid 6063 billet aluminum or spun architectural bronze, paired with serviceable modular internals.',
  },
  app_vespera_home: {
    brandTitle: 'Vespera Home & Living',
    heroKicker: 'Botanical Apothecary & Stoneware',
    heroHeadline: 'Quiet Rituals in Clay, Glass & Cedar',
    heroSubtitle:
      'Small-batch cold-pressed botanicals, high-fire celadon stoneware carafes, and Nordic flax textiles crafted for restorative spaces.',
    heroCta: 'Explore Collection',
    accentText: 'text-[#84B396]',
    accentBg: 'bg-[#84B396] hover:bg-[#95C2A7] text-[#0B0D10]',
    accentHex: '#84B396',
    craftHeadline: 'Small-Batch Botanical Provenance',
    craftBody:
      'Formulated without synthetic stabilizers in UV-filtering smoked glass and fired stoneware vessels designed to be refilled.',
  },
};

export const StorefrontView: React.FC<StorefrontViewProps> = ({
  appId,
  appMeta,
  onRefreshDashboard,
}) => {
  const agent = getStoreAgent(appId);
  const copy = STORE_COPY[appId];

  const [showDevPanel, setShowDevPanel] = useState(true);
  const [showAppDashboard, setShowAppDashboard] = useState(false);
  const [dashboardRefreshTick, setDashboardRefreshTick] = useState(0);
  const [connected, setConnected] = useState<boolean>(appMeta?.connected ?? false);
  const [connecting, setConnecting] = useState(false);
  const [activeFault, setActiveFault] = useState<StoreFaultType>(
    appMeta?.faultState.activeFault ?? 'none'
  );
  const [persistentFault, setPersistentFault] = useState<boolean>(
    appMeta?.faultState.persistent ?? false
  );

  const [products, setProducts] = useState<StoreProductDTO[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedProduct, setSelectedProduct] = useState<StoreProductDTO | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<string>('');

  const [cartItems, setCartItems] = useState<CartItemDTO[]>([]);
  const [cartSubtotal, setCartSubtotal] = useState<number>(0);
  const [cartOpen, setCartOpen] = useState(false);
  const [addingToCartId, setAddingToCartId] = useState<string | null>(null);
  const [updatingCartItemId, setUpdatingCartItemId] = useState<string | null>(null);

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [checkingOut, setCheckingOut] = useState(false);
  const [completedOrderPopup, setCompletedOrderPopup] = useState<{
    order: OrderDTO;
    recoveredAttempts?: number;
  } | null>(null);

  const [latestStageEvent, setLatestStageEvent] = useState<RecoveryStageEvent | null>(null);
  const [storeError, setStoreError] = useState<string | null>(null);
  const [storeNotice, setStoreNotice] = useState<string | null>(null);
  const [bagAddedPopup, setBagAddedPopup] = useState<{
    productName: string;
    variant: string;
    price: number;
    bagCount: number;
    recoveredAttempts?: number;
  } | null>(null);
  const [busyFault, setBusyFault] = useState<string | null>(null);

  // Per-product recovered fallback image map & broken image flags
  const [fallbackImageMap, setFallbackImageMap] = useState<Record<string, string>>({});
  const [brokenImageMap, setBrokenImageMap] = useState<Record<string, boolean>>({});
  const [mediaRevision, setMediaRevision] = useState<number>(0);

  const actionInFlightRef = useRef<boolean>(false);
  const imageRecoveryPromiseRef = useRef<{ rev: number; promise: Promise<void> } | null>(null);

  // Subscribe to SDK stage transitions for every request (catalog, search, cart, checkout, media)
  useEffect(() => {
    agent.setOnStageChange((ev) => {
      setLatestStageEvent(ev);
    });
    return () => {
      agent.setOnStageChange(undefined);
    };
  }, [agent]);

  // Allow Escape key to close the Shopping Bag drawer or confirmation popups cleanly
  useEffect(() => {
    if (!cartOpen && !completedOrderPopup && !bagAddedPopup) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (completedOrderPopup) {
          setCompletedOrderPopup(null);
        } else if (bagAddedPopup) {
          setBagAddedPopup(null);
        } else {
          setCartOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cartOpen, completedOrderPopup, bagAddedPopup]);

  // Sync external metadata from Socket.IO / parent without clobbering in-flight actions
  useEffect(() => {
    if (appMeta && !actionInFlightRef.current) {
      setConnected(appMeta.connected);
      setActiveFault(appMeta.faultState.activeFault);
      setPersistentFault(appMeta.faultState.persistent);
      agent.syncConnectedState(appMeta.connected, appMeta.policy);
    }
    if (appMeta) {
      setDashboardRefreshTick((t) => t + 1);
    }
  }, [appMeta, agent]);

  useEffect(() => {
    if (latestStageEvent) {
      setDashboardRefreshTick((t) => t + 1);
    }
  }, [latestStageEvent]);

  const loadCatalog = useCallback(
    async (cat = categoryFilter) => {
      setLoadingProducts(true);
      setStoreError(null);
      const url = `/api/stores/${appId}/products${cat !== 'All' ? `?category=${encodeURIComponent(cat)}` : ''}`;
      const result = await agent.fetchWithHealing<{ products: StoreProductDTO[] }>(url);
      setLoadingProducts(false);

      if (result.ok && result.data) {
        setProducts(result.data.products);
        setStoreError(null);
        if (result.recovered) {
          setStoreNotice(
            `KinTex recovered catalog request (${result.strategyUsed?.replace(/_/g, ' ')}) in ${result.attempts} attempt(s).`
          );
          setActiveFault('none');
        }
        onRefreshDashboard();
      } else {
        setStoreError(result.errorMessage || `Catalog API failed (HTTP ${result.status})`);
        onRefreshDashboard();
      }
    },
    [agent, appId, categoryFilter, onRefreshDashboard]
  );

  const loadCart = useCallback(async () => {
    const res = await fetch(`/api/stores/${appId}/cart`, { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      setCartItems(data.items || []);
      setCartSubtotal(data.subtotal || 0);
    }
  }, [appId]);

  useEffect(() => {
    loadCatalog('All');
    loadCart();
  }, [appId]);

  const recoverBrokenImages = useCallback(
    async (targetProduct?: StoreProductDTO) => {
      const rep = targetProduct || products[0];
      if (!rep) return;

      const currentRev = mediaRevision;
      if (imageRecoveryPromiseRef.current?.rev === currentRev) {
        return imageRecoveryPromiseRef.current.promise;
      }

      const task = (async () => {
        const brokenUrl = `/api/stores/${appId}/media/${rep.id}`;
        const outcome = await agent.handleImageFailure(brokenUrl, rep.name, copy.accentHex);

        if (outcome.recovered && outcome.fallbackSrc) {
          if (outcome.restoredOriginal) {
            // Original server media endpoint recovered — reload original product photos across all cards
            setFallbackImageMap({});
            setBrokenImageMap({});
            setMediaRevision((r) => r + 1);
            setActiveFault('none');
            setStoreError(null);
            setStoreNotice('KinTex detected missing media (404), verified origin recovery, and restored all product images.');
          } else {
            const nextMap: Record<string, string> = {};
            for (const p of products) {
              nextMap[p.id] = outcome.fallbackSrc;
            }
            setFallbackImageMap(nextMap);
            setBrokenImageMap({});
            setActiveFault('none');
            setStoreError(null);
            setStoreNotice('KinTex recovered missing product media using a verified fallback asset.');
          }
        } else {
          const brokenAll: Record<string, boolean> = {};
          for (const p of products) {
            brokenAll[p.id] = true;
          }
          if (targetProduct) brokenAll[targetProduct.id] = true;
          setBrokenImageMap(brokenAll);
          setStoreError(
            `Missing product image (HTTP 404) for ${rep.name}. Connect KinTex or restore normal operation.`
          );
        }
        onRefreshDashboard();
      })();

      imageRecoveryPromiseRef.current = { rev: currentRev, promise: task };
      try {
        await task;
      } finally {
        if (imageRecoveryPromiseRef.current?.rev === currentRev) {
          imageRecoveryPromiseRef.current = null;
        }
      }
    },
    [agent, appId, copy.accentHex, mediaRevision, onRefreshDashboard, products]
  );

  const handleConnectToggle = async () => {
    setConnecting(true);
    actionInFlightRef.current = true;
    setStoreNotice(null);
    try {
      if (connected) {
        const res = await agent.disconnect();
        setConnected(res.connected);
        setStoreNotice('KinTex disconnected for this store. Future faults will remain unresolved.');
      } else {
        const res = await agent.connect();
        setConnected(res.connected);
        if (res.ok) {
          agent.resetCircuits();
          setStoreNotice('KinTex SDK authenticated and active for this store.');
          if (activeFault === 'missing_image' || Object.values(brokenImageMap).some(Boolean)) {
            await recoverBrokenImages(products[0]);
          } else if (
            activeFault === 'http_500' ||
            activeFault === 'network_timeout' ||
            activeFault === 'timeout'
          ) {
            await loadCatalog(categoryFilter);
          }
        } else if (res.error) {
          setStoreError(res.error);
        }
      }
    } finally {
      actionInFlightRef.current = false;
      setConnecting(false);
      onRefreshDashboard();
    }
  };

  const handleSearch = async (e?: React.FormEvent, overrideQuery?: string) => {
    if (e) e.preventDefault();
    const q = overrideQuery !== undefined ? overrideQuery : searchQuery;
    setStoreError(null);
    setStoreNotice(null);

    const url = `/api/stores/${appId}/search?q=${encodeURIComponent(q)}`;
    const result = await agent.fetchWithHealing<{ products: StoreProductDTO[] }>(url);

    if (result.ok && result.data) {
      setProducts(result.data.products);
      if (result.recovered) {
        setStoreNotice(
          `KinTex recovered search API (${result.strategyUsed?.replace(/_/g, ' ')}) after ${result.attempts} attempt(s).`
        );
        setActiveFault('none');
      }
      onRefreshDashboard();
    } else {
      setStoreError(result.errorMessage || 'Search API failure');
      onRefreshDashboard();
    }
  };

  const handleAddToCart = async (product: StoreProductDTO, variant?: string) => {
    setAddingToCartId(product.id);
    setStoreError(null);
    setStoreNotice(null);

    const idempotencyKey = `cart_${appId}_${product.id}_${Date.now()}`;
    const result = await agent.fetchWithHealing<{ items: CartItemDTO[]; subtotal: number }>(
      `/api/stores/${appId}/cart/items`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        idempotencyKey,
        body: JSON.stringify({
          productId: product.id,
          variant: variant || product.variants[0],
          quantity: 1,
        }),
      }
    );

    setAddingToCartId(null);

    if (result.ok && result.data) {
      setCartItems(result.data.items);
      setCartSubtotal(result.data.subtotal);
      const nextCount = result.data.items.reduce((sum, item) => sum + item.quantity, 0);
      setBagAddedPopup({
        productName: product.name,
        variant: variant || product.variants[0],
        price: product.price,
        bagCount: nextCount,
        recoveredAttempts: result.recovered ? result.attempts : undefined,
      });

      if (result.recovered) {
        setStoreNotice(
          `Item added to bag successfully! · KinTex safely retried cart mutation using Idempotency-Key (${result.attempts} attempts).`
        );
        setActiveFault('none');
      } else {
        setStoreNotice('Item added to bag successfully!');
      }
      onRefreshDashboard();
    } else {
      setStoreError(result.errorMessage || 'Cart API failed while adding item.');
      onRefreshDashboard();
    }
  };

  const handleUpdateQty = async (itemId: string, nextQty: number) => {
    setUpdatingCartItemId(itemId);
    setStoreError(null);
    setStoreNotice(null);
    try {
      if (nextQty <= 0) {
        const res = await fetch(`/api/stores/${appId}/cart/items/${itemId}`, { method: 'DELETE' });
        if (res.ok) {
          const data = await res.json();
          setCartItems(data.items);
          setCartSubtotal(data.subtotal);
        } else {
          setStoreError('Unable to remove item from your bag right now.');
        }
        return;
      }
      const result = await agent.fetchWithHealing<{ items: CartItemDTO[]; subtotal: number }>(
        `/api/stores/${appId}/cart/items/${itemId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          idempotencyKey: `qty_${itemId}_${nextQty}_${Date.now()}`,
          body: JSON.stringify({ quantity: nextQty }),
        }
      );
      if (result.ok && result.data) {
        setCartItems(result.data.items);
        setCartSubtotal(result.data.subtotal);
        if (result.recovered) {
          setStoreNotice(
            `KinTex recovered cart quantity update (${result.strategyUsed?.replace(/_/g, ' ')}) in ${result.attempts} attempt(s).`
          );
          setActiveFault('none');
        }
      } else {
        setStoreError(result.errorMessage || 'Failed to update cart quantity');
      }
      onRefreshDashboard();
    } finally {
      setUpdatingCartItemId(null);
    }
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckingOut(true);
    setStoreError(null);
    const idempotencyKey = `checkout_${appId}_${Date.now()}`;
    const result = await agent.fetchWithHealing<{
      ok: boolean;
      order: OrderDTO;
    }>(
      `/api/stores/${appId}/checkout`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        idempotencyKey,
        body: JSON.stringify({ customerName, customerEmail, shippingAddress }),
      }
    );
    setCheckingOut(false);

    if (result.ok && result.data?.order) {
      setCartItems([]);
      setCartSubtotal(0);
      setCustomerName('');
      setCustomerEmail('');
      setShippingAddress('');
      setCartOpen(false);
      setStoreNotice(null);
      if (result.recovered) {
        setActiveFault('none');
      }
      setCompletedOrderPopup({
        order: result.data.order,
        recoveredAttempts: result.recovered ? result.attempts : undefined,
      });
      onRefreshDashboard();
    } else {
      setStoreError(result.errorMessage || 'Checkout request failed');
      onRefreshDashboard();
    }
  };

  const handleImageLoadError = async (product: StoreProductDTO) => {
    if (fallbackImageMap[product.id] || brokenImageMap[product.id]) return;
    await recoverBrokenImages(product);
  };

  // Trigger a real controlled fault on this store and exercise the corresponding endpoint via the SDK!
  const handleTriggerFault = async (fault: StoreFaultType | 'restore') => {
    setBusyFault(fault);
    actionInFlightRef.current = true;
    setStoreError(null);
    setStoreNotice(null);
    setLatestStageEvent(null);

    try {
      // Ensure agent state matches current connection state and reset circuit breakers for fresh transient simulations
      agent.syncConnectedState(connected, appMeta?.policy);
      if (fault !== 'repeated_failure') {
        agent.resetCircuits();
      }

      const res = await fetch(`/api/stores/${appId}/faults`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fault,
          persistent: fault === 'repeated_failure',
        }),
      });
      const data = await res.json();
      setActiveFault(data.faultState?.activeFault ?? 'none');
      setPersistentFault(Boolean(data.faultState?.persistent));

      if (fault === 'restore') {
        agent.resetCircuits();
        setFallbackImageMap({});
        setBrokenImageMap({});
        imageRecoveryPromiseRef.current = null;
        setMediaRevision((r) => r + 1);
        setStoreError(null);
        setStoreNotice('Normal operation restored and circuit breakers reset.');
        await loadCatalog(categoryFilter);
        return;
      }

      // Immediately execute the live store workflow that triggers the injected fault
      if (fault === 'http_500' || fault === 'network_timeout' || fault === 'timeout' || fault === 'repeated_failure') {
        await loadCatalog(categoryFilter);
      } else if (fault === 'cart_failure') {
        const target = products[0];
        if (target) {
          await handleAddToCart(target, target.variants[0]);
        }
      } else if (fault === 'missing_image') {
        setFallbackImageMap({});
        setBrokenImageMap({});
        imageRecoveryPromiseRef.current = null;
        setMediaRevision((r) => r + 1);
      }
    } finally {
      actionInFlightRef.current = false;
      setBusyFault(null);
      onRefreshDashboard();
    }
  };

  const categories = ['All', ...Array.from(new Set(products.map((p) => p.category)))];
  const cartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
      {/* Store Sub-Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 mb-6 border-b border-white/[0.08]">
        <div>
          <h1 className="text-xl font-semibold text-[#EEF1F5] tracking-tight">
            {copy.brandTitle}
          </h1>
          <p className="text-xs text-[#98A2B3] mt-0.5">{copy.heroKicker}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          <form onSubmit={(e) => handleSearch(e)} className="relative flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-[#98A2B3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search products or SKU..."
              className="w-full sm:w-64 pl-9 pr-3 py-2 text-xs rounded-lg bg-[#14181F] border border-white/[0.09] text-[#EEF1F5] placeholder-[#6B7485] focus:outline-none focus:border-[#D49A45]/60"
            />
          </form>

          <button
            type="button"
            onClick={() => setShowDevPanel((s) => !s)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showDevPanel
                ? 'bg-[#1D222B] border-[#D49A45]/45 text-[#E8BC77]'
                : 'bg-[#14181F] border-white/[0.09] text-[#C5CCD9] hover:text-[#EEF1F5]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {showDevPanel ? 'Hide Dev Controls' : 'Developer Controls'}
          </button>

          <button
            type="button"
            onClick={() => setShowAppDashboard((s) => !s)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showAppDashboard
                ? 'bg-[#16231C] border-[#84B396]/45 text-[#9FD0B2]'
                : 'bg-[#14181F] border-white/[0.09] text-[#C5CCD9] hover:text-[#EEF1F5]'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            {showAppDashboard ? 'Hide Dashboard' : 'Developer Dashboard'}
          </button>

          <button
            type="button"
            onClick={() => {
              setStoreError(null);
              setStoreNotice(null);
              setCartOpen(true);
              loadCart();
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${copy.accentBg}`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Bag ({cartCount})</span>
          </button>
        </div>
      </div>

      {/* Independent Developer Fault & KinTex SDK Panel */}
      {showDevPanel && (
        <KinTexDeveloperPanel
          appId={appId}
          storeName={copy.brandTitle}
          connected={connected}
          connecting={connecting}
          activeFault={activeFault}
          persistentFault={persistentFault}
          latestStageEvent={latestStageEvent}
          lastErrorBanner={storeError}
          onConnectToggle={handleConnectToggle}
          onTriggerFault={handleTriggerFault}
          busyFault={busyFault}
        />
      )}

      {/* Application-Specific Developer Dashboard (Analytics, Frequent Errors, Reports, AI Insights) */}
      {showAppDashboard && (
        <AppDeveloperDashboard
          appId={appId}
          storeName={copy.brandTitle}
          connected={connected}
          refreshTrigger={dashboardRefreshTick}
        />
      )}

      {/* Storefront Error / Recovery Feedback Banner */}
      {storeError && (
        <div
          role="alert"
          className="mb-6 rounded-xl px-4 py-3.5 bg-[#261517] border border-[#C95D5D]/45 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-4 h-4 text-[#C95D5D] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#F4D0D0]">
                Storefront Service Disruption
              </p>
              <p className="text-xs text-[#DFB2B2] mt-0.5">{storeError}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadCatalog(categoryFilter)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#351E21] hover:bg-[#43262A] text-[#F5D6D6] cursor-pointer"
            >
              Retry Request
            </button>
            <button
              type="button"
              onClick={() => handleTriggerFault('restore')}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#18241E] hover:bg-[#203028] text-[#84B396] cursor-pointer"
            >
              Restore Normal
            </button>
          </div>
        </div>
      )}

      {storeNotice && !storeError && (
        <div className="mb-6 rounded-xl px-4 py-3 bg-[#15221B] border border-[#84B396]/35 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-[#BCE2CA]">
            <CheckCircle2 className="w-4 h-4 text-[#84B396] shrink-0" />
            <span>{storeNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setStoreNotice(null)}
            className="text-[#84B396] hover:text-white cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Storefront Hero Section */}
      <section className="kx-surface rounded-2xl overflow-hidden mb-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-6 p-8 sm:p-10 flex flex-col justify-center">
            <span className={`text-xs font-medium tracking-wide ${copy.accentText}`}>
              {copy.heroKicker}
            </span>
            <h2 className="text-3xl sm:text-4xl font-semibold text-[#EEF1F5] tracking-tight mt-3 leading-[1.15]">
              {copy.heroHeadline}
            </h2>
            <p className="text-sm sm:text-base text-[#98A2B3] mt-4 leading-relaxed max-w-xl">
              {copy.heroSubtitle}
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-4">
              <a
                href={`#catalog-${appId}`}
                className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors ${copy.accentBg}`}
              >
                <span>{copy.heroCta}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </a>
              <span className="text-xs text-[#98A2B3]">
                Complimentary shipping on orders over $250
              </span>
            </div>
          </div>

          <div className="lg:col-span-6 relative min-h-[260px] lg:min-h-[340px] bg-[#0E1116]">
            {products[0] &&
              (brokenImageMap[products[0].id] && !fallbackImageMap[products[0].id] ? (
                <div className="w-full h-full min-h-[260px] flex flex-col items-center justify-center p-6 text-center bg-[#1B1214]">
                  <AlertCircle className="w-8 h-8 text-[#C95D5D] mb-2" />
                  <p className="text-xs font-semibold text-[#F4D0D0]">
                    Featured Product Media Unavailable (HTTP 404)
                  </p>
                  <p className="text-[11px] text-[#C59595] mt-1">
                    {products[0].name} · KinTex disconnected
                  </p>
                </div>
              ) : (
                <img
                  src={
                    fallbackImageMap[products[0].id] ||
                    `${products[0].imageUrl}?rev=${mediaRevision}`
                  }
                  alt={products[0].name}
                  referrerPolicy="no-referrer"
                  onError={() => handleImageLoadError(products[0])}
                  className="w-full h-full object-cover lg:absolute lg:inset-0"
                />
              ))}
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D10]/70 via-transparent to-transparent pointer-events-none" />
          </div>
        </div>
      </section>

      {/* Category Filters & Catalog Grid */}
      <section id={`catalog-${appId}`} className="mb-12">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <h3 className="text-lg font-semibold text-[#EEF1F5]">Featured Collection</h3>
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#14181F] border border-white/[0.08]">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategoryFilter(cat);
                  loadCatalog(cat);
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-[#222833] text-[#EEF1F5]'
                    : 'text-[#98A2B3] hover:text-[#EEF1F5]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {loadingProducts ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="kx-surface rounded-xl overflow-hidden animate-pulse h-[380px]"
              />
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="kx-surface rounded-xl p-10 text-center">
            <p className="text-sm font-medium text-[#EEF1F5]">No products matched your query</p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCategoryFilter('All');
                loadCatalog('All');
              }}
              className="mt-4 px-4 py-2 rounded-lg text-xs font-medium bg-[#1D222B] text-[#EEF1F5] cursor-pointer"
            >
              Reset Catalog View
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {products.map((product) => {
              const isBroken = brokenImageMap[product.id] && !fallbackImageMap[product.id];
              const imgSrc =
                fallbackImageMap[product.id] || `${product.imageUrl}?rev=${mediaRevision}`;
              return (
                <article
                  key={product.id}
                  className="kx-surface rounded-xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedProduct(product);
                      setSelectedVariant(product.variants[0]);
                    }}
                    className="relative aspect-[4/3] w-full bg-[#0F1218] overflow-hidden cursor-pointer block text-left"
                  >
                    {isBroken ? (
                      <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-[#1B1214] border-b border-[#C95D5D]/30">
                        <AlertCircle className="w-7 h-7 text-[#C95D5D] mb-2" />
                        <p className="text-xs font-semibold text-[#F4D0D0]">
                          Media Load Failed (HTTP 404)
                        </p>
                        <p className="text-[11px] text-[#C59595] mt-1">
                          {product.name} · KinTex disconnected
                        </p>
                      </div>
                    ) : (
                      <img
                        src={imgSrc}
                        alt={product.name}
                        referrerPolicy="no-referrer"
                        onError={() => handleImageLoadError(product)}
                        className="w-full h-full object-cover"
                      />
                    )}
                  </button>

                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#98A2B3]">
                        <span>{product.category}</span>
                        <span className="font-mono-tabular">{product.sku}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedProduct(product);
                          setSelectedVariant(product.variants[0]);
                        }}
                        className="text-left mt-1.5 block cursor-pointer"
                      >
                        <h4 className="text-base font-semibold text-[#EEF1F5] hover:underline">
                          {product.name}
                        </h4>
                      </button>
                      <p className="text-xs text-[#98A2B3] mt-1.5 line-clamp-2 leading-relaxed">
                        {product.tagline}
                      </p>
                    </div>

                    <div className="pt-4 mt-4 border-t border-white/[0.06] flex items-center justify-between gap-3">
                      <span className="font-mono-tabular text-base font-semibold text-[#EEF1F5]">
                        ${product.price.toFixed(2)}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedProduct(product);
                            setSelectedVariant(product.variants[0]);
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1B2029] hover:bg-[#232934] text-[#D0D6E0] cursor-pointer whitespace-nowrap"
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddToCart(product)}
                          disabled={addingToCartId === product.id}
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${copy.accentBg}`}
                        >
                          {addingToCartId === product.id ? 'Adding...' : 'Add to Bag'}
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Store Craftsmanship Section */}
      <section className="kx-surface rounded-2xl p-8 mb-6">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-7">
            <h3 className="text-lg font-semibold text-[#EEF1F5]">{copy.craftHeadline}</h3>
            <p className="text-sm text-[#98A2B3] mt-2 leading-relaxed max-w-2xl">
              {copy.craftBody}
            </p>
          </div>
          <div className="md:col-span-5 grid grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 rounded-lg bg-[#111419] border border-white/[0.06]">
              <p className="text-[#98A2B3]">Dispatch</p>
              <p className="text-sm font-semibold text-[#EEF1F5] mt-1">Same-Day Courier</p>
            </div>
            <div className="p-3.5 rounded-lg bg-[#111419] border border-white/[0.06]">
              <p className="text-[#98A2B3]">Warranty</p>
              <p className="text-sm font-semibold text-[#EEF1F5] mt-1">5-Year Coverage</p>
            </div>
          </div>
        </div>
      </section>

      {/* Product Detail Modal */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="kx-surface rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-white/[0.12]">
            <div className="grid grid-cols-1 md:grid-cols-12">
              <div className="md:col-span-6 bg-[#0E1116] aspect-[4/3] md:aspect-auto relative">
                {brokenImageMap[selectedProduct.id] && !fallbackImageMap[selectedProduct.id] ? (
                  <div className="w-full h-full min-h-[240px] flex flex-col items-center justify-center p-6 text-center bg-[#1B1214]">
                    <AlertCircle className="w-7 h-7 text-[#C95D5D] mb-2" />
                    <p className="text-xs font-semibold text-[#F4D0D0]">
                      Media Load Failed (HTTP 404)
                    </p>
                  </div>
                ) : (
                  <img
                    src={
                      fallbackImageMap[selectedProduct.id] ||
                      `${selectedProduct.imageUrl}?rev=${mediaRevision}`
                    }
                    alt={selectedProduct.name}
                    referrerPolicy="no-referrer"
                    onError={() => handleImageLoadError(selectedProduct)}
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
              <div className="md:col-span-6 p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs text-[#98A2B3]">
                        {selectedProduct.category} · {selectedProduct.sku}
                      </p>
                      <h3 className="text-xl font-semibold text-[#EEF1F5] mt-1">
                        {selectedProduct.name}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedProduct(null)}
                      className="p-1.5 rounded-lg text-[#98A2B3] hover:text-white hover:bg-white/[0.06] cursor-pointer"
                      aria-label="Close product details"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="font-mono-tabular text-lg font-semibold text-[#EEF1F5] mt-3">
                    ${selectedProduct.price.toFixed(2)}
                  </p>
                  <p className="text-xs text-[#98A2B3] mt-3 leading-relaxed">
                    {selectedProduct.description}
                  </p>

                  <div className="mt-5">
                    <label className="block text-xs font-medium text-[#C5CCD9] mb-2">
                      Finish / Edition
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {selectedProduct.variants.map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setSelectedVariant(v)}
                          className={`px-3 py-1.5 rounded-lg text-xs border transition-colors cursor-pointer ${
                            selectedVariant === v
                              ? 'bg-[#222833] border-[#D49A45]/60 text-[#EEF1F5]'
                              : 'bg-[#111419] border-white/[0.08] text-[#98A2B3]'
                          }`}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-5 pt-4 border-t border-white/[0.08] space-y-2">
                    {selectedProduct.specs.map((spec) => (
                      <div key={spec.label} className="flex justify-between text-xs">
                        <span className="text-[#98A2B3]">{spec.label}</span>
                        <span className="text-[#EEF1F5] font-medium">{spec.value}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-white/[0.08] flex items-center justify-between gap-3">
                  <span className="text-xs text-[#84B396]">
                    In Stock ({selectedProduct.stock} units)
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await handleAddToCart(selectedProduct, selectedVariant);
                      setSelectedProduct(null);
                    }}
                    className={`px-5 py-2.5 rounded-lg text-xs font-semibold cursor-pointer ${copy.accentBg}`}
                  >
                    Add to Bag
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Slide-Over Cart & Checkout Drawer */}
      {cartOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex justify-end"
          onClick={() => {
            setCartOpen(false);
          }}
          role="presentation"
        >
          <div
            role="dialog"
            aria-label="Shopping Bag"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-[#12151B] border-l border-white/[0.09] h-full flex flex-col shadow-2xl"
          >
            <div className="px-6 py-5 border-b border-white/[0.08] flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-semibold text-[#EEF1F5]">Shopping Bag</h3>
                  <span className="text-xs text-[#98A2B3]">·</span>
                  <span className="font-mono-tabular text-xs text-[#98A2B3]">
                    {cartCount} {cartCount === 1 ? 'item' : 'items'}
                  </span>
                </div>
                <p className="text-xs text-[#98A2B3] mt-0.5">{copy.brandTitle}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCartOpen(false);
                }}
                className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#98A2B3] hover:text-white hover:bg-white/[0.06] cursor-pointer"
                aria-label="Close shopping bag"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {storeError && (
                <div
                  role="alert"
                  className="rounded-lg px-3.5 py-2.5 bg-[#261517] border border-[#C95D5D]/45 flex items-start gap-2.5 text-xs text-[#F4D0D0]"
                >
                  <AlertCircle className="w-4 h-4 text-[#C95D5D] shrink-0 mt-0.5" />
                  <span>{storeError}</span>
                </div>
              )}

              {storeNotice && !storeError && (
                <div className="rounded-lg px-3.5 py-2.5 bg-[#15221B] border border-[#84B396]/35 flex items-start gap-2.5 text-xs text-[#BCE2CA]">
                  <CheckCircle2 className="w-4 h-4 text-[#84B396] shrink-0 mt-0.5" />
                  <span>{storeNotice}</span>
                </div>
              )}

              {cartItems.length === 0 ? (
                <div className="text-center py-14">
                  <ShoppingBag className="w-9 h-9 text-[#4F5868] mx-auto mb-3" />
                  <p className="text-sm font-medium text-[#EEF1F5]">Your bag is empty</p>
                  <p className="text-xs text-[#98A2B3] mt-1 max-w-xs mx-auto">
                    Select an item from {copy.brandTitle} to add products, adjust quantities, or test checkout.
                  </p>
                  <button
                    type="button"
                    onClick={() => setCartOpen(false)}
                    className="mt-5 px-4 py-2 rounded-lg text-xs font-medium bg-[#1C222B] hover:bg-[#252C37] text-[#EEF1F5] border border-white/[0.08] cursor-pointer"
                  >
                    Continue Shopping
                  </button>
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="divide-y divide-white/[0.07]">
                    {cartItems.map((item) => {
                      const isItemUpdating = updatingCartItemId === item.id;
                      const isItemBroken = brokenImageMap[item.productId] && !fallbackImageMap[item.productId];
                      const itemImageSrc =
                        fallbackImageMap[item.productId] || `${item.imageUrl}?rev=${mediaRevision}`;

                      return (
                        <div
                          key={item.id}
                          className="flex gap-4 py-4 first:pt-0"
                        >
                          {isItemBroken ? (
                            <div className="w-20 h-20 rounded-lg bg-[#1B1214] border border-[#C95D5D]/35 flex items-center justify-center shrink-0">
                              <AlertCircle className="w-5 h-5 text-[#C95D5D]" />
                            </div>
                          ) : (
                            <img
                              src={itemImageSrc}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              onError={() => {
                                const prod = products.find((p) => p.id === item.productId);
                                if (prod) handleImageLoadError(prod);
                              }}
                              className="w-20 h-20 rounded-lg object-cover bg-[#0D1015] shrink-0 border border-white/[0.06]"
                            />
                          )}
                          <div className="flex-1 min-w-0 flex flex-col justify-between">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <h4 className="text-sm font-semibold text-[#EEF1F5] truncate">
                                  {item.title}
                                </h4>
                                <p className="text-xs text-[#98A2B3] truncate mt-0.5">{item.variant}</p>
                                <p className="font-mono-tabular text-xs text-[#98A2B3] mt-1">
                                  ${item.price.toFixed(2)} each
                                </p>
                              </div>
                              <div className="text-right shrink-0">
                                <span className="font-mono-tabular text-sm font-semibold text-[#EEF1F5]">
                                  ${(item.price * item.quantity).toFixed(2)}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-3 mt-3">
                              <div className="inline-flex items-center border border-white/[0.1] rounded-lg bg-[#161A22]">
                                <button
                                  type="button"
                                  disabled={isItemUpdating}
                                  onClick={() => handleUpdateQty(item.id, item.quantity - 1)}
                                  className="h-7 w-7 inline-flex items-center justify-center text-[#98A2B3] hover:text-white cursor-pointer disabled:opacity-50"
                                  aria-label={`Decrease quantity of ${item.title}`}
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="px-2.5 text-xs font-mono-tabular text-[#EEF1F5]">
                                  {item.quantity}
                                </span>
                                <button
                                  type="button"
                                  disabled={isItemUpdating}
                                  onClick={() => handleUpdateQty(item.id, item.quantity + 1)}
                                  className="h-7 w-7 inline-flex items-center justify-center text-[#98A2B3] hover:text-white cursor-pointer disabled:opacity-50"
                                  aria-label={`Increase quantity of ${item.title}`}
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>

                              <button
                                type="button"
                                disabled={isItemUpdating}
                                onClick={() => handleUpdateQty(item.id, 0)}
                                className="inline-flex items-center gap-1.5 text-xs text-[#98A2B3] hover:text-[#E59898] cursor-pointer disabled:opacity-50"
                                aria-label={`Remove ${item.title}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Remove</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Order Summary */}
                  <div className="rounded-xl bg-[#161A22] border border-white/[0.08] p-4 space-y-2 text-xs">
                    <div className="flex justify-between text-[#98A2B3]">
                      <span>Items Subtotal ({cartCount})</span>
                      <span className="font-mono-tabular text-[#EEF1F5]">
                        ${cartSubtotal.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#98A2B3]">
                      <span>Shipping</span>
                      <span className="font-mono-tabular text-[#EEF1F5]">
                        {cartSubtotal >= 250 ? 'Free' : '$18.00'}
                      </span>
                    </div>
                    <div className="flex justify-between text-sm font-semibold text-[#EEF1F5] pt-2 border-t border-white/[0.08]">
                      <span>Total Amount</span>
                      <span className="font-mono-tabular">
                        ${(cartSubtotal + (cartSubtotal >= 250 ? 0 : 18)).toFixed(2)}
                      </span>
                    </div>
                  </div>

                  {/* Checkout Form */}
                  <form onSubmit={handleCheckout} className="pt-2 space-y-3 border-t border-white/[0.08]">
                    <h4 className="text-xs font-semibold text-[#EEF1F5] pt-2">
                      Express Checkout Demo
                    </h4>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Full name"
                      className="w-full px-3 py-2.5 rounded-lg text-xs bg-[#171B22] border border-white/[0.09] text-[#EEF1F5] placeholder-[#6B7485]"
                    />
                    <input
                      type="email"
                      required
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="Email address"
                      className="w-full px-3 py-2.5 rounded-lg text-xs bg-[#171B22] border border-white/[0.09] text-[#EEF1F5] placeholder-[#6B7485]"
                    />
                    <input
                      type="text"
                      required
                      value={shippingAddress}
                      onChange={(e) => setShippingAddress(e.target.value)}
                      placeholder="Shipping address"
                      className="w-full px-3 py-2.5 rounded-lg text-xs bg-[#171B22] border border-white/[0.09] text-[#EEF1F5] placeholder-[#6B7485]"
                    />

                    <button
                      type="submit"
                      disabled={checkingOut}
                      className={`w-full py-2.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60 ${copy.accentBg}`}
                    >
                      {checkingOut
                        ? 'Processing Order...'
                        : `Complete Order · $${(cartSubtotal + (cartSubtotal >= 250 ? 0 : 18)).toFixed(2)}`}
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Order Successful Popup Modal (only displayed after successful checkout) */}
      {completedOrderPopup && (
        <div
          className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setCompletedOrderPopup(null)}
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Order Successful"
            onClick={(e) => e.stopPropagation()}
            className="kx-surface rounded-2xl max-w-md w-full p-6 border border-[#84B396]/40 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#15221B] border border-[#84B396]/40 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5 text-[#84B396]" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-[#EEF1F5]">Order Successful!</h3>
                  <p className="text-xs text-[#98A2B3] mt-0.5">
                    {copy.brandTitle} · Order {completedOrderPopup.order.orderNumber}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCompletedOrderPopup(null)}
                className="p-1.5 rounded-lg text-[#98A2B3] hover:text-white hover:bg-white/[0.06] cursor-pointer"
                aria-label="Close order confirmation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#C5CCD9] mt-4 leading-relaxed">
              Thank you, {completedOrderPopup.order.customerName}. Your order has been placed and is
              being prepared for shipment to {completedOrderPopup.order.shippingAddress}.
            </p>

            {completedOrderPopup.recoveredAttempts && (
              <div className="mt-3 rounded-lg px-3 py-2 bg-[#15221B] border border-[#84B396]/30 text-[11px] text-[#BCE2CA]">
                KinTex safely recovered checkout using Idempotency-Key (
                {completedOrderPopup.recoveredAttempts} attempt(s)).
              </div>
            )}

            <div className="mt-4 rounded-xl bg-[#111419] border border-white/[0.08] p-4 space-y-2 text-xs">
              <div className="flex justify-between text-[#98A2B3]">
                <span>Items Ordered</span>
                <span className="font-mono-tabular text-[#EEF1F5]">
                  {completedOrderPopup.order.items.reduce((sum, i) => sum + i.quantity, 0)}
                </span>
              </div>
              <div className="flex justify-between text-[#98A2B3]">
                <span>Subtotal</span>
                <span className="font-mono-tabular text-[#EEF1F5]">
                  ${completedOrderPopup.order.subtotal.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between text-[#98A2B3]">
                <span>Shipping</span>
                <span className="font-mono-tabular text-[#EEF1F5]">
                  {completedOrderPopup.order.shipping === 0
                    ? 'Free'
                    : `$${completedOrderPopup.order.shipping.toFixed(2)}`}
                </span>
              </div>
              <div className="flex justify-between text-sm font-semibold text-[#EEF1F5] pt-2 border-t border-white/[0.08]">
                <span>Total Paid</span>
                <span className="font-mono-tabular">
                  ${completedOrderPopup.order.total.toFixed(2)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setCompletedOrderPopup(null)}
              className={`w-full mt-5 py-2.5 rounded-lg text-xs font-semibold cursor-pointer ${copy.accentBg}`}
            >
              Continue Shopping
            </button>
          </div>
        </div>
      )}
      {/* Add-to-Bag Pop-up Confirmation Modal */}
      {bagAddedPopup && (
        <div
          className="fixed inset-0 z-[60] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setBagAddedPopup(null)}
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Item added to bag"
            onClick={(e) => e.stopPropagation()}
            className="kx-surface rounded-2xl max-w-sm w-full p-6 border border-[#84B396]/40 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#15221B] border border-[#84B396]/40 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5 text-[#84B396]" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-[#EEF1F5]">
                    Item added to bag successfully!
                  </h3>
                  <p className="text-xs text-[#98A2B3] mt-0.5">{copy.brandTitle}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBagAddedPopup(null)}
                className="p-1.5 rounded-lg text-[#98A2B3] hover:text-white hover:bg-white/[0.06] cursor-pointer"
                aria-label="Close popup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 rounded-xl bg-[#111419] border border-white/[0.08] p-3.5 text-xs">
              <p className="font-semibold text-[#EEF1F5]">{bagAddedPopup.productName}</p>
              <div className="flex items-center justify-between gap-2 text-[#98A2B3] mt-1">
                <span>{bagAddedPopup.variant}</span>
                <span className="font-mono-tabular text-[#EEF1F5]">
                  ${bagAddedPopup.price.toFixed(2)}
                </span>
              </div>
            </div>

            {bagAddedPopup.recoveredAttempts && (
              <div className="mt-3 rounded-lg px-3 py-2 bg-[#15221B] border border-[#84B396]/30 text-[11px] text-[#BCE2CA]">
                KinTex safely retried cart mutation using Idempotency-Key (
                {bagAddedPopup.recoveredAttempts} attempt(s)).
              </div>
            )}

            <div className="mt-5 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setBagAddedPopup(null)}
                className="flex-1 py-2.5 px-3 rounded-lg text-xs font-medium bg-[#181D25] hover:bg-[#222833] text-[#EEF1F5] border border-white/[0.1] cursor-pointer"
              >
                Continue Shopping
              </button>
              <button
                type="button"
                onClick={() => {
                  setBagAddedPopup(null);
                  setStoreError(null);
                  setStoreNotice(null);
                  setCartOpen(true);
                  loadCart();
                }}
                className={`flex-1 py-2.5 px-3 rounded-lg text-xs font-semibold cursor-pointer ${copy.accentBg}`}
              >
                View Bag ({bagAddedPopup.bagCount})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
