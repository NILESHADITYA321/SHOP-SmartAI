import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Scale,
  ShoppingBag,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ProductVisual } from './ProductVisual.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { fetchProductReviews, submitProductReview } from '../services/firestoreService.ts';
import {
  computeBuyingRecommendation,
  formatFreshness,
  formatINR,
  getBestOffer,
} from '../utils/priceIntelligence.ts';
import type { Product, UserReviewEntry, WatchlistEntry } from '../types/shopsmart.ts';

interface ProductDetailViewProps {
  product: Product;
  allProducts: Product[];
  isCompared: boolean;
  watchlistItem?: WatchlistEntry;
  onBack: () => void;
  onSelectProduct: (product: Product) => void;
  onToggleCompare: (productId: string) => void;
  onSaveWatchlist: (
    product: Product,
    targetPrice: number,
    preferredRetailer: string,
    minDropPercent: number,
  ) => Promise<void>;
  onAddToBasket: (product: Product) => Promise<void>;
  onRefreshLivePrice: (productId: string) => Promise<void>;
}

interface ReviewIntelligence {
  headlineSummary: string;
  overallSentiment: string;
  pros: string[];
  cons: string[];
  bestFor: string;
}

interface SpecExplanationResult {
  overview: string;
  explanations: { specKey: string; specValue: string; plainExplanation: string }[];
}

export function ProductDetailView({
  product,
  allProducts,
  isCompared,
  watchlistItem,
  onBack,
  onSelectProduct,
  onToggleCompare,
  onSaveWatchlist,
  onAddToBasket,
  onRefreshLivePrice,
}: ProductDetailViewProps) {
  const { user, signInWithGoogle } = useAuth();
  const bestOffer = useMemo(() => getBestOffer(product), [product]);
  const rec = useMemo(() => computeBuyingRecommendation(product), [product]);

  const [historyRange, setHistoryRange] = useState<'7d' | '14d'>('14d');
  const [targetPrice, setTargetPrice] = useState<number>(
    watchlistItem?.targetPrice ?? Math.round((bestOffer.currentPrice * 0.92) / 100) * 100,
  );
  const [preferredRetailer, setPreferredRetailer] = useState<string>(
    watchlistItem?.preferredRetailer ?? 'Any Retailer',
  );
  const [minDropPercent, setMinDropPercent] = useState<number>(
    watchlistItem?.minDropPercent ?? 5,
  );
  const [savingWatch, setSavingWatch] = useState(false);
  const [watchSavedMsg, setWatchSavedMsg] = useState<string | null>(null);
  const [refreshingPrice, setRefreshingPrice] = useState(false);

  // AI Spec Explainer state
  const [specExplain, setSpecExplain] = useState<SpecExplanationResult | null>(null);
  const [loadingSpecs, setLoadingSpecs] = useState(false);
  const [specError, setSpecError] = useState<string | null>(null);

  // Reviews & AI Review Intelligence state
  const [firestoreReviews, setFirestoreReviews] = useState<UserReviewEntry[]>([]);
  const [reviewSummary, setReviewSummary] = useState<ReviewIntelligence | null>(null);
  const [loadingReviewsAi, setLoadingReviewsAi] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [newRating, setNewRating] = useState(5);
  const [newTitle, setNewTitle] = useState('');
  const [newComment, setNewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    setSpecExplain(null);
    setReviewSummary(null);
    setWatchSavedMsg(null);
    setTargetPrice(
      watchlistItem?.targetPrice ?? Math.round((bestOffer.currentPrice * 0.92) / 100) * 100,
    );
    let active = true;
    fetchProductReviews(product.id)
      .then((rows) => {
        if (active) setFirestoreReviews(rows);
      })
      .catch(() => {
        // Public reviews load silently falls back to seed reviews if offline
      });
    return () => {
      active = false;
    };
  }, [product.id, bestOffer.currentPrice, watchlistItem?.targetPrice]);

  const chartData = useMemo(() => {
    if (historyRange === '7d') return product.priceHistory.slice(-7);
    return product.priceHistory;
  }, [product.priceHistory, historyRange]);

  const compatibleProducts = useMemo(
    () =>
      product.compatibleWith
        .map((id) => allProducts.find((p) => p.id === id))
        .filter((p): p is Product => Boolean(p)),
    [product.compatibleWith, allProducts],
  );

  const smartAlternatives = useMemo(() => {
    const currentBest = bestOffer.currentPrice;
    return allProducts
      .filter((p) => p.id !== product.id && p.category === product.category)
      .concat(
        allProducts.filter(
          (p) =>
            p.id !== product.id &&
            p.category !== product.category &&
            getBestOffer(p).currentPrice < currentBest,
        ),
      )
      .slice(0, 3);
  }, [allProducts, product.id, product.category, bestOffer.currentPrice]);

  const combinedReviews = useMemo(() => {
    const userRows = firestoreReviews.map((r) => ({
      id: r.id,
      authorName: r.authorName,
      rating: r.rating,
      title: r.title,
      comment: r.comment,
      date: 'Verified Shopper',
      verifiedSource: 'ShopSmart Community',
    }));
    return [...userRows, ...product.reviews];
  }, [firestoreReviews, product.reviews]);

  const handleExplainSpecs = async () => {
    setLoadingSpecs(true);
    setSpecError(null);
    try {
      const resp = await fetch('/api/ai/explain-specs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: product.id }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not explain specs.');
      setSpecExplain(data);
    } catch (err) {
      setSpecError(err instanceof Error ? err.message : 'Spec explanation failed.');
    } finally {
      setLoadingSpecs(false);
    }
  };

  const handleSummarizeReviews = async () => {
    setLoadingReviewsAi(true);
    setReviewError(null);
    try {
      const resp = await fetch('/api/ai/review-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: product.id,
          reviews: firestoreReviews.map((r) => ({
            authorName: r.authorName,
            rating: r.rating,
            title: r.title,
            comment: r.comment,
          })),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not summarize reviews.');
      setReviewSummary(data);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Review intelligence failed.');
    } finally {
      setLoadingReviewsAi(false);
    }
  };

  const handleSaveAlert = async () => {
    if (!user) {
      await signInWithGoogle();
      return;
    }
    setSavingWatch(true);
    setWatchSavedMsg(null);
    try {
      await onSaveWatchlist(product, targetPrice, preferredRetailer, minDropPercent);
      setWatchSavedMsg(`Alert saved for ${formatINR(targetPrice)} or below.`);
    } finally {
      setSavingWatch(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signInWithGoogle();
      return;
    }
    if (newTitle.trim().length < 2 || newComment.trim().length < 5) return;
    setSubmittingReview(true);
    try {
      const created = await submitProductReview({
        uid: user.uid,
        authorName: user.displayName || 'ShopSmart User',
        productId: product.id,
        rating: newRating,
        title: newTitle,
        comment: newComment,
      });
      setFirestoreReviews((prev) => [created, ...prev]);
      setNewTitle('');
      setNewComment('');
    } finally {
      setSubmittingReview(false);
    }
  };

  const verdictStyle =
    rec.verdict === 'Buy Now'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : rec.verdict === 'Good Deal'
        ? 'bg-blue-50 text-blue-800 border-blue-200'
        : rec.verdict === 'Wait for a Better Deal'
          ? 'bg-amber-50 text-amber-800 border-amber-200'
          : 'bg-slate-100 text-slate-800 border-slate-200';

  return (
    <div className="space-y-10">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Catalog
      </button>

      {/* Top Split: Gallery Left + Buying Advisor & Target Alert Module Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden aspect-[4/3]">
            <ProductVisual product={product} className="w-full h-full" />
          </div>

          {compatibleProducts.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Compatibility Checker · Verified Accessories & Pairings
              </h3>
              <div className="space-y-2">
                {compatibleProducts.map((cp) => (
                  <button
                    key={cp.id}
                    type="button"
                    onClick={() => onSelectProduct(cp)}
                    className="w-full flex items-center justify-between gap-3 text-left px-3 py-2 rounded-lg bg-slate-50 hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    <span className="text-xs font-medium text-slate-800 line-clamp-1">
                      {cp.name}
                    </span>
                    <span className="font-mono text-xs text-slate-600 tabular-nums shrink-0">
                      {formatINR(getBestOffer(cp).currentPrice)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Contiguous Purchase & Buying Advisor Module */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 lg:p-8 space-y-6">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>{product.brand}</span>
                <span aria-hidden="true">·</span>
                <span>Model {product.modelNumber}</span>
                <span aria-hidden="true">·</span>
                <span>{product.category}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {product.rating.toFixed(1)} ★ ({product.reviewCount + firestoreReviews.length} reviews)
                </span>
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 leading-tight [text-wrap:balance]">
                {product.name}
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">{product.description}</p>
            </div>

            {/* Best Price & Buying Verdict */}
            <div className="border-y border-slate-100 py-5 grid grid-cols-1 sm:grid-cols-2 gap-5 items-center">
              <div className="space-y-1">
                <span className="text-xs font-medium text-slate-500">
                  Lowest Live Price · {bestOffer.retailerName}
                </span>
                <div className="flex items-baseline gap-2.5">
                  <span className="font-mono text-3xl font-bold text-slate-900 tabular-nums">
                    {formatINR(bestOffer.currentPrice)}
                  </span>
                  <span className="font-mono text-sm text-slate-400 line-through tabular-nums">
                    {formatINR(product.mrp)}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  {formatFreshness(bestOffer.lastUpdatedMinutesAgo).label} ·{' '}
                  {bestOffer.deliveryFee === 0
                    ? 'Free delivery'
                    : `+${formatINR(bestOffer.deliveryFee)} delivery`}
                </p>
              </div>

              <div className={`border rounded-xl p-4 space-y-1.5 ${verdictStyle}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold">{rec.verdict}</span>
                  <span className="font-mono text-xs font-semibold tabular-nums">
                    Deal Score {rec.dealQualityScore}/100
                  </span>
                </div>
                <p className="text-xs font-medium">{rec.dealAuthenticity}</p>
              </div>
            </div>

            {/* Historical Evidence Summary */}
            <div className="grid grid-cols-3 gap-4 text-center bg-slate-50 rounded-xl p-4">
              <div>
                <p className="text-xs text-slate-500">14-Day Low</p>
                <p className="font-mono text-base font-semibold text-emerald-700 tabular-nums">
                  {formatINR(rec.historicalLow)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Observed Average</p>
                <p className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                  {formatINR(rec.historicalAvg)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">14-Day High</p>
                <p className="font-mono text-base font-semibold text-slate-700 tabular-nums">
                  {formatINR(rec.historicalHigh)}
                </p>
              </div>
            </div>

            <ul className="space-y-1.5 text-sm text-slate-600">
              {rec.reasons.map((reason, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-slate-700 mt-0.5 shrink-0" />
                  <span>{reason}</span>
                </li>
              ))}
            </ul>

            {/* Primary Actions */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onAddToBasket(product)}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                Add to Smart Basket
              </button>
              <button
                type="button"
                onClick={() => onToggleCompare(product.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  isCompared
                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Scale className="w-4 h-4" />
                {isCompared ? 'Added to Compare' : 'Compare Specs'}
              </button>
              <button
                type="button"
                disabled={refreshingPrice}
                onClick={async () => {
                  setRefreshingPrice(true);
                  await onRefreshLivePrice(product.id);
                  setRefreshingPrice(false);
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${refreshingPrice ? 'animate-spin' : ''}`} />
                Poll Live Prices
              </button>
            </div>

            {/* Target Price Watchlist Setup */}
            <div className="border-t border-slate-100 pt-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  Target Price Alert & Watchlist
                </h3>
                {watchlistItem && (
                  <span className="text-xs font-medium text-emerald-700">
                    Currently Tracking
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Target Price (₹)</label>
                  <input
                    type="number"
                    min={500}
                    step={500}
                    value={targetPrice}
                    onChange={(e) => setTargetPrice(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Preferred Retailer</label>
                  <select
                    value={preferredRetailer}
                    onChange={(e) => setPreferredRetailer(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="Any Retailer">Any Retailer</option>
                    {product.offers.map((o) => (
                      <option key={o.retailerId} value={o.retailerName}>
                        {o.retailerName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Min Drop %</label>
                  <input
                    type="number"
                    min={0}
                    max={80}
                    value={minDropPercent}
                    onChange={(e) => setMinDropPercent(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={savingWatch}
                  onClick={handleSaveAlert}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <Bell className="w-3.5 h-3.5" />
                  {user ? (savingWatch ? 'Saving...' : 'Save Target Price Alert') : 'Sign in to Track Price'}
                </button>
                {watchSavedMsg && <span className="text-xs text-emerald-700">{watchSavedMsg}</span>}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Cross-Platform Retailer Price Comparison Table */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 lg:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-900">
              Cross-Platform Retailer Offers
            </h2>
            <p className="text-xs text-slate-500">
              Matched strictly by model number ({product.modelNumber}) to avoid variant mismatches.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3 pr-4">Retailer</th>
                <th className="py-3 px-4">Seller & Rating</th>
                <th className="py-3 px-4">Availability & Delivery</th>
                <th className="py-3 px-4">Data Freshness</th>
                <th className="py-3 px-4 text-right">Listed MRP</th>
                <th className="py-3 px-4 text-right">Current Price</th>
                <th className="py-3 pl-4 text-right">Offer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {[...product.offers]
                .sort((a, b) => a.currentPrice - b.currentPrice)
                .map((offer) => {
                  const discount = Math.round(
                    ((offer.originalMrp - offer.currentPrice) / offer.originalMrp) * 100,
                  );
                  const freshness = formatFreshness(offer.lastUpdatedMinutesAgo);
                  const isCheapest = offer.retailerId === bestOffer.retailerId;

                  return (
                    <tr key={offer.retailerId} className="hover:bg-slate-50/70">
                      <td className="py-3.5 pr-4 font-semibold text-slate-900">
                        {offer.retailerName}
                        {isCheapest && (
                          <span className="ml-2 text-xs font-medium text-emerald-700">
                            · Best Price
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">
                        <div>{offer.sellerName}</div>
                        <div className="text-xs text-slate-400 tabular-nums">
                          {offer.sellerRating.toFixed(1)} ★ seller
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div
                          className={`text-xs font-medium ${
                            offer.inStock ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {offer.inStock ? 'In Stock' : 'Out of Stock'}
                        </div>
                        <div className="text-xs text-slate-500">
                          {offer.deliveryEta} ·{' '}
                          {offer.deliveryFee === 0 ? 'Free' : formatINR(offer.deliveryFee)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        <span
                          className={
                            freshness.tier === 'live'
                              ? 'text-emerald-700 font-medium'
                              : freshness.tier === 'recent'
                                ? 'text-slate-600'
                                : 'text-amber-700'
                          }
                        >
                          {freshness.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-400 line-through tabular-nums">
                        {formatINR(offer.originalMrp)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {formatINR(offer.currentPrice)}
                        <div className="text-[11px] font-normal text-slate-500">
                          {discount}% off list
                        </div>
                      </td>
                      <td className="py-3.5 pl-4 text-right">
                        <a
                          href={offer.productUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                        >
                          View
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Price History Visualization Chart */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 lg:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-900">
              Historical Price Movements
            </h2>
            <p className="text-xs text-slate-500">
              Retailer-wise tracked price trajectory across recorded market snapshots.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setHistoryRange('7d')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                historyRange === '7d'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Last 7 Days
            </button>
            <button
              type="button"
              onClick={() => setHistoryRange('14d')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                historyRange === '14d'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              14-Day Trend
            </button>
          </div>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11, fill: '#64748B' }}
                tickFormatter={(d: string) => d.slice(5)}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748B' }}
                domain={['auto', 'auto']}
                tickFormatter={(v: number) => `₹${Math.round(v / 1000)}k`}
              />
              <Tooltip
                formatter={(value: unknown) => formatINR(Number(value))}
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  borderColor: '#E2E8F0',
                  borderRadius: '0.75rem',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Line
                type="monotone"
                dataKey="amazon"
                name="Amazon India"
                stroke="#0F172A"
                strokeWidth={2}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="flipkart"
                name="Flipkart"
                stroke="#2563EB"
                strokeWidth={2}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="croma"
                name="Croma"
                stroke="#059669"
                strokeWidth={1.75}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="reliance"
                name="Reliance Digital"
                stroke="#D97706"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Specifications & AI Specification Explainer */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 lg:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-900">
              Technical Specifications & AI Explainer
            </h2>
            <p className="text-xs text-slate-500">
              Translate technical hardware parameters into everyday real-world impact.
            </p>
          </div>
          <button
            type="button"
            disabled={loadingSpecs}
            onClick={handleExplainSpecs}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {loadingSpecs ? 'Explaining specs...' : 'Explain Specs in Plain English'}
          </button>
        </div>

        {specError && (
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg p-3">
            {specError}
          </p>
        )}

        {specExplain && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-3">
            <p className="text-sm font-medium text-slate-900">{specExplain.overview}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {specExplain.explanations.map((item) => (
                <div key={item.specKey} className="bg-white border border-slate-200 rounded-lg p-3 space-y-1">
                  <div className="text-xs font-semibold text-slate-900">
                    {item.specKey}: <span className="font-normal text-slate-600">{item.specValue}</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{item.plainExplanation}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 pt-2">
          {Object.entries(product.specs).map(([key, value]) => (
            <div
              key={key}
              className="flex items-baseline justify-between gap-4 py-2 border-b border-slate-100 text-sm"
            >
              <span className="text-slate-500 font-medium">{key}</span>
              <span className="text-slate-900 text-right">{value}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Customer Reviews & AI Review Intelligence */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 lg:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-900">
              Customer Reviews & AI Review Intelligence
            </h2>
            <p className="text-xs text-slate-500">
              Aggregated buyer sentiment across platforms plus verified ShopSmart member reviews.
            </p>
          </div>
          <button
            type="button"
            disabled={loadingReviewsAi}
            onClick={handleSummarizeReviews}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {loadingReviewsAi ? 'Analyzing reviews...' : 'Summarize Reviews with AI'}
          </button>
        </div>

        {reviewError && (
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg p-3">
            {reviewError}
          </p>
        )}

        {reviewSummary && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900">
                AI Sentiment Verdict: {reviewSummary.overallSentiment}
              </span>
              <span className="text-xs text-slate-600">Best for: {reviewSummary.bestFor}</span>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed">{reviewSummary.headlineSummary}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold text-emerald-800">Common Praise</h4>
                <ul className="space-y-1 text-xs text-slate-700 list-disc pl-4">
                  {reviewSummary.pros.map((pro, i) => (
                    <li key={i}>{pro}</li>
                  ))}
                </ul>
              </div>
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold text-amber-800">Common Complaints</h4>
                <ul className="space-y-1 text-xs text-slate-700 list-disc pl-4">
                  {reviewSummary.cons.map((con, i) => (
                    <li key={i}>{con}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 space-y-4">
            {combinedReviews.map((rev) => (
              <div key={rev.id} className="border border-slate-200 rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-slate-900">{rev.authorName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{rev.verifiedSource}</span>
                    <span aria-hidden="true">·</span>
                    <span>{rev.date}</span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-900 tabular-nums">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    {rev.rating}/5
                  </span>
                </div>
                <h4 className="text-sm font-semibold text-slate-900">{rev.title}</h4>
                <p className="text-sm text-slate-600 leading-relaxed">{rev.comment}</p>
              </div>
            ))}
          </div>

          <form
            onSubmit={handleSubmitReview}
            className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4 h-fit"
          >
            <h3 className="text-sm font-semibold text-slate-900">Write a Customer Review</h3>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Rating</label>
              <select
                value={newRating}
                onChange={(e) => setNewRating(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value={5}>5 Stars — Excellent</option>
                <option value={4}>4 Stars — Good</option>
                <option value={3}>3 Stars — Average</option>
                <option value={2}>2 Stars — Below Expectations</option>
                <option value={1}>1 Star — Poor</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Headline</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Concise takeaway..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Your Experience</label>
              <textarea
                required
                minLength={5}
                maxLength={1200}
                rows={3}
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="Share performance, battery, or value impressions..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={submittingReview}
              className="w-full px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              {user ? (submittingReview ? 'Publishing...' : 'Publish Review') : 'Sign in to Submit Review'}
            </button>
          </form>
        </div>
      </section>

      {/* Smart Alternatives */}
      {smartAlternatives.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Smart Alternatives & Lower-Budget Picks
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {smartAlternatives.map((alt) => {
              const altBest = getBestOffer(alt);
              const altRec = computeBuyingRecommendation(alt);
              return (
                <button
                  key={alt.id}
                  type="button"
                  onClick={() => onSelectProduct(alt)}
                  className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition-colors space-y-2 cursor-pointer"
                >
                  <p className="text-xs text-slate-500">
                    {alt.brand} · {alt.category}
                  </p>
                  <p className="text-sm font-semibold text-slate-900 line-clamp-2">{alt.name}</p>
                  <div className="flex items-baseline justify-between pt-1">
                    <span className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                      {formatINR(altBest.currentPrice)}
                    </span>
                    <span className="text-xs font-medium text-blue-700">{altRec.verdict}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
