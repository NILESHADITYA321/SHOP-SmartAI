import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase.ts';
import { ensureUserProfile, updateUserPreferences } from '../services/firestoreService.ts';
import type { UserProfile } from '../types/shopsmart.ts';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  isAdmin: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  savePreferences: (updates: {
    displayName: string;
    preferredCategories: string[];
    preferredRetailers: string[];
    notifyEmail: boolean;
    notifyBrowser: boolean;
  }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          const loaded = await ensureUserProfile({
            uid: firebaseUser.uid,
            email: firebaseUser.email ?? 'shopper@shopsmart.ai',
            displayName: firebaseUser.displayName ?? 'ShopSmart Member',
          });
          setProfile(loaded);
          setAuthError(null);
        } catch (err) {
          setAuthError(err instanceof Error ? err.message : 'Unable to load profile.');
        }
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setAuthError(msg);
    }
  };

  const signOutUser = async () => {
    await signOut(auth);
    setProfile(null);
  };

  const savePreferences = async (updates: {
    displayName: string;
    preferredCategories: string[];
    preferredRetailers: string[];
    notifyEmail: boolean;
    notifyBrowser: boolean;
  }) => {
    if (!user) return;
    await updateUserPreferences(user.uid, updates);
    setProfile((prev) => (prev ? { ...prev, ...updates } : prev));
  };

  const isAdmin =
    Boolean(user?.email === 'nileshaditya321@gmail.com' && user?.emailVerified) ||
    profile?.role === 'admin';

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        isAdmin,
        authError,
        signInWithGoogle,
        signOutUser,
        savePreferences,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
