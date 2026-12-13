import type {
  BasketEntry,
  BuyingRecommendation,
  BuyingVerdict,
  Product,
  RetailerId,
  RetailerOffer,
  SmartBasketAnalysis,
} from '../types/shopsmart.ts';

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
}

export function getBestOffer(product: Product): RetailerOffer {
  const inStock = product.offers.filter((o) => o.inStock);
  const pool = inStock.length > 0 ? inStock : product.offers;
  return [...pool].sort(
    (a, b) => a.currentPrice + a.deliveryFee - (b.currentPrice + b.deliveryFee),
  )[0];
}

export function formatFreshness(minutesAgo: number): {
  label: string;
  tier: 'live' | 'recent' | 'stale';
} {
  if (minutesAgo <= 20) {
    return { label: `Verified ${minutesAgo}m ago`, tier: 'live' };
  }
  if (minutesAgo <= 120) {
    return { label: `Updated ${minutesAgo}m ago`, tier: 'recent' };
  }
  const hrs = Math.round(minutesAgo / 60);
  return { label: `Checked ${hrs}h ago`, tier: 'stale' };
}

export function computeBuyingRecommendation(product: Product): BuyingRecommendation {
  const bestOffer = getBestOffer(product);
  const currentLowest = bestOffer.currentPrice;

  const historyPrices = product.priceHistory.map((p) => p.lowest);
  const historicalLow = Math.min(...historyPrices, currentLowest);
  const historicalHigh = Math.max(...historyPrices, currentLowest);
  const historicalAvg = Math.round(
    historyPrices.reduce((sum, p) => sum + p, 0) / Math.max(historyPrices.length, 1),
  );

  const savingsVsAverage = historicalAvg - currentLowest;
  const savingsVsAveragePercent = Math.round((savingsVsAverage / historicalAvg) * 1000) / 10;
  const distanceFromLowPercent =
    Math.round(((currentLowest - historicalLow) / Math.max(historicalLow, 1)) * 1000) / 10;

  let verdict: BuyingVerdict;
  if (currentLowest <= historicalLow * 1.015) {
    verdict = 'Buy Now';
  } else if (savingsVsAveragePercent >= 3.5) {
    verdict = 'Good Deal';
  } else if (currentLowest <= historicalAvg * 1.02) {
    verdict = 'Fair Price';
  } else {
    verdict = 'Wait for a Better Deal';
  }

  // Genuine Deal Detector: compare retailer's advertised discount vs actual discount off 14-day average
  const advertisedDiscount = Math.round(
    ((bestOffer.originalMrp - currentLowest) / Math.max(bestOffer.originalMrp, 1)) * 100,
  );
  const mrpInflationRatio = bestOffer.originalMrp / Math.max(product.mrp, 1);

  let dealAuthenticity: BuyingRecommendation['dealAuthenticity'] = 'Moderate Offer';
  if (mrpInflationRatio > 1.08 && savingsVsAveragePercent <= 1) {
    dealAuthenticity = 'Inflated MRP Alert';
  } else if (advertisedDiscount >= 22 && savingsVsAveragePercent <= 0.5) {
    dealAuthenticity = 'Inflated MRP Alert';
  } else if (savingsVsAveragePercent >= 4 || verdict === 'Buy Now') {
    dealAuthenticity = 'Genuine Deal';
  }

  // Deal quality score (0-100) derived strictly from verifiable historical metrics
  const rawScore =
    55 +
    savingsVsAveragePercent * 4.2 -
    distanceFromLowPercent * 2.5 -
    (dealAuthenticity === 'Inflated MRP Alert' ? 22 : 0);
  const dealQualityScore = Math.max(18, Math.min(98, Math.round(rawScore)));

  const reasons: string[] = [];
  if (currentLowest <= historicalLow) {
    reasons.push(
      `At or below the 14-day historical low of ${formatINR(historicalLow)}.`,
    );
  } else {
    reasons.push(
      `Currently ${distanceFromLowPercent.toFixed(1)}% (${formatINR(currentLowest - historicalLow)}) above the recorded low of ${formatINR(historicalLow)}.`,
    );
  }

  if (savingsVsAverage > 0) {
    reasons.push(
      `Priced ${formatINR(savingsVsAverage)} (${savingsVsAveragePercent.toFixed(1)}%) below the observed average of ${formatINR(historicalAvg)}.`,
    );
  } else {
    reasons.push(
      `Trading ${formatINR(Math.abs(savingsVsAverage))} above the recent average of ${formatINR(historicalAvg)}.`,
    );
  }

  if (dealAuthenticity === 'Inflated MRP Alert') {
    reasons.push(
      `Retailer lists an inflated MRP of ${formatINR(bestOffer.originalMrp)} (${advertisedDiscount}% off), while the true historical average is ${formatINR(historicalAvg)}.`,
    );
  } else if (dealAuthenticity === 'Genuine Deal') {
    reasons.push(
      `Verified discount compared against actual historical selling prices, not just list MRP.`,
    );
  }

  return {
    verdict,
    currentLowest,
    historicalLow,
    historicalHigh,
    historicalAvg,
    savingsVsAverage,
    savingsVsAveragePercent,
    distanceFromLowPercent,
    dealQualityScore,
    dealAuthenticity,
    reasons,
  };
}

export function computeSmartBasketAnalysis(
  basketItems: BasketEntry[],
  products: Product[],
): SmartBasketAnalysis {
  const retailers: { id: RetailerId; name: string }[] = [
    { id: 'amazon', name: 'Amazon India' },
    { id: 'flipkart', name: 'Flipkart' },
    { id: 'croma', name: 'Croma' },
    { id: 'reliance', name: 'Reliance Digital' },
  ];

  const resolved = basketItems
    .map((item) => ({
      item,
      product: products.find((p) => p.id === item.productId),
    }))
    .filter((entry): entry is { item: BasketEntry; product: Product } => Boolean(entry.product));

  const totalUnits = resolved.reduce((acc, r) => acc + r.item.quantity, 0);

  const singleRetailerTotals = retailers
    .map((ret) => {
      let subtotal = 0;
      let deliveryTotal = 0;
      let allInStock = true;
      let availableCount = 0;

      for (const { item, product } of resolved) {
        const offer = product.offers.find((o) => o.retailerId === ret.id);
        if (!offer || !offer.inStock) {
          allInStock = false;
          // Estimate using average price if missing at this retailer
          const fallback = getBestOffer(product);
          subtotal += fallback.currentPrice * item.quantity;
        } else {
          availableCount += 1;
          subtotal += offer.currentPrice * item.quantity;
          deliveryTotal = Math.max(deliveryTotal, offer.deliveryFee);
        }
      }

      return {
        retailerId: ret.id,
        retailerName: ret.name,
        subtotal,
        deliveryTotal,
        grandTotal: subtotal + deliveryTotal,
        allInStock: allInStock && availableCount === resolved.length,
      };
    })
    .sort((a, b) => a.grandTotal - b.grandTotal);

  const assignments = resolved.map(({ item, product }) => {
    const best = getBestOffer(product);
    const lineTotal = best.currentPrice * item.quantity + best.deliveryFee;
    return {
      productId: product.id,
      productName: product.name,
      quantity: item.quantity,
      retailerName: best.retailerName,
      unitPrice: best.currentPrice,
      deliveryFee: best.deliveryFee,
      lineTotal,
    };
  });

  const optimalSubtotal = assignments.reduce(
    (sum, a) => sum + a.unitPrice * a.quantity,
    0,
  );
  const optimalDelivery = assignments.reduce((sum, a) => sum + a.deliveryFee, 0);
  const optimalGrand = optimalSubtotal + optimalDelivery;

  const cheapestSingle =
    singleRetailerTotals.find((s) => s.allInStock)?.grandTotal ??
    singleRetailerTotals[0]?.grandTotal ??
    optimalGrand;

  return {
    itemCount: resolved.length,
    totalUnits,
    singleRetailerTotals,
    optimalSplit: {
      grandTotal: optimalGrand,
      subtotal: optimalSubtotal,
      deliveryTotal: optimalDelivery,
      savingsVsCheapestSingle: Math.max(0, cheapestSingle - optimalGrand),
      assignments,
    },
  };
}
