import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import { INITIAL_CATALOG } from './src/data/catalog.ts';
import { computeBuyingRecommendation, getBestOffer } from './src/utils/priceIntelligence.ts';
import type { Product } from './src/types/shopsmart.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '12mb' }));

// Mutable in-memory live price cache simulating background price monitoring worker
const liveCatalog: Product[] = structuredClone(INITIAL_CATALOG);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function handleGeminiError(res: express.Response, err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
    return res.status(403).json({
      error: 'Gemini API key error. Please check your GEMINI_API_KEY in Settings > Secrets.',
      details: message,
    });
  }
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    return res.status(429).json({
      error: 'Gemini API quota exceeded. Please try again shortly or check Settings > Secrets.',
      details: message,
    });
  }
  return res.status(500).json({
    error: 'AI analysis request failed.',
    details: message,
  });
}

function buildCatalogDigest(products: Product[]) {
  return products.map((p) => {
    const best = getBestOffer(p);
    const rec = computeBuyingRecommendation(p);
    return {
      id: p.id,
      name: p.name,
      brand: p.brand,
      category: p.category,
      modelNumber: p.modelNumber,
      lowestPriceINR: best.currentPrice,
      bestRetailer: best.retailerName,
      buyingVerdict: rec.verdict,
      dealAuthenticity: rec.dealAuthenticity,
      rating: p.rating,
      specs: p.specs,
      description: p.description,
    };
  });
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'shopsmart-ai', productCount: liveCatalog.length });
});

// Catalog endpoint with optional search/category filter
app.get('/api/catalog', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const category = typeof req.query.category === 'string' ? req.query.category : 'All';

  const filtered = liveCatalog.filter((p) => {
    if (category !== 'All' && p.category !== category) return false;
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.brand.toLowerCase().includes(q) ||
      p.modelNumber.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      Object.values(p.specs).some((val) => val.toLowerCase().includes(q))
    );
  });

  res.json({ products: filtered, refreshedAt: new Date().toISOString() });
});

// Background price worker simulation endpoint (refreshes timestamps & simulates minor live market movement)
app.post('/api/prices/refresh', (req, res) => {
  const targetProductId = typeof req.body?.productId === 'string' ? req.body.productId : null;
  const events: {
    productId: string;
    productName: string;
    retailerName: string;
    previousPrice: number;
    newPrice: number;
  }[] = [];

  for (const product of liveCatalog) {
    if (targetProductId && product.id !== targetProductId) continue;
    for (const offer of product.offers) {
      offer.lastUpdatedMinutesAgo = 1;
      if (targetProductId && offer.inStock) {
        // Trigger a realistic 2-5% market dip on the primary offer when explicitly testing live price check
        const best = getBestOffer(product);
        if (offer.retailerId === best.retailerId) {
          const prev = offer.currentPrice;
          const next = Math.max(1000, Math.round((prev * 0.96) / 10) * 10);
          if (next < prev) {
            offer.currentPrice = next;
            events.push({
              productId: product.id,
              productName: product.name,
              retailerName: offer.retailerName,
              previousPrice: prev,
              newPrice: next,
            });
          }
        }
      }
    }
  }

  res.json({
    products: liveCatalog,
    priceDrops: events,
    checkedAt: new Date().toISOString(),
  });
});

// 1. AI Shopping Assistant (Natural Language Discovery & Recommendations)
app.post('/api/ai/assistant', async (req, res) => {
  try {
    const queryText = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    const history = Array.isArray(req.body?.history) ? req.body.history.slice(-6) : [];
    if (!queryText) {
      return res.status(400).json({ error: 'Please provide a shopping question or requirement.' });
    }

    const ai = getGeminiClient();
    const digest = buildCatalogDigest(liveCatalog);

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: JSON.stringify({
        userQuery: queryText,
        recentConversation: history,
        availableCatalog: digest,
      }),
      config: {
        systemInstruction:
          'You are ShopSmart AI, an objective e-commerce shopping and price intelligence advisor for Indian shoppers (prices in INR ₹). Analyze the user query against the provided catalog, explain why recommended products match their specs and budget, highlight current buying verdicts (Buy Now, Good Deal, Fair Price, Wait), and return structured JSON matching the schema. Only recommend product IDs present in availableCatalog.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: {
              type: Type.STRING,
              description: 'Concise, helpful recommendation narrative tailored to the user request.',
            },
            recommendedProductIds: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Array of matching product IDs from availableCatalog (max 3).',
            },
            matchReasons: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  productId: { type: Type.STRING },
                  reason: { type: Type.STRING },
                },
                required: ['productId', 'reason'],
              },
            },
            buyingTip: {
              type: Type.STRING,
              description: 'Actionable price timing or spec trade-off tip.',
            },
          },
          required: ['summary', 'recommendedProductIds', 'matchReasons', 'buyingTip'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err);
  }
});

// 2. AI Product Review Intelligence
app.post('/api/ai/review-summary', async (req, res) => {
  try {
    const productId = typeof req.body?.productId === 'string' ? req.body.productId : '';
    const extraReviews = Array.isArray(req.body?.reviews) ? req.body.reviews : [];
    const product = liveCatalog.find((p) => p.id === productId);
    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    const combinedReviews = [...product.reviews, ...extraReviews];
    const ai = getGeminiClient();

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: JSON.stringify({
        productName: product.name,
        specs: product.specs,
        reviews: combinedReviews,
      }),
      config: {
        systemInstruction:
          'Summarize customer reviews objectively for ShopSmart AI. Identify recurring praise, common complaints, overall sentiment, and who should buy or skip this product.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headlineSummary: { type: Type.STRING },
            overallSentiment: { type: Type.STRING },
            pros: { type: Type.ARRAY, items: { type: Type.STRING } },
            cons: { type: Type.ARRAY, items: { type: Type.STRING } },
            bestFor: { type: Type.STRING },
          },
          required: ['headlineSummary', 'overallSentiment', 'pros', 'cons', 'bestFor'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err);
  }
});

// 3. Product Specification Explainer
app.post('/api/ai/explain-specs', async (req, res) => {
  try {
    const productId = typeof req.body?.productId === 'string' ? req.body.productId : '';
    const product = liveCatalog.find((p) => p.id === productId);
    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: JSON.stringify({
        productName: product.name,
        category: product.category,
        specs: product.specs,
      }),
      config: {
        systemInstruction:
          'Translate each technical specification into plain, everyday shopper language explaining real-world impact (battery, speed, screen smoothness, portability). Keep each explanation to 1 crisp sentence.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            overview: { type: Type.STRING },
            explanations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  specKey: { type: Type.STRING },
                  specValue: { type: Type.STRING },
                  plainExplanation: { type: Type.STRING },
                },
                required: ['specKey', 'specValue', 'plainExplanation'],
              },
            },
          },
          required: ['overview', 'explanations'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err);
  }
});

// 4. Smart Budget Optimizer
app.post('/api/ai/budget-optimizer', async (req, res) => {
  try {
    const budgetINR = Number(req.body?.budgetINR) || 60000;
    const useCase = typeof req.body?.useCase === 'string' ? req.body.useCase.trim() : 'Everyday productivity';
    const ai = getGeminiClient();
    const digest = buildCatalogDigest(liveCatalog);

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: JSON.stringify({
        maxBudgetINR: budgetINR,
        useCase,
        catalog: digest,
      }),
      config: {
        systemInstruction:
          'You are ShopSmart AI Budget Optimizer. Given a maximum budget in INR and a user goal, assemble the highest-value shortlist (single item or multi-item bundle) whose combined lowest prices stay within or closest to the budget. If the top match exceeds the budget, explicitly suggest the best lower-cost alternative.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            strategySummary: { type: Type.STRING },
            totalEstimatedCostINR: { type: Type.NUMBER },
            withinBudget: { type: Type.BOOLEAN },
            selectedProductIds: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            allocationNotes: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: [
            'strategySummary',
            'totalEstimatedCostINR',
            'withinBudget',
            'selectedProductIds',
            'allocationNotes',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err);
  }
});

// 5. Visual Product Search (Image Upload -> Catalog Match)
app.post('/api/ai/visual-search', async (req, res) => {
  try {
    const base64Data = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'image/jpeg';
    if (!base64Data) {
      return res.status(400).json({ error: 'Please upload a valid product image.' });
    }

    const ai = getGeminiClient();
    const digest = buildCatalogDigest(liveCatalog);

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
          {
            text: `Identify the consumer product shown in this image and match it to the closest products in this catalog: ${JSON.stringify(digest)}`,
          },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            detectedSubject: { type: Type.STRING },
            detectedCategory: { type: Type.STRING },
            matchedProductIds: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            reasoning: { type: Type.STRING },
          },
          required: ['detectedSubject', 'detectedCategory', 'matchedProductIds', 'reasoning'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err);
  }
});

async function startServer() {
  const PORT = 3000;
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ShopSmart AI running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
