"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  onAuthStateChanged,
  type User,
} from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase-client";

type AuthState = { user: User | null; loading: boolean; configError: string | null };
const ADMIN_UID = "hcPVVvCySXT71PlBHbXoLAJBJvz2";
const ADMIN_EMAIL = "muhammadrish94@gmail.com";

const AuthContext = createContext<AuthState>({ user: null, loading: true, configError: null });

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [configError, setConfigError] = useState<string | null>(null);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    let unsubscribe = () => {};
    try {
      const auth = getFirebaseAuth();
      unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
        if (nextUser) {
          const tokenResult = await nextUser.getIdTokenResult();
          if (nextUser.uid !== ADMIN_UID || nextUser.email !== ADMIN_EMAIL || tokenResult.claims.email_verified !== true) {
            await auth.signOut();
            setUser(null);
          } else {
            setUser(nextUser);
          }
        } else {
          setUser(null);
        }
        setLoading(false);
      });
    } catch (error) {
      setConfigError(error instanceof Error ? error.message : "Firebase configuration error");
      setLoading(false);
    }
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const originalFetch = window.fetch.bind(window);
    const wrappedFetch: typeof window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (!url.startsWith("/api/") || url.startsWith("/api/auth/verify")) {
        return originalFetch(input, init);
      }
      const currentUser = getFirebaseAuth().currentUser;
      const token = currentUser ? await currentUser.getIdToken() : null;
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      if (token) headers.set("Authorization", `Bearer ${token}`);
      return originalFetch(input, { ...init, headers });
    };
    window.fetch = wrappedFetch;
    return () => { window.fetch = originalFetch; };
  }, []);

  useEffect(() => {
    if (!loading && pathname !== "/login" && (!user || configError)) router.replace("/login");
    if (!loading && pathname === "/login" && user) router.replace("/");
  }, [loading, user, configError, pathname, router]);

  const value = useMemo(() => ({ user, loading, configError }), [user, loading, configError]);
  return (
    <AuthContext.Provider value={value}>
      {pathname !== "/login" && (loading || !user || !!configError) ? (
        <main className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-200">
          <p className="text-sm">Checking secure session…</p>
        </main>
      ) : children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
