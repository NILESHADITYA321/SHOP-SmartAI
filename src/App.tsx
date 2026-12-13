import { useEffect, useMemo, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Header, type AppView } from './components/Header.tsx';
import { DiscoverView } from './components/DiscoverView.tsx';
import { ProductDetailView } from './components/ProductDetailView.tsx';
import { CompareView } from './components/CompareView.tsx';
import { WatchlistView } from './components/WatchlistView.tsx';
import { BasketView } from './components/BasketView.tsx';
import { AdvisorView } from './components/AdvisorView.tsx';
import { AdminView } from './components/AdminView.tsx';
import { INITIAL_CATALOG } from './data/catalog.ts';
import {
  createPriceNotification,
  fetchFirestoreCatalogDocs,
  markNotificationRead,
  removeBasketItem,
  removeWatchlistItem,
  subscribeBasket,
  subscribeNotifications,
  subscribeWatchlist,
  updateWatchlistItem,
  upsertBasketItem,
  upsertWatchlistItem,
} from './services/firestoreService.ts';
import { formatINR, getBestOffer } from './utils/priceIntelligence.ts';
import type {
  BasketEntry,
  PriceNotificationEntry,
  Product,
  ProductCategory,
  WatchlistEntry,
} from './types/shopsmart.ts';

interface PopupAlert {
  productId: string;
  productName: string;
  retailerName: string;
  previousPrice: number;
  currentPrice: number;
}

function ShopSmartShell() {
  const { user, profile, authReady, authError, signInWithGoogle } = useAuth();
  const [activeView, setActiveView] = useState<AppView>('discover');
  const [products, setProducts] = useState<Product[]>(INITIAL_CATALOG);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);

  const [compareIds, setCompareIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('shopsmart_compare');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('shopsmart_recent');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [localBasket, setLocalBasket] = useState<BasketEntry[]>(() => {
    try {
      const saved = localStorage.getItem('shopsmart_basket');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [firestoreWatchlist, setFirestoreWatchlist] = useState<WatchlistEntry[]>([]);
  const [firestoreNotifications, setFirestoreNotifications] = useState<PriceNotificationEntry[]>([]);
  const [firestoreBasket, setFirestoreBasket] = useState<BasketEntry[]>([]);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [popupAlert, setPopupAlert] = useState<PopupAlert | null>(null);

  // Load live catalog from Express backend + merge any Firestore catalog additions
  useEffect(() => {
    let active = true;
    async function loadCatalog() {
      try {
        const resp = await fetch('/api/catalog');
        if (resp.ok) {
          const data = await resp.json();
          if (active && Array.isArray(data.products) && data.products.length > 0) {
            setProducts(data.products);
          }
        }
      } catch {
        // Initial bundled catalog remains available
      }

      try {
        const fsDocs = await fetchFirestoreCatalogDocs();
        if (!active || fsDocs.length === 0) return;
        setProducts((prev) => {
          const map = new Map(prev.map((p) => [p.id, p]));
          for (const d of fsDocs) {
            if (!map.has(d.id)) {
              map.set(d.id, {
                id: d.id,
                name: d.name,
                brand: d.brand,
                category: d.category as ProductCategory,
                modelNumber: d.modelNumber,
                description: d.description,
                imageUrl: d.imageUrl,
                mrp: d.mrp,
                rating: 4.6,
                reviewCount: 1,
                popularityScore: 70,
                status: d.status,
                offers: [
                  {
                    retailerId: 'amazon',
                    retailerName: 'Amazon India',
                    currentPrice: d.lowestPrice,
                    originalMrp: d.mrp,
                    inStock: true,
                    sellerName: 'Verified Store',
                    sellerRating: 4.8,
                    deliveryFee: 0,
                    deliveryEta: '2 days',
                    productUrl: 'https://www.amazon.in',
                    lastUpdatedMinutesAgo: 5,
                  },
                ],
                priceHistory: [
                  {
                    date: '2026-12-07',
                    amazon: d.averagePrice,
                    flipkart: d.averagePrice,
                    croma: d.highestPrice,
                    reliance: d.highestPrice,
                    lowest: d.averagePrice,
                  },
                  {
                    date: '2026-12-13',
                    amazon: d.lowestPrice,
                    flipkart: d.averagePrice,
                    croma: d.averagePrice,
                    reliance: d.highestPrice,
                    lowest: d.lowestPrice,
                  },
                ],
                specs: { Model: d.modelNumber, Brand: d.brand },
                compatibleWith: [],
                reviews: [],
              });
            }
          }
          return Array.from(map.values());
        });
      } catch {
        // Public catalog rules or offline fallback
      }
    }
    loadCatalog();
    return () => {
      active = false;
    };
  }, []);

  // Auth-gated Firestore real-time subscriptions
  useEffect(() => {
    if (!authReady || !user) {
      setFirestoreWatchlist([]);
      setFirestoreNotifications([]);
      setFirestoreBasket([]);
      return;
    }

    const unsubWatch = subscribeWatchlist(
      user.uid,
      setFirestoreWatchlist,
      (err) => setRuntimeError(err.message),
    );
    const unsubNotifs = subscribeNotifications(
      user.uid,
      setFirestoreNotifications,
      (err) => setRuntimeError(err.message),
    );
    const unsubBasket = subscribeBasket(
      user.uid,
      setFirestoreBasket,
      (err) => setRuntimeError(err.message),
    );

    return () => {
      unsubWatch();
      unsubNotifs();
      unsubBasket();
    };
  }, [authReady, user]);

  useEffect(() => {
    localStorage.setItem('shopsmart_compare', JSON.stringify(compareIds));
  }, [compareIds]);

  useEffect(() => {
    localStorage.setItem('shopsmart_recent', JSON.stringify(recentlyViewedIds));
  }, [recentlyViewedIds]);

  useEffect(() => {
    localStorage.setItem('shopsmart_basket', JSON.stringify(localBasket));
  }, [localBasket]);

  const activeBasket = user ? firestoreBasket : localBasket;
  const watchlistIds = useMemo(
    () => new Set(firestoreWatchlist.map((w) => w.productId)),
    [firestoreWatchlist],
  );
  const unreadNotifications = useMemo(
    () => firestoreNotifications.filter((n) => !n.isRead).length,
    [firestoreNotifications],
  );

  const selectedProduct = useMemo(
    () => (selectedProductId ? products.find((p) => p.id === selectedProductId) ?? null : null),
    [products, selectedProductId],
  );

  const handleSelectProduct = (product: Product) => {
    setSelectedProductId(product.id);
    setActiveView('discover');
    setRecentlyViewedIds((prev) => [product.id, ...prev.filter((id) => id !== product.id)].slice(0, 8));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleCompare = (productId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(productId)) return prev.filter((id) => id !== productId);
      if (prev.length >= 4) return [...prev.slice(1), productId];
      return [...prev, productId];
    });
  };

  const handleAddToBasket = async (product: Product, quantity?: number) => {
    const existing = activeBasket.find((b) => b.productId === product.id);
    const nextQty = quantity ?? (existing ? existing.quantity + 1 : 1);
    if (user) {
      await upsertBasketItem(user.uid, product, nextQty);
    } else {
      setLocalBasket((prev) => {
        const found = prev.find((b) => b.productId === product.id);
        if (found) {
          return prev.map((b) =>
            b.productId === product.id ? { ...b, quantity: nextQty } : b,
          );
        }
        return [
          ...prev,
          {
            id: product.id,
            userId: 'guest',
            productId: product.id,
            productName: product.name,
            quantity: nextQty,
          },
        ];
      });
    }
  };

  const handleRemoveBasketItem = async (productId: string) => {
    if (user) {
      await removeBasketItem(user.uid, productId);
    } else {
      setLocalBasket((prev) => prev.filter((b) => b.productId !== productId));
    }
  };

  const handleQuickWatchlist = async (product: Product) => {
    if (!user) {
      await signInWithGoogle();
      return;
    }
    const best = getBestOffer(product);
    const existing = firestoreWatchlist.find((w) => w.productId === product.id);
    if (existing) {
      await removeWatchlistItem(user.uid, existing.id);
    } else {
      const target = Math.round((best.currentPrice * 0.93) / 100) * 100;
      await upsertWatchlistItem(user.uid, product, {
        targetPrice: target,
        preferredRetailer: 'Any Retailer',
        alertEnabled: true,
        minDropPercent: 5,
      });
    }
  };

  const handleSaveWatchlist = async (
    product: Product,
    targetPrice: number,
    preferredRetailer: string,
    minDropPercent: number,
  ) => {
    if (!user) return;
    await upsertWatchlistItem(user.uid, product, {
      targetPrice,
      preferredRetailer,
      alertEnabled: true,
      minDropPercent,
    });
  };

  const evaluatePriceDropsAndNotify = async (
    updatedProducts: Product[],
    drops: {
      productId: string;
      productName: string;
      retailerName: string;
      previousPrice: number;
      newPrice: number;
    }[],
  ) => {
    if (drops.length > 0) {
      const top = drops[0];
      setPopupAlert({
        productId: top.productId,
        productName: top.productName,
        retailerName: top.retailerName,
        previousPrice: top.previousPrice,
        currentPrice: top.newPrice,
      });
      if (user) {
        await createPriceNotification(user.uid, {
          productId: top.productId,
          productName: top.productName,
          retailerName: top.retailerName,
          notificationType: 'price_drop',
          message: `Price dropped by ${formatINR(top.previousPrice - top.newPrice)} at ${top.retailerName}.`,
          previousPrice: top.previousPrice,
          detectedPrice: top.newPrice,
        });
      }
    }

    if (!user) return;
    for (const item of firestoreWatchlist) {
      if (!item.alertEnabled) continue;
      const prod = updatedProducts.find((p) => p.id === item.productId);
      if (!prod) continue;
      const best = getBestOffer(prod);
      if (best.currentPrice <= item.targetPrice) {
        setPopupAlert({
          productId: prod.id,
          productName: prod.name,
          retailerName: best.retailerName,
          previousPrice: item.currentLowestPrice,
          currentPrice: best.currentPrice,
        });
        await createPriceNotification(user.uid, {
          productId: prod.id,
          productName: prod.name,
          retailerName: best.retailerName,
          notificationType: 'target_reached',
          message: `Target price ${formatINR(item.targetPrice)} reached at ${best.retailerName}.`,
          previousPrice: item.currentLowestPrice,
          detectedPrice: best.currentPrice,
        });
        if (
          profile?.notifyBrowser &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          new Notification(`ShopSmart Alert: ${prod.name}`, {
            body: `Now ${formatINR(best.currentPrice)} at ${best.retailerName}`,
          });
        }
      }
    }
  };

  const handleRefreshLivePrice = async (productId?: string) => {
    const resp = await fetch('/api/prices/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(productId ? { productId } : {}),
    });
    if (!resp.ok) return;
    const data = await resp.json();
    if (Array.isArray(data.products)) {
      setProducts(data.products);
      await evaluatePriceDropsAndNotify(data.products, data.priceDrops ?? []);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      <Header
        activeView={activeView}
        onNavigate={(view) => {
          setActiveView(view);
          if (view !== 'discover') setSelectedProductId(null);
        }}
        compareCount={compareIds.length}
        watchlistCount={firestoreWatchlist.length}
        basketCount={activeBasket.reduce((acc, item) => acc + item.quantity, 0)}
        unreadNotifications={unreadNotifications}
      />

      {(authError || runtimeError) && (
        <div className="max-w-7xl mx-auto w-full px-6 pt-4">
          <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl px-4 py-3 flex items-center justify-between gap-4">
            <span>{authError || runtimeError}</span>
            <button
              type="button"
              onClick={() => setRuntimeError(null)}
              className="text-red-800 font-medium cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8">
        {activeView === 'discover' && selectedProduct ? (
          <ProductDetailView
            product={selectedProduct}
            allProducts={products}
            isCompared={compareIds.includes(selectedProduct.id)}
            watchlistItem={firestoreWatchlist.find((w) => w.productId === selectedProduct.id)}
            onBack={() => setSelectedProductId(null)}
            onSelectProduct={handleSelectProduct}
            onToggleCompare={handleToggleCompare}
            onSaveWatchlist={handleSaveWatchlist}
            onAddToBasket={(p) => handleAddToBasket(p)}
            onRefreshLivePrice={(id) => handleRefreshLivePrice(id)}
          />
        ) : activeView === 'discover' ? (
          <DiscoverView
            products={products}
            recentlyViewedIds={recentlyViewedIds}
            compareIds={compareIds}
            watchlistProductIds={watchlistIds}
            preferredCategories={profile?.preferredCategories ?? []}
            onSelectProduct={handleSelectProduct}
            onToggleCompare={handleToggleCompare}
            onQuickWatchlist={handleQuickWatchlist}
            onAddToBasket={(p) => handleAddToBasket(p)}
            onOpenAdvisor={() => setActiveView('advisor')}
          />
        ) : activeView === 'compare' ? (
          <CompareView
            products={products}
            compareIds={compareIds}
            onRemoveCompare={(id) => setCompareIds((prev) => prev.filter((x) => x !== id))}
            onSelectProduct={handleSelectProduct}
            onBrowseCatalog={() => setActiveView('discover')}
          />
        ) : activeView === 'watchlist' ? (
          <WatchlistView
            products={products}
            watchlist={firestoreWatchlist}
            notifications={firestoreNotifications}
            onSelectProduct={handleSelectProduct}
            onUpdateWatchlist={async (itemId, updates) => {
              if (!user) return;
              await updateWatchlistItem(user.uid, itemId, updates);
            }}
            onRemoveWatchlist={async (itemId) => {
              if (!user) return;
              await removeWatchlistItem(user.uid, itemId);
            }}
            onMarkNotificationRead={async (notifId) => {
              if (!user) return;
              await markNotificationRead(user.uid, notifId);
            }}
            onRunPriceCheck={() =>
              handleRefreshLivePrice(
                firestoreWatchlist[0]?.productId ?? products[0]?.id,
              )
            }
          />
        ) : activeView === 'basket' ? (
          <BasketView
            products={products}
            basketItems={activeBasket}
            onUpdateQuantity={(prod, qty) => handleAddToBasket(prod, qty)}
            onRemoveItem={handleRemoveBasketItem}
            onSelectProduct={handleSelectProduct}
            onBrowseCatalog={() => setActiveView('discover')}
          />
        ) : activeView === 'advisor' ? (
          <AdvisorView products={products} onSelectProduct={handleSelectProduct} />
        ) : (
          <AdminView
            products={products}
            onCatalogUpdated={(added) => {
              if (added) {
                setProducts((prev) => [added, ...prev]);
              }
            }}
          />
        )}
      </main>

      {/* Smart Price Drop Popup Notification (only when user-triggered check detects a drop) */}
      {popupAlert && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm w-full bg-white border border-slate-200 shadow-lg rounded-2xl p-4 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
              <BellRing className="w-4 h-4" />
              Price Drop Detected
            </div>
            <button
              type="button"
              onClick={() => setPopupAlert(null)}
              className="text-slate-400 hover:text-slate-800 cursor-pointer"
              aria-label="Close alert"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-sm font-semibold text-slate-900">{popupAlert.productName}</p>
          <p className="text-xs text-slate-600 font-mono tabular-nums">
            {popupAlert.retailerName}: {formatINR(popupAlert.previousPrice)} →{' '}
            <strong className="text-emerald-700">{formatINR(popupAlert.currentPrice)}</strong>
          </p>
          <button
            type="button"
            onClick={() => {
              const prod = products.find((p) => p.id === popupAlert.productId);
              if (prod) handleSelectProduct(prod);
              setPopupAlert(null);
            }}
            className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
          >
            View Offer & History
          </button>
        </div>
      )}

      <footer className="border-t border-slate-200 bg-white mt-16">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>ShopSmart AI · Cross-Platform Price Intelligence & Buying Advisor</p>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => {
                setSelectedProductId(null);
                setActiveView('discover');
              }}
              className="hover:text-slate-900 cursor-pointer"
            >
              Catalog
            </button>
            <button
              type="button"
              onClick={() => setActiveView('compare')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Compare
            </button>
            <button
              type="button"
              onClick={() => setActiveView('basket')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Smart Basket
            </button>
            <button
              type="button"
              onClick={() => setActiveView('advisor')}
              className="hover:text-slate-900 cursor-pointer"
            >
              AI Advisor
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ShopSmartShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
