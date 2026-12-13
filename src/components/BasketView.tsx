import { useMemo } from 'react';
import { Minus, Plus, Trash2, ArrowRight } from 'lucide-react';
import { computeSmartBasketAnalysis, formatINR } from '../utils/priceIntelligence.ts';
import type { BasketEntry, Product } from '../types/shopsmart.ts';

interface BasketViewProps {
  products: Product[];
  basketItems: BasketEntry[];
  onUpdateQuantity: (product: Product, quantity: number) => Promise<void>;
  onRemoveItem: (productId: string) => Promise<void>;
  onSelectProduct: (product: Product) => void;
  onBrowseCatalog: () => void;
}

export function BasketView({
  products,
  basketItems,
  onUpdateQuantity,
  onRemoveItem,
  onSelectProduct,
  onBrowseCatalog,
}: BasketViewProps) {
  const analysis = useMemo(
    () => computeSmartBasketAnalysis(basketItems, products),
    [basketItems, products],
  );

  if (basketItems.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Smart Shopping Basket Optimizer
        </h1>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          Add multiple products to compare the combined checkout cost across single retailers versus splitting your basket for the lowest total including delivery fees.
        </p>
        <button
          type="button"
          onClick={onBrowseCatalog}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
        >
          Explore Products
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Smart Shopping Basket Optimizer
        </h1>
        <p className="text-sm text-slate-500">
          Comparing {analysis.totalUnits} {analysis.totalUnits === 1 ? 'item' : 'items'} across Amazon India, Flipkart, Croma, and Reliance Digital.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Basket Items & Optimal Split Assignments */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Selected Products & Optimal Retailer Assignment
          </h2>

          <div className="divide-y divide-slate-100">
            {analysis.optimalSplit.assignments.map((line) => {
              const prod = products.find((p) => p.id === line.productId);
              if (!prod) return null;

              return (
                <div
                  key={line.productId}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => onSelectProduct(prod)}
                      className="text-sm font-semibold text-slate-900 hover:text-blue-700 text-left cursor-pointer"
                    >
                      {line.productName}
                    </button>
                    <p className="text-xs text-slate-500">
                      Best source: <strong className="text-slate-700">{line.retailerName}</strong> ·{' '}
                      <span className="font-mono tabular-nums">{formatINR(line.unitPrice)}</span> each
                      {line.deliveryFee > 0 ? ` + ${formatINR(line.deliveryFee)} delivery` : ' · Free delivery'}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="inline-flex items-center border border-slate-200 rounded-lg">
                      <button
                        type="button"
                        onClick={() =>
                          line.quantity > 1
                            ? onUpdateQuantity(prod, line.quantity - 1)
                            : onRemoveItem(prod.id)
                        }
                        className="p-2 text-slate-600 hover:text-slate-900 cursor-pointer"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-2.5 text-xs font-mono font-semibold tabular-nums">
                        {line.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(prod, line.quantity + 1)}
                        className="p-2 text-slate-600 hover:text-slate-900 cursor-pointer"
                        aria-label="Increase quantity"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums w-24 text-right">
                      {formatINR(line.lineTotal)}
                    </span>

                    <button
                      type="button"
                      onClick={() => onRemoveItem(prod.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                      aria-label={`Remove ${line.productName}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Single Retailer vs Optimal Split Totals */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-slate-900 text-white rounded-2xl p-6 space-y-3">
            <p className="text-xs font-medium text-slate-300">
              Recommended Split-Retailer Checkout
            </p>
            <div className="font-mono text-3xl font-bold tabular-nums">
              {formatINR(analysis.optimalSplit.grandTotal)}
            </div>
            <p className="text-xs text-slate-300">
              Includes {formatINR(analysis.optimalSplit.deliveryTotal)} estimated delivery charges.
            </p>
            {analysis.optimalSplit.savingsVsCheapestSingle > 0 && (
              <div className="pt-2 border-t border-slate-700 text-sm font-medium text-emerald-400">
                Saves {formatINR(analysis.optimalSplit.savingsVsCheapestSingle)} compared to buying all items from a single store.
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Single-Retailer Basket Comparison
            </h3>
            <div className="space-y-3">
              {analysis.singleRetailerTotals.map((row) => (
                <div
                  key={row.retailerId}
                  className="flex items-center justify-between py-2 border-b border-slate-100 last:border-0 text-sm"
                >
                  <div>
                    <div className="font-medium text-slate-900">{row.retailerName}</div>
                    <div className="text-xs text-slate-500">
                      {row.allInStock
                        ? `All items in stock · Delivery ${row.deliveryTotal === 0 ? 'Free' : formatINR(row.deliveryTotal)}`
                        : 'Some items substituted with market avg'}
                    </div>
                  </div>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatINR(row.grandTotal)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
