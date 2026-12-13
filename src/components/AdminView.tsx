import { useState } from 'react';
import { Database, Plus, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  adminSaveCatalogProduct,
  adminSeedCatalogToFirestore,
} from '../services/firestoreService.ts';
import { computeBuyingRecommendation, formatINR } from '../utils/priceIntelligence.ts';
import type { Product, ProductCategory } from '../types/shopsmart.ts';

interface AdminViewProps {
  products: Product[];
  onCatalogUpdated: (newProduct?: Product) => void;
}

const CATEGORIES: ProductCategory[] = [
  'Laptops',
  'Smartphones',
  'Audio',
  'Wearables',
  'Monitors',
  'Accessories',
  'Home Appliances',
];

export function AdminView({ products, onCatalogUpdated }: AdminViewProps) {
  const { user, isAdmin } = useAuth();
  const [seeding, setSeeding] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [category, setCategory] = useState<ProductCategory>('Laptops');
  const [modelNumber, setModelNumber] = useState('');
  const [description, setDescription] = useState('');
  const [lowestPrice, setLowestPrice] = useState(49990);
  const [mrp, setMrp] = useState(59990);
  const [savingProduct, setSavingProduct] = useState(false);

  if (!user || !isAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
        <h1 className="font-display text-xl font-bold text-slate-900">
          Administrator Access Required
        </h1>
        <p className="text-sm text-slate-600">
          Sign in with an administrator account to manage catalog products and Firestore sync.
        </p>
      </div>
    );
  }

  const handleSeedFirestore = async () => {
    setSeeding(true);
    setStatusMsg(null);
    try {
      const count = await adminSeedCatalogToFirestore(user.uid, products);
      setStatusMsg(`Synchronized ${count} catalog items to Firestore.`);
      onCatalogUpdated();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setSeeding(false);
    }
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !brand.trim() || !modelNumber.trim()) return;
    setSavingProduct(true);
    setStatusMsg(null);
    const slugId = `prod_${brand.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Date.now().toString().slice(-4)}`;
    try {
      await adminSaveCatalogProduct(user.uid, {
        id: slugId,
        name,
        brand,
        category,
        modelNumber,
        description: description || `${brand} ${name} (${modelNumber})`,
        lowestPrice,
        averagePrice: Math.round(lowestPrice * 1.06),
        highestPrice: Math.round(lowestPrice * 1.12),
        mrp,
        status: 'active',
      });

      const created: Product = {
        id: slugId,
        name: name.trim(),
        brand: brand.trim(),
        category,
        modelNumber: modelNumber.trim(),
        description: description.trim() || `${brand} ${name} (${modelNumber})`,
        mrp,
        rating: 4.6,
        reviewCount: 1,
        popularityScore: 70,
        status: 'active',
        offers: [
          {
            retailerId: 'amazon',
            retailerName: 'Amazon India',
            currentPrice: lowestPrice,
            originalMrp: mrp,
            inStock: true,
            sellerName: 'Verified Brand Store',
            sellerRating: 4.8,
            deliveryFee: 0,
            deliveryEta: '2 days',
            productUrl: 'https://www.amazon.in',
            lastUpdatedMinutesAgo: 1,
          },
        ],
        priceHistory: [
          {
            date: '2026-12-07',
            amazon: Math.round(lowestPrice * 1.08),
            flipkart: Math.round(lowestPrice * 1.09),
            croma: Math.round(lowestPrice * 1.1),
            reliance: Math.round(lowestPrice * 1.11),
            lowest: Math.round(lowestPrice * 1.08),
          },
          {
            date: '2026-12-13',
            amazon: lowestPrice,
            flipkart: Math.round(lowestPrice * 1.02),
            croma: Math.round(lowestPrice * 1.04),
            reliance: Math.round(lowestPrice * 1.05),
            lowest: lowestPrice,
          },
        ],
        specs: { Model: modelNumber.trim(), Brand: brand.trim(), Category: category },
        compatibleWith: [],
        reviews: [],
      };

      onCatalogUpdated(created);
      setStatusMsg(`Added "${name}" to Firestore catalog.`);
      setName('');
      setBrand('');
      setModelNumber('');
      setDescription('');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSavingProduct(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Catalog & Retailer Administration
          </h1>
          <p className="text-sm text-slate-500">
            Manage verified products, model numbers, and Firestore catalog persistence.
          </p>
        </div>

        <button
          type="button"
          disabled={seeding}
          onClick={handleSeedFirestore}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-60"
        >
          <Database className="w-4 h-4" />
          {seeding ? 'Syncing...' : 'Sync Catalog to Firestore'}
        </button>
      </div>

      {statusMsg && (
        <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-3 text-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form
          onSubmit={handleAddProduct}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Plus className="w-4 h-4 text-slate-700" />
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Add Catalog Product
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="block text-xs text-slate-600 mb-1">Product Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Sony Alpha ZV-E10 II"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Brand</label>
              <input
                type="text"
                required
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Sony"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Model Number</label>
              <input
                type="text"
                required
                value={modelNumber}
                onChange={(e) => setModelNumber(e.target.value)}
                placeholder="ILCZVE10M2"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs text-slate-600 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ProductCategory)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Lowest Price (₹)</label>
              <input
                type="number"
                min={500}
                value={lowestPrice}
                onChange={(e) => setLowestPrice(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">MRP (₹)</label>
              <input
                type="number"
                min={500}
                value={mrp}
                onChange={(e) => setMrp(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs text-slate-600 mb-1">Description</label>
              <textarea
                rows={3}
                required
                minLength={5}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Key specifications and positioning..."
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingProduct}
            className="w-full px-4 py-2.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer disabled:opacity-60"
          >
            {savingProduct ? 'Saving...' : 'Save Product to Firestore'}
          </button>
        </form>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-4 overflow-x-auto">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Active Catalog Inventory ({products.length})
          </h2>
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-2.5 pr-4">Product</th>
                <th className="py-2.5 px-3">Model</th>
                <th className="py-2.5 px-3 text-right">Lowest</th>
                <th className="py-2.5 pl-3 text-right">Verdict</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.map((p) => {
                const rec = computeBuyingRecommendation(p);
                return (
                  <tr key={p.id}>
                    <td className="py-3 pr-4">
                      <div className="font-medium text-slate-900 line-clamp-1">{p.name}</div>
                      <div className="text-xs text-slate-500">
                        {p.brand} · {p.category} · {p.offers.length} retailers
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-slate-600">{p.modelNumber}</td>
                    <td className="py-3 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                      {formatINR(rec.currentLowest)}
                    </td>
                    <td className="py-3 pl-3 text-right text-xs font-medium text-slate-700 whitespace-nowrap">
                      {rec.verdict}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
