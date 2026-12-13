import { useEffect, useMemo, useState } from 'react';
import { Bell, Check, RefreshCw, Trash2, Settings, TrendingDown } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext.tsx';
import { formatINR, getBestOffer } from '../utils/priceIntelligence.ts';
import type {
  PriceNotificationEntry,
  Product,
  ProductCategory,
  WatchlistEntry,
} from '../types/shopsmart.ts';

interface WatchlistViewProps {
  products: Product[];
  watchlist: WatchlistEntry[];
  notifications: PriceNotificationEntry[];
  onSelectProduct: (product: Product) => void;
  onUpdateWatchlist: (
    itemId: string,
    updates: {
      targetPrice: number;
      preferredRetailer: string;
      alertEnabled: boolean;
      minDropPercent: number;
    },
  ) => Promise<void>;
  onRemoveWatchlist: (itemId: string) => Promise<void>;
  onMarkNotificationRead: (notificationId: string) => Promise<void>;
  onRunPriceCheck: () => Promise<void>;
}

const ALL_CATEGORIES: ProductCategory[] = [
  'Laptops',
  'Smartphones',
  'Audio',
  'Wearables',
  'Monitors',
  'Accessories',
  'Home Appliances',
];

const ALL_RETAILERS = ['Amazon India', 'Flipkart', 'Croma', 'Reliance Digital'];

export function WatchlistView({
  products,
  watchlist,
  notifications,
  onSelectProduct,
  onUpdateWatchlist,
  onRemoveWatchlist,
  onMarkNotificationRead,
  onRunPriceCheck,
}: WatchlistViewProps) {
  const { user, profile, signInWithGoogle, savePreferences } = useAuth();
  const [checkingPrices, setCheckingPrices] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [selectedChartItemId, setSelectedChartItemId] = useState<string | null>(null);

  const [prefName, setPrefName] = useState(profile?.displayName ?? '');
  const [prefCats, setPrefCats] = useState<string[]>(profile?.preferredCategories ?? []);
  const [prefRets, setPrefRets] = useState<string[]>(profile?.preferredRetailers ?? []);
  const [notifyEmail, setNotifyEmail] = useState(profile?.notifyEmail ?? true);
  const [notifyBrowser, setNotifyBrowser] = useState(profile?.notifyBrowser ?? false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsMsg, setPrefsMsg] = useState<string | null>(null);

  useEffect(() => {
    if (watchlist.length === 0) {
      setSelectedChartItemId(null);
      return;
    }
    if (!selectedChartItemId || !watchlist.some((w) => w.id === selectedChartItemId)) {
      setSelectedChartItemId(watchlist[0].id);
    }
  }, [watchlist, selectedChartItemId]);

  const activeChartEntry = useMemo(() => {
    if (watchlist.length === 0) return null;
    return watchlist.find((w) => w.id === selectedChartItemId) ?? watchlist[0];
  }, [watchlist, selectedChartItemId]);

  const activeChartProduct = useMemo(() => {
    if (!activeChartEntry) return null;
    return products.find((p) => p.id === activeChartEntry.productId) ?? null;
  }, [activeChartEntry, products]);

  const chartMeta = useMemo(() => {
    if (!activeChartEntry || !activeChartProduct) return null;
    const history = activeChartProduct.priceHistory.map((pt) => ({
      ...pt,
      targetThreshold: activeChartEntry.targetPrice,
    }));
    const allValues = history.flatMap((pt) => [
      pt.lowest,
      pt.amazon,
      pt.flipkart,
      activeChartEntry.targetPrice,
    ]);
    const minVal = Math.min(...allValues);
    const maxVal = Math.max(...allValues);
    const pad = Math.max(1000, Math.round((maxVal - minVal) * 0.12));
    const yMin = Math.max(0, Math.floor((minVal - pad) / 500) * 500);
    const yMax = Math.ceil((maxVal + pad) / 500) * 500;

    const liveLowest = getBestOffer(activeChartProduct).currentPrice;
    const delta = liveLowest - activeChartEntry.targetPrice;
    const historicalLow = Math.min(...history.map((h) => h.lowest));
    const historicalAvg = Math.round(
      history.reduce((sum, h) => sum + h.lowest, 0) / Math.max(history.length, 1),
    );

    return {
      history,
      yDomain: [yMin, yMax] as [number, number],
      liveLowest,
      delta,
      historicalLow,
      historicalAvg,
      targetReached: liveLowest <= activeChartEntry.targetPrice,
    };
  }, [activeChartEntry, activeChartProduct]);

  if (!user) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Personalised Watchlist & Target Price Alerts
        </h1>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          Sign in with your Google account to save tracked products, set target prices, configure alert preferences, and view price-drop history across sessions.
        </p>
        <button
          type="button"
          onClick={() => signInWithGoogle()}
          className="px-5 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  const handleRequestBrowserPush = async (checked: boolean) => {
    setNotifyBrowser(checked);
    if (checked && 'Notification' in window && Notification.permission === 'default') {
      await Notification.requestPermission();
    }
  };

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    setPrefsMsg(null);
    try {
      await savePreferences({
        displayName: prefName || profile?.displayName || user.displayName || 'Shopper',
        preferredCategories: prefCats,
        preferredRetailers: prefRets,
        notifyEmail,
        notifyBrowser,
      });
      setPrefsMsg('Preferences saved.');
    } finally {
      setSavingPrefs(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Watchlist, Target Alerts & Alert History
          </h1>
          <p className="text-sm text-slate-500">
            Signed in as {profile?.displayName ?? user.displayName} ({user.email})
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={checkingPrices}
            onClick={async () => {
              setCheckingPrices(true);
              await onRunPriceCheck();
              setCheckingPrices(false);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingPrices ? 'animate-spin' : ''}`} />
            Run Live Price Check
          </button>
          <button
            type="button"
            onClick={() => {
              setPrefName(profile?.displayName ?? user.displayName ?? '');
              setPrefCats(profile?.preferredCategories ?? []);
              setPrefRets(profile?.preferredRetailers ?? []);
              setNotifyEmail(profile?.notifyEmail ?? true);
              setNotifyBrowser(profile?.notifyBrowser ?? false);
              setShowPrefs((v) => !v);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Settings className="w-3.5 h-3.5" />
            Alert Settings
          </button>
        </div>
      </div>

      {showPrefs && (
        <form
          onSubmit={handleSavePrefs}
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5"
        >
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Profile & Notification Preferences
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Display Name
              </label>
              <input
                type="text"
                value={prefName}
                onChange={(e) => setPrefName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="space-y-2 pt-4">
              <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyEmail}
                  onChange={(e) => setNotifyEmail(e.target.checked)}
                  className="accent-slate-900 w-4 h-4"
                />
                Email price-drop summaries
              </label>
              <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyBrowser}
                  onChange={(e) => handleRequestBrowserPush(e.target.checked)}
                  className="accent-slate-900 w-4 h-4"
                />
                Browser push notifications (when permitted)
              </label>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-700">Preferred Categories (Deal Feed)</p>
            <div className="flex flex-wrap gap-2">
              {ALL_CATEGORIES.map((cat) => {
                const active = prefCats.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() =>
                      setPrefCats((prev) =>
                        prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat],
                      )
                    }
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-700">Preferred Retailers</p>
            <div className="flex flex-wrap gap-2">
              {ALL_RETAILERS.map((ret) => {
                const active = prefRets.includes(ret);
                return (
                  <button
                    key={ret}
                    type="button"
                    onClick={() =>
                      setPrefRets((prev) =>
                        prev.includes(ret) ? prev.filter((r) => r !== ret) : [...prev, ret],
                      )
                    }
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    {ret}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={savingPrefs}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              {savingPrefs ? 'Saving...' : 'Save Preferences'}
            </button>
            {prefsMsg && <span className="text-xs text-emerald-700">{prefsMsg}</span>}
          </div>
        </form>
      )}

      {/* Watchlist Price Trend vs Target Price Threshold */}
      {watchlist.length > 0 && activeChartEntry && chartMeta && (
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <TrendingDown className="w-4 h-4 text-blue-600" />
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Price Trend vs Target Threshold
                </h2>
              </div>
              <p className="text-xs text-slate-500">
                14-day recorded market prices compared against your target alert threshold for{' '}
                <span className="font-medium text-slate-800">{activeChartEntry.productName}</span>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div>
                <span className="text-slate-500">Current Low </span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {formatINR(chartMeta.liveLowest)}
                </span>
              </div>
              <span className="text-slate-300" aria-hidden="true">|</span>
              <div>
                <span className="text-slate-500">Target Threshold </span>
                <span className="font-mono font-semibold text-blue-700 tabular-nums">
                  {formatINR(activeChartEntry.targetPrice)}
                </span>
              </div>
              <span className="text-slate-300" aria-hidden="true">|</span>
              <span
                className={`font-semibold tabular-nums ${
                  chartMeta.targetReached ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {chartMeta.targetReached
                  ? `Target reached (${formatINR(Math.abs(chartMeta.delta))} below)`
                  : `${formatINR(chartMeta.delta)} above target`}
              </span>
            </div>
          </div>

          {watchlist.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {watchlist.map((w) => {
                const isSelected = w.id === activeChartEntry.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => setSelectedChartItemId(w.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:text-slate-900'
                    }`}
                  >
                    {w.productName.length > 32
                      ? `${w.productName.slice(0, 32)}…`
                      : w.productName}
                  </button>
                );
              })}
            </div>
          )}

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={chartMeta.history}
                margin={{ top: 14, right: 20, left: 8, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickFormatter={(d: string) => d.slice(5)}
                />
                <YAxis
                  domain={chartMeta.yDomain}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickFormatter={(v: number) => `₹${Math.round(v / 1000)}k`}
                />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    formatINR(Number(value)),
                    String(name),
                  ]}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '0.75rem',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <ReferenceLine
                  y={activeChartEntry.targetPrice}
                  stroke={chartMeta.targetReached ? '#16A34A' : '#2563EB'}
                  strokeDasharray="6 4"
                  strokeWidth={2}
                  label={{
                    value: `Target ${formatINR(activeChartEntry.targetPrice)}`,
                    position: 'insideTopRight',
                    fill: chartMeta.targetReached ? '#15803D' : '#1D4ED8',
                    fontSize: 11,
                    fontWeight: 600,
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="lowest"
                  name="Market Lowest"
                  stroke="#0F172A"
                  strokeWidth={2.5}
                  dot={{ r: 2.5, fill: '#0F172A' }}
                  activeDot={{ r: 5 }}
                />
                <Line
                  type="monotone"
                  dataKey="amazon"
                  name="Amazon India"
                  stroke="#64748B"
                  strokeWidth={1.5}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="flipkart"
                  name="Flipkart"
                  stroke="#94A3B8"
                  strokeWidth={1.5}
                  strokeDasharray="3 3"
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Tracked Products */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold text-slate-900">
          Tracked Watchlist ({watchlist.length})
        </h2>

        {watchlist.length === 0 ? (
          <p className="text-sm text-slate-500 py-4">
            No products in your watchlist yet. Click the bookmark icon on any product to start tracking its price.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {watchlist.map((item) => {
              const matchedProduct = products.find((p) => p.id === item.productId);
              const liveLowest = matchedProduct
                ? getBestOffer(matchedProduct).currentPrice
                : item.currentLowestPrice;
              const targetReached = liveLowest <= item.targetPrice;
              const isChartActive = activeChartEntry?.id === item.id;

              return (
                <div
                  key={item.id}
                  className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => matchedProduct && onSelectProduct(matchedProduct)}
                      className="font-display text-base font-semibold text-slate-900 hover:text-blue-700 text-left cursor-pointer"
                    >
                      {item.productName}
                    </button>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>
                        Live lowest:{' '}
                        <strong className="font-mono text-slate-900 tabular-nums">
                          {formatINR(liveLowest)}
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Target:{' '}
                        <strong className="font-mono text-blue-700 tabular-nums">
                          {formatINR(item.targetPrice)}
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Retailer: {item.preferredRetailer}</span>
                      {targetReached && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-emerald-700">Target Reached</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSelectedChartItemId(item.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap cursor-pointer ${
                        isChartActive
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {isChartActive ? 'Viewing Trend' : 'View Trend'}
                    </button>
                    <input
                      type="number"
                      step={500}
                      defaultValue={item.targetPrice}
                      onBlur={(e) => {
                        const val = Number(e.target.value);
                        if (val > 0 && val !== item.targetPrice) {
                          onUpdateWatchlist(item.id, {
                            targetPrice: val,
                            preferredRetailer: item.preferredRetailer,
                            alertEnabled: item.alertEnabled,
                            minDropPercent: item.minDropPercent,
                          });
                        }
                      }}
                      aria-label={`Target price for ${item.productName}`}
                      className="w-28 px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateWatchlist(item.id, {
                          targetPrice: item.targetPrice,
                          preferredRetailer: item.preferredRetailer,
                          alertEnabled: !item.alertEnabled,
                          minDropPercent: item.minDropPercent,
                        })
                      }
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                        item.alertEnabled
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                    >
                      {item.alertEnabled ? 'Alerts On' : 'Paused'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveWatchlist(item.id)}
                      aria-label={`Remove ${item.productName}`}
                      className="p-2 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Price Alert History */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-slate-700" />
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Price Alert History ({notifications.length})
          </h2>
        </div>

        {notifications.length === 0 ? (
          <p className="text-sm text-slate-500 py-3">
            No price alerts triggered yet. Click "Run Live Price Check" or "Poll Live Prices" on any product to evaluate target thresholds.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`py-3.5 flex items-center justify-between gap-4 ${
                  n.isRead ? 'opacity-70' : ''
                }`}
              >
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-slate-900">{n.productName}</p>
                  <p className="text-xs text-slate-600">{n.message}</p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    {n.retailerName} · {formatINR(n.previousPrice)} → {formatINR(n.detectedPrice)}
                  </p>
                </div>
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => onMarkNotificationRead(n.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Mark read
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
