import { useMemo } from 'react';
import { Trash2, ArrowRight } from 'lucide-react';
import { ProductVisual } from './ProductVisual.tsx';
import {
  computeBuyingRecommendation,
  formatINR,
  getBestOffer,
} from '../utils/priceIntelligence.ts';
import type { Product } from '../types/shopsmart.ts';

interface CompareViewProps {
  products: Product[];
  compareIds: string[];
  onRemoveCompare: (productId: string) => void;
  onSelectProduct: (product: Product) => void;
  onBrowseCatalog: () => void;
}

export function CompareView({
  products,
  compareIds,
  onRemoveCompare,
  onSelectProduct,
  onBrowseCatalog,
}: CompareViewProps) {
  const selected = useMemo(
    () =>
      compareIds
        .map((id) => products.find((p) => p.id === id))
        .filter((p): p is Product => Boolean(p))
        .slice(0, 4),
    [products, compareIds],
  );

  const allSpecKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const p of selected) {
      Object.keys(p.specs).forEach((k) => keys.add(k));
    }
    return Array.from(keys);
  }, [selected]);

  const lowestAmongSelected = useMemo(() => {
    if (selected.length === 0) return 0;
    return Math.min(...selected.map((p) => getBestOffer(p).currentPrice));
  }, [selected]);

  if (selected.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Side-by-Side Product Comparison
        </h1>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          Select up to 4 products from the catalog using the Specs button to compare prices, buying verdicts, and technical specifications side by side.
        </p>
        <button
          type="button"
          onClick={onBrowseCatalog}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
        >
          Browse Products
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Side-by-Side Specification & Price Matrix
          </h1>
          <p className="text-sm text-slate-500">
            Comparing {selected.length} {selected.length === 1 ? 'product' : 'products'} across specs, lowest live offers, and deal quality scores.
          </p>
        </div>
        <button
          type="button"
          onClick={onBrowseCatalog}
          className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
        >
          Add More Products
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[680px]">
          <thead>
            <tr className="border-b border-slate-200 align-top">
              <th className="p-5 w-48 text-xs font-semibold text-slate-500">Parameter</th>
              {selected.map((p) => (
                <th key={p.id} className="p-5 min-w-[210px] space-y-3">
                  <div className="aspect-[4/3] rounded-xl overflow-hidden border border-slate-100">
                    <ProductVisual product={p} className="w-full h-full" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-normal text-slate-500">
                      {p.brand} · {p.modelNumber}
                    </p>
                    <button
                      type="button"
                      onClick={() => onSelectProduct(p)}
                      className="font-display text-sm font-semibold text-slate-900 hover:text-blue-700 text-left line-clamp-2 cursor-pointer"
                    >
                      {p.name}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveCompare(p.id)}
                    className="inline-flex items-center gap-1 text-xs font-normal text-slate-500 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            <tr>
              <td className="p-4 font-medium text-slate-500">Lowest Live Price</td>
              {selected.map((p) => {
                const best = getBestOffer(p);
                const isLowest = best.currentPrice === lowestAmongSelected && selected.length > 1;
                return (
                  <td key={p.id} className="p-4">
                    <div className="font-mono font-bold text-slate-900 tabular-nums">
                      {formatINR(best.currentPrice)}
                      {isLowest && (
                        <span className="ml-2 text-xs font-medium text-emerald-700">
                          Lowest
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">via {best.retailerName}</div>
                  </td>
                );
              })}
            </tr>

            <tr>
              <td className="p-4 font-medium text-slate-500">Buying Advisor Verdict</td>
              {selected.map((p) => {
                const rec = computeBuyingRecommendation(p);
                return (
                  <td key={p.id} className="p-4">
                    <div className="font-semibold text-slate-900">{rec.verdict}</div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      Score {rec.dealQualityScore}/100 · {rec.dealAuthenticity}
                    </div>
                  </td>
                );
              })}
            </tr>

            <tr>
              <td className="p-4 font-medium text-slate-500">14-Day Average vs Low</td>
              {selected.map((p) => {
                const rec = computeBuyingRecommendation(p);
                return (
                  <td key={p.id} className="p-4 font-mono text-xs text-slate-700 tabular-nums">
                    Avg {formatINR(rec.historicalAvg)} / Low {formatINR(rec.historicalLow)}
                  </td>
                );
              })}
            </tr>

            <tr>
              <td className="p-4 font-medium text-slate-500">Customer Rating</td>
              {selected.map((p) => (
                <td key={p.id} className="p-4 font-mono text-sm text-slate-900 tabular-nums">
                  {p.rating.toFixed(1)} ★ ({p.reviewCount})
                </td>
              ))}
            </tr>

            {allSpecKeys.map((specKey) => {
              const vals = selected.map((p) => p.specs[specKey] ?? '—');
              const hasDiff = new Set(vals).size > 1;
              return (
                <tr key={specKey} className={hasDiff ? 'bg-slate-50/60' : ''}>
                  <td className="p-4 font-medium text-slate-500">
                    {specKey}
                    {hasDiff && selected.length > 1 && (
                      <span className="block text-[11px] font-normal text-blue-600">
                        Key difference
                      </span>
                    )}
                  </td>
                  {selected.map((p) => (
                    <td key={p.id} className="p-4 text-slate-800">
                      {p.specs[specKey] ?? '—'}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
