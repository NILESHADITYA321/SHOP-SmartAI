import { useState } from 'react';
import { Send, Sparkles, Calculator } from 'lucide-react';
import {
  computeBuyingRecommendation,
  formatINR,
  getBestOffer,
} from '../utils/priceIntelligence.ts';
import type { Product } from '../types/shopsmart.ts';

interface AdvisorViewProps {
  products: Product[];
  onSelectProduct: (product: Product) => void;
}

interface AssistantReply {
  summary: string;
  recommendedProductIds: string[];
  matchReasons: { productId: string; reason: string }[];
  buyingTip: string;
}

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
  structured?: AssistantReply;
}

interface BudgetPlan {
  strategySummary: string;
  totalEstimatedCostINR: number;
  withinBudget: boolean;
  selectedProductIds: string[];
  allocationNotes: string[];
}

const SAMPLE_PROMPTS = [
  'I need a laptop under ₹1,20,000 for software engineering with 16GB RAM and great battery life.',
  'Which smartphone has the best genuine deal right now between iPhone 16 Pro and Pixel 9 Pro?',
  'Recommend noise-canceling headphones for daily flights and Zoom calls under ₹26,000.',
];

export function AdvisorView({ products, onSelectProduct }: AdvisorViewProps) {
  const [query, setQuery] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [loadingChat, setLoadingChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [budgetINR, setBudgetINR] = useState(65000);
  const [useCase, setUseCase] = useState('Remote work desk setup with monitor and keyboard');
  const [budgetPlan, setBudgetPlan] = useState<BudgetPlan | null>(null);
  const [loadingBudget, setLoadingBudget] = useState(false);
  const [budgetError, setBudgetError] = useState<string | null>(null);

  const sendAssistantQuery = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed) return;
    setChatError(null);
    const updatedTurns: ChatTurn[] = [...turns, { role: 'user', text: trimmed }];
    setTurns(updatedTurns);
    setQuery('');
    setLoadingChat(true);

    try {
      const resp = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: trimmed,
          history: updatedTurns.map((t) => ({ role: t.role, text: t.text })),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'AI assistant failed.');
      setTurns((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: data.summary,
          structured: data,
        },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to contact AI assistant.');
    } finally {
      setLoadingChat(false);
    }
  };

  const handleRunBudgetOptimizer = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoadingBudget(true);
    setBudgetError(null);
    try {
      const resp = await fetch('/api/ai/budget-optimizer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ budgetINR, useCase }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Budget optimizer failed.');
      setBudgetPlan(data);
    } catch (err) {
      setBudgetError(err instanceof Error ? err.message : 'Budget optimization failed.');
    } finally {
      setLoadingBudget(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left: Conversational AI Shopping Assistant */}
      <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-blue-600" />
            <h1 className="font-display text-xl font-bold text-slate-900">
              AI Shopping & Price Intelligence Assistant
            </h1>
          </div>
          <p className="text-xs text-slate-500">
            Ask in natural language about specs, price timing, or alternatives across our live catalog.
          </p>
        </div>

        {turns.length === 0 && (
          <div className="space-y-2 bg-slate-50 border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-600">Try asking:</p>
            <div className="flex flex-col gap-2">
              {SAMPLE_PROMPTS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => sendAssistantQuery(sample)}
                  className="text-left text-xs text-slate-800 bg-white border border-slate-200 hover:border-slate-300 rounded-lg px-3 py-2 transition-colors cursor-pointer"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-4 max-h-[520px] overflow-y-auto pr-1">
          {turns.map((turn, idx) => (
            <div
              key={idx}
              className={`rounded-xl p-4 space-y-3 ${
                turn.role === 'user'
                  ? 'bg-slate-900 text-white ml-8'
                  : 'bg-slate-50 border border-slate-200 text-slate-800 mr-4'
              }`}
            >
              <p className="text-sm leading-relaxed">{turn.text}</p>

              {turn.structured && (
                <div className="space-y-3 pt-2 border-t border-slate-200">
                  {turn.structured.recommendedProductIds.length > 0 && (
                    <div className="grid grid-cols-1 gap-2.5">
                      {turn.structured.recommendedProductIds.map((id) => {
                        const prod = products.find((p) => p.id === id);
                        if (!prod) return null;
                        const best = getBestOffer(prod);
                        const rec = computeBuyingRecommendation(prod);
                        const reason = turn.structured?.matchReasons.find(
                          (r) => r.productId === id,
                        )?.reason;

                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => onSelectProduct(prod)}
                            className="text-left bg-white border border-slate-200 hover:border-blue-300 rounded-lg p-3 space-y-1 cursor-pointer transition-colors"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-slate-900">
                                {prod.name}
                              </span>
                              <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums shrink-0">
                                {formatINR(best.currentPrice)}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {best.retailerName} · {rec.verdict} · {rec.dealAuthenticity}
                            </div>
                            {reason && <p className="text-xs text-slate-600">{reason}</p>}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {turn.structured.buyingTip && (
                    <p className="text-xs text-slate-600">
                      <strong className="text-slate-900">Buying Tip:</strong>{' '}
                      {turn.structured.buyingTip}
                    </p>
                  )}
                </div>
              )}
            </div>
          ))}
          {loadingChat && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-500">
              Analyzing catalog specifications and 14-day price history...
            </div>
          )}
        </div>

        {chatError && (
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg p-3">
            {chatError}
          </p>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendAssistantQuery(query);
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Describe your budget, requirements, or products to compare..."
            className="flex-1 px-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={loadingChat || !query.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-xl cursor-pointer disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            Ask
          </button>
        </form>
      </section>

      {/* Right: Smart Budget Optimizer */}
      <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Calculator className="w-5 h-5 text-slate-800" />
            <h2 className="font-display text-xl font-bold text-slate-900">
              Smart Budget Optimizer
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Enter your total spending limit and goal to generate an optimal product shortlist.
          </p>
        </div>

        <form onSubmit={handleRunBudgetOptimizer} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Target Maximum Budget (₹)
            </label>
            <input
              type="number"
              min={10000}
              step={2500}
              value={budgetINR}
              onChange={(e) => setBudgetINR(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Use Case / Requirements
            </label>
            <textarea
              rows={2}
              value={useCase}
              onChange={(e) => setUseCase(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={loadingBudget}
            className="w-full px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
          >
            {loadingBudget ? 'Optimizing Shortlist...' : 'Generate Budget Shortlist'}
          </button>
        </form>

        {budgetError && (
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg p-3">
            {budgetError}
          </p>
        )}

        {budgetPlan && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900">
                Estimated Total:{' '}
                <span className="font-mono tabular-nums">
                  {formatINR(budgetPlan.totalEstimatedCostINR)}
                </span>
              </span>
              <span
                className={`text-xs font-semibold ${
                  budgetPlan.withinBudget ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {budgetPlan.withinBudget ? 'Within Budget' : 'Closest Value Match'}
              </span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">{budgetPlan.strategySummary}</p>

            <div className="space-y-2">
              {budgetPlan.selectedProductIds.map((id) => {
                const prod = products.find((p) => p.id === id);
                if (!prod) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectProduct(prod)}
                    className="w-full flex items-center justify-between gap-2 text-left bg-white border border-slate-200 rounded-lg px-3 py-2 hover:border-blue-300 cursor-pointer"
                  >
                    <span className="text-xs font-medium text-slate-900 line-clamp-1">
                      {prod.name}
                    </span>
                    <span className="font-mono text-xs text-slate-700 tabular-nums shrink-0">
                      {formatINR(getBestOffer(prod).currentPrice)}
                    </span>
                  </button>
                );
              })}
            </div>

            {budgetPlan.allocationNotes.length > 0 && (
              <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4">
                {budgetPlan.allocationNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
