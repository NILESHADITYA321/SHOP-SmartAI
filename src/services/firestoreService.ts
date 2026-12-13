import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { computeBuyingRecommendation, getBestOffer } from '../utils/priceIntelligence.ts';
import type {
  BasketEntry,
  PriceNotificationEntry,
  Product,
  UserProfile,
  UserReviewEntry,
  WatchlistEntry,
} from '../types/shopsmart.ts';

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || 'item';
}

export async function ensureUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<UserProfile> {
  const path = `users/${params.uid}`;
  const ref = doc(db, 'users', params.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: String(data.uid ?? params.uid),
        email: String(data.email ?? params.email),
        displayName: String(data.displayName ?? params.displayName),
        role: data.role === 'admin' || params.email === 'nileshaditya321@gmail.com' ? 'admin' : 'customer',
        preferredCategories: Array.isArray(data.preferredCategories) ? data.preferredCategories : [],
        preferredRetailers: Array.isArray(data.preferredRetailers) ? data.preferredRetailers : [],
        notifyEmail: Boolean(data.notifyEmail ?? true),
        notifyBrowser: Boolean(data.notifyBrowser ?? false),
      };
    }

    const isBootstrapAdmin = params.email === 'nileshaditya321@gmail.com';
    const payload = {
      uid: sanitizeId(params.uid),
      email: params.email.slice(0, 200),
      displayName: (params.displayName || 'ShopSmart Member').slice(0, 100),
      role: isBootstrapAdmin ? 'admin' : 'customer',
      preferredCategories: ['Laptops', 'Smartphones'],
      preferredRetailers: ['Amazon India', 'Flipkart'],
      notifyEmail: true,
      notifyBrowser: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      uid: payload.uid,
      email: payload.email,
      displayName: payload.displayName,
      role: payload.role as 'customer' | 'admin',
      preferredCategories: payload.preferredCategories,
      preferredRetailers: payload.preferredRetailers,
      notifyEmail: payload.notifyEmail,
      notifyBrowser: payload.notifyBrowser,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserPreferences(
  uid: string,
  updates: {
    displayName: string;
    preferredCategories: string[];
    preferredRetailers: string[];
    notifyEmail: boolean;
    notifyBrowser: boolean;
  },
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: updates.displayName.trim().slice(0, 100) || 'ShopSmart Member',
      preferredCategories: updates.preferredCategories.slice(0, 8).map((c) => c.slice(0, 60)),
      preferredRetailers: updates.preferredRetailers.slice(0, 8).map((r) => r.slice(0, 60)),
      notifyEmail: Boolean(updates.notifyEmail),
      notifyBrowser: Boolean(updates.notifyBrowser),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeWatchlist(
  uid: string,
  onData: (items: WatchlistEntry[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}/watchlist`;
  const q = query(
    collection(db, 'users', uid, 'watchlist'),
    where('userId', '==', uid),
    limit(50),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: WatchlistEntry[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<WatchlistEntry, 'id'>),
      }));
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export async function upsertWatchlistItem(
  uid: string,
  product: Product,
  config: {
    targetPrice: number;
    preferredRetailer: string;
    alertEnabled: boolean;
    minDropPercent: number;
    notes?: string;
  },
): Promise<void> {
  const itemId = sanitizeId(product.id);
  const path = `users/${uid}/watchlist/${itemId}`;
  const ref = doc(db, 'users', uid, 'watchlist', itemId);
  const best = getBestOffer(product);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const updatePayload: Record<string, unknown> = {
        targetPrice: Math.max(1, Math.round(config.targetPrice)),
        currentLowestPrice: best.currentPrice,
        preferredRetailer: config.preferredRetailer.slice(0, 60),
        alertEnabled: Boolean(config.alertEnabled),
        minDropPercent: Math.min(95, Math.max(0, Math.round(config.minDropPercent))),
        updatedAt: serverTimestamp(),
      };
      if (config.notes !== undefined) {
        updatePayload.notes = config.notes.slice(0, 300);
      }
      await updateDoc(ref, updatePayload);
    } else {
      const createPayload: Record<string, unknown> = {
        userId: uid,
        productId: itemId,
        productName: product.name.slice(0, 160),
        targetPrice: Math.max(1, Math.round(config.targetPrice)),
        currentLowestPrice: best.currentPrice,
        preferredRetailer: config.preferredRetailer.slice(0, 60),
        alertEnabled: Boolean(config.alertEnabled),
        minDropPercent: Math.min(95, Math.max(0, Math.round(config.minDropPercent))),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (config.notes && config.notes.trim().length > 0) {
        createPayload.notes = config.notes.trim().slice(0, 300);
      }
      await setDoc(ref, createPayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateWatchlistItem(
  uid: string,
  itemId: string,
  updates: {
    targetPrice: number;
    preferredRetailer: string;
    alertEnabled: boolean;
    minDropPercent: number;
  },
): Promise<void> {
  const safeId = sanitizeId(itemId);
  const path = `users/${uid}/watchlist/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'watchlist', safeId), {
      targetPrice: Math.max(1, Math.round(updates.targetPrice)),
      preferredRetailer: updates.preferredRetailer.slice(0, 60),
      alertEnabled: Boolean(updates.alertEnabled),
      minDropPercent: Math.min(95, Math.max(0, Math.round(updates.minDropPercent))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeWatchlistItem(uid: string, itemId: string): Promise<void> {
  const safeId = sanitizeId(itemId);
  const path = `users/${uid}/watchlist/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'watchlist', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeNotifications(
  uid: string,
  onData: (items: PriceNotificationEntry[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}/notifications`;
  const q = query(
    collection(db, 'users', uid, 'notifications'),
    where('userId', '==', uid),
    limit(50),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: PriceNotificationEntry[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<PriceNotificationEntry, 'id'>),
      }));
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export async function createPriceNotification(
  uid: string,
  input: {
    productId: string;
    productName: string;
    retailerName: string;
    notificationType: 'target_reached' | 'new_low' | 'price_drop' | 'back_in_stock';
    message: string;
    previousPrice: number;
    detectedPrice: number;
  },
): Promise<void> {
  const notifId = `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `users/${uid}/notifications/${notifId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'notifications', notifId), {
      userId: uid,
      productId: sanitizeId(input.productId),
      productName: input.productName.slice(0, 160),
      retailerName: input.retailerName.slice(0, 60),
      notificationType: input.notificationType,
      message: input.message.slice(0, 300),
      previousPrice: Math.max(1, Math.round(input.previousPrice)),
      detectedPrice: Math.max(1, Math.round(input.detectedPrice)),
      isRead: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markNotificationRead(uid: string, notificationId: string): Promise<void> {
  const safeId = sanitizeId(notificationId);
  const path = `users/${uid}/notifications/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'notifications', safeId), {
      isRead: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeBasket(
  uid: string,
  onData: (items: BasketEntry[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}/basket`;
  const q = query(
    collection(db, 'users', uid, 'basket'),
    where('userId', '==', uid),
    limit(30),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: BasketEntry[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<BasketEntry, 'id'>),
      }));
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export async function upsertBasketItem(
  uid: string,
  product: Product,
  quantity: number,
): Promise<void> {
  const safeId = sanitizeId(product.id);
  const path = `users/${uid}/basket/${safeId}`;
  const ref = doc(db, 'users', uid, 'basket', safeId);
  const clampedQty = Math.min(20, Math.max(1, Math.round(quantity)));
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        quantity: clampedQty,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId: uid,
        productId: safeId,
        productName: product.name.slice(0, 160),
        quantity: clampedQty,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeBasketItem(uid: string, productId: string): Promise<void> {
  const safeId = sanitizeId(productId);
  const path = `users/${uid}/basket/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'basket', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchProductReviews(productId: string): Promise<UserReviewEntry[]> {
  const path = 'reviews';
  try {
    const q = query(
      collection(db, 'reviews'),
      where('productId', '==', sanitizeId(productId)),
      where('status', '==', 'published'),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<UserReviewEntry, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitProductReview(params: {
  uid: string;
  authorName: string;
  productId: string;
  rating: number;
  title: string;
  comment: string;
}): Promise<UserReviewEntry> {
  const reviewId = `rev_${sanitizeId(params.productId)}_${Date.now()}`;
  const path = `reviews/${reviewId}`;
  const rating = Math.min(5, Math.max(1, Math.round(params.rating)));
  const sentiment: 'positive' | 'mixed' | 'negative' =
    rating >= 4 ? 'positive' : rating === 3 ? 'mixed' : 'negative';

  try {
    await setDoc(doc(db, 'reviews', reviewId), {
      userId: params.uid,
      authorName: (params.authorName || 'Shopper').slice(0, 80),
      productId: sanitizeId(params.productId),
      rating,
      title: params.title.trim().slice(0, 120),
      comment: params.comment.trim().slice(0, 1200),
      sentiment,
      status: 'published',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      id: reviewId,
      userId: params.uid,
      authorName: (params.authorName || 'Shopper').slice(0, 80),
      productId: sanitizeId(params.productId),
      rating,
      title: params.title.trim().slice(0, 120),
      comment: params.comment.trim().slice(0, 1200),
      sentiment,
      status: 'published',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchFirestoreCatalogDocs(): Promise<
  Array<{
    id: string;
    name: string;
    brand: string;
    category: string;
    modelNumber: string;
    description: string;
    imageUrl?: string;
    status: 'active' | 'archived';
    lowestPrice: number;
    averagePrice: number;
    highestPrice: number;
    mrp: number;
  }>
> {
  const path = 'products';
  try {
    const q = query(collection(db, 'products'), where('status', '==', 'active'), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as any);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminSeedCatalogToFirestore(
  adminUid: string,
  products: Product[],
): Promise<number> {
  const path = 'products';
  try {
    const batch = writeBatch(db);
    const slice = products.slice(0, 10);
    for (const product of slice) {
      const rec = computeBuyingRecommendation(product);
      const safeId = sanitizeId(product.id);
      const ref = doc(db, 'products', safeId);
      const docData: Record<string, unknown> = {
        id: safeId,
        name: product.name.slice(0, 160),
        brand: product.brand.slice(0, 80),
        category: product.category,
        modelNumber: product.modelNumber.slice(0, 64),
        description: product.description.slice(0, 1000),
        status: product.status,
        lowestPrice: rec.currentLowest,
        averagePrice: rec.historicalAvg,
        highestPrice: rec.historicalHigh,
        mrp: product.mrp,
        createdBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (product.imageUrl) {
        docData.imageUrl = product.imageUrl.slice(0, 500);
      }
      batch.set(ref, docData);
    }
    await batch.commit();
    return slice.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminSaveCatalogProduct(
  adminUid: string,
  input: {
    id: string;
    name: string;
    brand: string;
    category: Product['category'];
    modelNumber: string;
    description: string;
    lowestPrice: number;
    averagePrice: number;
    highestPrice: number;
    mrp: number;
    status: 'active' | 'archived';
  },
): Promise<void> {
  const safeId = sanitizeId(input.id);
  const path = `products/${safeId}`;
  const ref = doc(db, 'products', safeId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        name: input.name.trim().slice(0, 160),
        brand: input.brand.trim().slice(0, 80),
        category: input.category,
        modelNumber: input.modelNumber.trim().slice(0, 64),
        description: input.description.trim().slice(0, 1000),
        status: input.status,
        lowestPrice: Math.max(1, Math.round(input.lowestPrice)),
        averagePrice: Math.max(1, Math.round(input.averagePrice)),
        highestPrice: Math.max(1, Math.round(input.highestPrice)),
        mrp: Math.max(1, Math.round(input.mrp)),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: safeId,
        name: input.name.trim().slice(0, 160),
        brand: input.brand.trim().slice(0, 80),
        category: input.category,
        modelNumber: input.modelNumber.trim().slice(0, 64),
        description: input.description.trim().slice(0, 1000),
        status: input.status,
        lowestPrice: Math.max(1, Math.round(input.lowestPrice)),
        averagePrice: Math.max(1, Math.round(input.averagePrice)),
        highestPrice: Math.max(1, Math.round(input.highestPrice)),
        mrp: Math.max(1, Math.round(input.mrp)),
        createdBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
