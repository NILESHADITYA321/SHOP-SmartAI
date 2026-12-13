export type ProductCategory =
  | 'Laptops'
  | 'Smartphones'
  | 'Audio'
  | 'Wearables'
  | 'Monitors'
  | 'Accessories'
  | 'Home Appliances';

export type RetailerId = 'amazon' | 'flipkart' | 'croma' | 'reliance' | 'official';

export interface RetailerOffer {
  retailerId: RetailerId;
  retailerName: string;
  currentPrice: number;
  originalMrp: number;
  inStock: boolean;
  sellerName: string;
  sellerRating: number;
  deliveryFee: number;
  deliveryEta: string;
  productUrl: string;
  lastUpdatedMinutesAgo: number;
}

export interface PriceHistoryPoint {
  date: string;
  amazon: number;
  flipkart: number;
  croma: number;
  reliance: number;
  lowest: number;
}

export interface SeedReview {
  id: string;
  authorName: string;
  rating: number;
  title: string;
  comment: string;
  date: string;
  verifiedSource: string;
}

export interface Product {
  id: string;
  name: string;
  brand: string;
  category: ProductCategory;
  modelNumber: string;
  description: string;
  imageUrl?: string;
  illustrationType?: 'tablet' | 'keyboard' | 'camera' | 'purifier';
  mrp: number;
  rating: number;
  reviewCount: number;
  popularityScore: number;
  offers: RetailerOffer[];
  priceHistory: PriceHistoryPoint[];
  specs: Record<string, string>;
  compatibleWith: string[];
  reviews: SeedReview[];
  status: 'active' | 'archived';
}

export type BuyingVerdict =
  | 'Buy Now'
  | 'Good Deal'
  | 'Fair Price'
  | 'Wait for a Better Deal';

export interface BuyingRecommendation {
  verdict: BuyingVerdict;
  currentLowest: number;
  historicalLow: number;
  historicalHigh: number;
  historicalAvg: number;
  savingsVsAverage: number;
  savingsVsAveragePercent: number;
  distanceFromLowPercent: number;
  dealQualityScore: number;
  dealAuthenticity: 'Genuine Deal' | 'Moderate Offer' | 'Inflated MRP Alert';
  reasons: string[];
}

export interface WatchlistEntry {
  id: string;
  userId: string;
  productId: string;
  productName: string;
  targetPrice: number;
  currentLowestPrice: number;
  preferredRetailer: string;
  alertEnabled: boolean;
  minDropPercent: number;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PriceNotificationEntry {
  id: string;
  userId: string;
  productId: string;
  productName: string;
  retailerName: string;
  notificationType: 'target_reached' | 'new_low' | 'price_drop' | 'back_in_stock';
  message: string;
  previousPrice: number;
  detectedPrice: number;
  isRead: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BasketEntry {
  id: string;
  userId: string;
  productId: string;
  productName: string;
  quantity: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserReviewEntry {
  id: string;
  userId: string;
  authorName: string;
  productId: string;
  rating: number;
  title: string;
  comment: string;
  sentiment: 'positive' | 'mixed' | 'negative';
  status: 'published' | 'hidden';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: 'customer' | 'admin';
  preferredCategories: string[];
  preferredRetailers: string[];
  notifyEmail: boolean;
  notifyBrowser: boolean;
}

export interface SmartBasketAnalysis {
  itemCount: number;
  totalUnits: number;
  singleRetailerTotals: {
    retailerId: RetailerId;
    retailerName: string;
    subtotal: number;
    deliveryTotal: number;
    grandTotal: number;
    allInStock: boolean;
  }[];
  optimalSplit: {
    grandTotal: number;
    subtotal: number;
    deliveryTotal: number;
    savingsVsCheapestSingle: number;
    assignments: {
      productId: string;
      productName: string;
      quantity: number;
      retailerName: string;
      unitPrice: number;
      deliveryFee: number;
      lineTotal: number;
    }[];
  };
}
