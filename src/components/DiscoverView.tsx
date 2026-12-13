import { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Mic,
  MicOff,
  Search,
  SlidersHorizontal,
  ArrowRight,
  Bookmark,
  Scale,
  ShoppingBag,
  BookOpen,
  X,
} from 'lucide-react';
import { ProductVisual } from './ProductVisual.tsx';
import {
  computeBuyingRecommendation,
  formatFreshness,
  formatINR,
  getBestOffer,
} from '../utils/priceIntelligence.ts';
import type { Product, ProductCategory } from '../types/shopsmart.ts';

interface DiscoverViewProps {
  products: Product[];
  recentlyViewedIds: string[];
  compareIds: string[];
  watchlistProductIds: Set<string>;
  preferredCategories: string[];
  onSelectProduct: (product: Product) => void;
  onToggleCompare: (productId: string) => void;
  onQuickWatchlist: (product: Product) => void;
  onAddToBasket: (product: Product) => void;
  onOpenAdvisor: () => void;
}

const CATEGORIES: ('All' | ProductCategory)[] = [
  'All',
  'Laptops',
  'Smartphones',
  'Audio',
  'Wearables',
  'Monitors',
  'Accessories',
  'Home Appliances',
];

const BUYING_GUIDES = [
  {
    category: 'Laptops',
    checklist:
      'Prioritize 16GB RAM minimum for longevity, look for Thunderbolt/USB-C power delivery, and verify whether discounts represent a genuine drop below the 30-day average.',
  },
  {
    category: 'Smartphones',
    checklist:
      'Check LTPO 120Hz OLED support, 5+ years of OS updates, and compare bank-neutral base prices across Flipkart and Amazon India before festival sales.',
  },
  {
    category: 'Monitors & Audio',
    checklist:
      'Look for 95%+ DCI-P3 coverage and 90W USB-C single-cable hubs for desk setups; verify multipoint Bluetooth and replacement pad availability on ANC headphones.',
  },
];

export function DiscoverView({
  products,
  recentlyViewedIds,
  compareIds,
  watchlistProductIds,
  preferredCategories,
  onSelectProduct,
  onToggleCompare,
  onQuickWatchlist,
  onAddToBasket,
  onOpenAdvisor,
}: DiscoverViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'All' | ProductCategory>('All');
  const [maxBudget, setMaxBudget] = useState<number>(200000);
  const [minRating, setMinRating] = useState<number>(0);
  const [sortBy, setSortBy] = useState<'relevance' | 'price_asc' | 'price_desc' | 'deal_score'>('relevance');
  const [onlyDeals, setOnlyDeals] = useState(false);
  const [onlyPreferred, setOnlyPreferred] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [showGuides, setShowGuides] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [visualStatus, setVisualStatus] = useState<string | null>(null);
  const [visualMatchedIds, setVisualMatchedIds] = useState<string[] | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      if (p.status !== 'active') return false;
      if (visualMatchedIds && visualMatchedIds.length > 0 && !visualMatchedIds.includes(p.id)) {
        return false;
      }
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (onlyPreferred && preferredCategories.length > 0 && !preferredCategories.includes(p.category)) {
        return false;
      }
      const best = getBestOffer(p);
      if (best.currentPrice > maxBudget) return false;
      if (p.rating < minRating) return false;
      if (onlyDeals) {
        const rec = computeBuyingRecommendation(p);
        if (rec.verdict !== 'Buy Now' && rec.verdict !== 'Good Deal') return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.modelNumber.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        Object.values(p.specs).some((s) => s.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      const priceA = getBestOffer(a).currentPrice;
      const priceB = getBestOffer(b).currentPrice;
      if (sortBy === 'price_asc') return priceA - priceB;
      if (sortBy === 'price_desc') return priceB - priceA;
      if (sortBy === 'deal_score') {
        return (
          computeBuyingRecommendation(b).dealQualityScore -
          computeBuyingRecommendation(a).dealQualityScore
        );
      }
      return b.popularityScore - a.popularityScore;
    });
  }, [
    products,
    searchQuery,
    selectedCategory,
    maxBudget,
    minRating,
    sortBy,
    onlyDeals,
    onlyPreferred,
    preferredCategories,
    visualMatchedIds,
  ]);

  const recentlyViewed = useMemo(
    () =>
      recentlyViewedIds
        .map((id) => products.find((p) => p.id === id))
        .filter((p): p is Product => Boolean(p))
        .slice(0, 4),
    [recentlyViewedIds, products],
  );

  const handleVoiceSearch = () => {
    const SpeechRecognition =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (!SpeechRecognition || typeof SpeechRecognition !== 'function') {
      setVisualStatus('Voice search requires Chrome or Edge speech recognition support.');
      return;
    }
    const recognition = new (SpeechRecognition as new () => {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    })();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    setIsListening(true);
    setVisualStatus(null);
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? '';
      setSearchQuery(transcript);
      setIsListening(false);
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);
    recognition.start();
  };

  const handleVisualSearchUpload = async (file: File) => {
    setVisualStatus('Analyzing uploaded product image...');
    try {
      const reader = new FileReader();
      reader.onload = async () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const base64 = result.split(',')[1];
        if (!base64) {
          setVisualStatus('Could not read selected image.');
          return;
        }
        const resp = await fetch('/api/ai/visual-search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageBase64: base64, mimeType: file.type || 'image/jpeg' }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          setVisualStatus(data.error || 'Visual search failed.');
          return;
        }
        const ids = Array.isArray(data.matchedProductIds) ? data.matchedProductIds : [];
        setVisualMatchedIds(ids);
        setVisualStatus(
          `Detected: ${data.detectedSubject} (${data.detectedCategory}). ${data.reasoning}`,
        );
      };
      reader.readAsDataURL(file);
    } catch {
      setVisualStatus('Visual search request failed.');
    }
  };

  return (
    <div className="space-y-12">
      {/* Section 1: Storefront Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch bg-white border border-slate-200 rounded-2xl p-6 lg:p-10">
        <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <p className="text-xs font-medium text-slate-500 tracking-wide">
              Cross-Platform Price Intelligence · Amazon, Flipkart, Croma & Reliance Digital
            </p>
            <h1 className="font-display text-3xl sm:text-4xl lg:text-[44px] font-bold tracking-tight text-slate-900 leading-[1.12] [text-wrap:balance]">
              Buy at the true lowest price, never an inflated discount.
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              Compare verified retailer offers side by side, inspect 14-day price histories, detect misleading MRP markups, and ask the AI advisor before you check out.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={onOpenAdvisor}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ask AI Shopping Advisor
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowGuides((v) => !v)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
              {showGuides ? 'Hide Buying Guides' : 'Buying Guides'}
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 min-h-[260px] lg:min-h-[340px] rounded-xl overflow-hidden bg-[#F3F2EE]">
          <img
            src="/src/assets/images/hero_tech_workspace_1797177283219.jpg"
            alt="Curated workspace hardware compared on ShopSmart AI"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </section>

      {/* Optional collapsible Buying Guides */}
      {showGuides && (
        <section className="bg-white border border-slate-200 rounded-2xl p-6 lg:p-8 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Smart Category Buying Guides
            </h2>
            <button
              type="button"
              onClick={() => setShowGuides(false)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {BUYING_GUIDES.map((g) => (
              <div key={g.category} className="space-y-1.5 border-t border-slate-100 pt-3">
                <h3 className="text-sm font-semibold text-slate-900">{g.category}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{g.checklist}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Section 2: Search, Visual/Voice Controls & Category Filters */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by product name, brand, model number (e.g. MRXN3HN-A), or spec..."
              className="w-full pl-10 pr-24 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
              <button
                type="button"
                onClick={handleVoiceSearch}
                title="Voice Search"
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  isListening
                    ? 'bg-red-50 text-red-600'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Visual Product Search (Upload photo)"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleVisualSearchUpload(file);
                }}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="Sort products"
              className="px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="relevance">Sort: Most Popular</option>
              <option value="deal_score">Sort: Best Deal Score</option>
              <option value="price_asc">Sort: Price Low to High</option>
              <option value="price_desc">Sort: Price High to Low</option>
            </select>
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showFilters
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              Filters
            </button>
          </div>
        </div>

        {/* Category segmented bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {showFilters && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-4 gap-6 items-end">
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                Max Price: <span className="font-mono tabular-nums">{formatINR(maxBudget)}</span>
              </label>
              <input
                type="range"
                min={15000}
                max={200000}
                step={5000}
                value={maxBudget}
                onChange={(e) => setMaxBudget(Number(e.target.value))}
                className="w-full accent-slate-900"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">Minimum Rating</label>
              <select
                value={minRating}
                onChange={(e) => setMinRating(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value={0}>Any rating</option>
                <option value={4.5}>4.5 stars & up</option>
                <option value={4.8}>4.8 stars & up</option>
              </select>
            </div>

            <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer pb-1">
              <input
                type="checkbox"
                checked={onlyDeals}
                onChange={(e) => setOnlyDeals(e.target.checked)}
                className="rounded border-slate-300 accent-slate-900 w-4 h-4"
              />
              Buy Now & Good Deals only
            </label>

            <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer pb-1">
              <input
                type="checkbox"
                checked={onlyPreferred}
                disabled={preferredCategories.length === 0}
                onChange={(e) => setOnlyPreferred(e.target.checked)}
                className="rounded border-slate-300 accent-slate-900 w-4 h-4"
              />
              Personalized Deal Feed
            </label>
          </div>
        )}

        {visualStatus && (
          <div className="flex items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-700">
            <span>{visualStatus}</span>
            <button
              type="button"
              onClick={() => {
                setVisualStatus(null);
                setVisualMatchedIds(null);
              }}
              className="p-1 text-slate-400 hover:text-slate-900 cursor-pointer"
              aria-label="Clear visual search"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </section>

      {/* Section 3: Product Catalog Grid */}
      <section className="space-y-5">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-2xl font-semibold text-slate-900">
            Verified Product Catalog
          </h2>
          <span className="text-xs font-medium text-slate-500 tabular-nums">
            {filteredProducts.length} {filteredProducts.length === 1 ? 'product' : 'products'} compared
          </span>
        </div>

        {filteredProducts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-3">
            <p className="text-base font-medium text-slate-900">
              No products match the current filters.
            </p>
            <p className="text-sm text-slate-500">
              Try widening your budget range or resetting your category selection.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('All');
                setMaxBudget(200000);
                setMinRating(0);
                setOnlyDeals(false);
                setOnlyPreferred(false);
                setVisualMatchedIds(null);
                setVisualStatus(null);
              }}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              Reset all filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
            {filteredProducts.map((product) => {
              const best = getBestOffer(product);
              const rec = computeBuyingRecommendation(product);
              const freshness = formatFreshness(best.lastUpdatedMinutesAgo);
              const isInCompare = compareIds.includes(product.id);
              const isWatched = watchlistProductIds.has(product.id);

              const verdictTextColor =
                rec.verdict === 'Buy Now'
                  ? 'text-emerald-700'
                  : rec.verdict === 'Good Deal'
                    ? 'text-blue-700'
                    : rec.verdict === 'Wait for a Better Deal'
                      ? 'text-amber-700'
                      : 'text-slate-700';

              return (
                <article
                  key={product.id}
                  className="group bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
                >
                  <button
                    type="button"
                    onClick={() => onSelectProduct(product)}
                    className="block w-full aspect-[4/3] text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <ProductVisual product={product} className="w-full h-full" />
                  </button>

                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <span>{product.brand}</span>
                        <span aria-hidden="true">·</span>
                        <span>{product.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{product.rating.toFixed(1)} ★</span>
                      </div>
                      <h3
                        onClick={() => onSelectProduct(product)}
                        className="font-display text-base font-semibold text-slate-900 leading-snug cursor-pointer hover:text-blue-700 transition-colors line-clamp-2"
                      >
                        {product.name}
                      </h3>
                      <p className="text-xs text-slate-500 truncate">
                        Lowest at {best.retailerName} · {freshness.label}
                      </p>
                    </div>

                    <div className="space-y-3 pt-2 border-t border-slate-100">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-2">
                          <span className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
                            {formatINR(best.currentPrice)}
                          </span>
                          <span className="font-mono text-xs text-slate-400 line-through tabular-nums">
                            {formatINR(product.mrp)}
                          </span>
                        </div>
                        <span className={`text-xs font-semibold whitespace-nowrap ${verdictTextColor}`}>
                          {rec.verdict}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                        <span>
                          {rec.dealAuthenticity} · Score{' '}
                          <span className="font-mono tabular-nums font-semibold text-slate-900">
                            {rec.dealQualityScore}/100
                          </span>
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onSelectProduct(product)}
                          className="col-span-1 px-3 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                        >
                          Compare
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleCompare(product.id)}
                          aria-pressed={isInCompare}
                          className={`inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                            isInCompare
                              ? 'bg-blue-50 text-blue-700 border-blue-200'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <Scale className="w-3.5 h-3.5" />
                          {isInCompare ? 'Added' : 'Specs'}
                        </button>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onQuickWatchlist(product)}
                            title={isWatched ? 'Watched' : 'Track Target Price'}
                            className={`flex-1 inline-flex items-center justify-center py-2 rounded-lg border transition-colors cursor-pointer ${
                              isWatched
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <Bookmark className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onAddToBasket(product)}
                            title="Add to Smart Basket"
                            className="flex-1 inline-flex items-center justify-center py-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                          >
                            <ShoppingBag className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Optional Recently Viewed Section */}
      {recentlyViewed.length > 0 && (
        <section className="border-t border-slate-200 pt-8 space-y-4">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Recently Viewed Products
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {recentlyViewed.map((item) => {
              const best = getBestOffer(item);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectProduct(item)}
                  className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition-colors space-y-1 cursor-pointer"
                >
                  <p className="text-xs text-slate-500">
                    {item.brand} · {item.category}
                  </p>
                  <p className="text-sm font-semibold text-slate-900 line-clamp-1">{item.name}</p>
                  <p className="font-mono text-sm font-medium text-slate-700 tabular-nums">
                    {formatINR(best.currentPrice)}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
