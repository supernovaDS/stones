import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { clearLocalWorkspaceData } from "../db/schema";
import { hasSupabaseConfig, supabase } from "../lib/supabaseClient";
import { useAppStore } from "../store/useAppStore";
import { syncManager } from "../sync/syncManager";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(hasSupabaseConfig);
  const [error, setError] = useState("");

  const mountedRef = useRef(true);
  const reconcileQueueRef = useRef(Promise.resolve());
  const lastCleanedUserIdRef = useRef(null);

  const enqueueReconcile = useCallback((task) => {
    const next = reconcileQueueRef.current.then(task, task);
    reconcileQueueRef.current = next.catch(() => {});
    return next;
  }, []);

  const reconcileUserSession = useCallback(async (nextSession) => {
    const nextUser = nextSession?.user ?? null;
    const currentUserId = localStorage.getItem("stones-current-user-id");

    if (nextUser?.id) {
      if (!currentUserId || currentUserId !== nextUser.id) {
        // Anonymous/unauthenticated local data or different account: purge local DB before setting active user
        syncManager.cancel();
        await useAppStore.getState().cancelPendingBlockWrites?.();
        await clearLocalWorkspaceData();
        useAppStore.getState().resetWorkspaceState?.();
        localStorage.setItem("stones-current-user-id", nextUser.id);
      }
      lastCleanedUserIdRef.current = null;
    } else if (currentUserId && lastCleanedUserIdRef.current !== currentUserId) {
      // Session ended / signed out externally: purge previous user's local database once
      syncManager.cancel();
      await useAppStore.getState().cancelPendingBlockWrites?.();
      await clearLocalWorkspaceData();
      useAppStore.getState().resetWorkspaceState?.();
      lastCleanedUserIdRef.current = currentUserId;
    }

    if (!mountedRef.current) return;
    setSession(nextSession);
    setUser(nextUser);
    setLoading(false);
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    if (!supabase) {
      setLoading(false);
      return () => {
        mountedRef.current = false;
      };
    }

    // Queue initial getSession() before registering onAuthStateChange so any
    // immediate auth transitions execute strictly after initial session reconciliation.
    void enqueueReconcile(async () => {
      try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (!mountedRef.current) return;
        if (sessionError) setError(sessionError.message);
        await reconcileUserSession(data?.session ?? null);
      } catch (err) {
        if (!mountedRef.current) return;
        setError(err?.message || "Failed to restore session.");
        setLoading(false);
      }
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      void enqueueReconcile(async () => {
        await reconcileUserSession(nextSession ?? null);
        if (!mountedRef.current) return;
        setError("");

        if ((event === "SIGNED_IN" || nextSession) && (window.location.hash || window.location.search)) {
          if (
            window.location.hash.includes("access_token") ||
            window.location.hash === "#" ||
            window.location.search.includes("code=")
          ) {
            window.history.replaceState(null, "", window.location.pathname);
          }
        }
      });
    });

    return () => {
      mountedRef.current = false;
      authListener.subscription.unsubscribe();
    };
  }, [enqueueReconcile, reconcileUserSession]);

  const signUp = useCallback(async ({ email, password }) => {
    if (!supabase) throw new Error("Supabase is not configured.");
    setError("");
    const { data, error: authError } = await supabase.auth.signUp({ email, password });

    if (authError) {
      setError(authError.message);
      throw authError;
    }

    if (
      data?.user &&
      !data.session &&
      (!data.user.identities || data.user.identities.length === 0)
    ) {
      const msg = "An account with this email already exists. Please log in instead.";
      setError(msg);
      throw new Error(msg);
    }

    return data;
  }, []);

  const signIn = useCallback(async ({ email, password }) => {
    if (!supabase) throw new Error("Supabase is not configured.");
    setError("");
    const { data, error: authError } = await supabase.auth.signInWithPassword({
      email,
      password
    });
    if (authError) {
      setError(authError.message);
      throw authError;
    }
    return data;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (!supabase) throw new Error("Supabase is not configured.");
    setError("");
    const { data, error: authError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: window.location.origin
      }
    });
    if (authError) {
      setError(authError.message);
      throw authError;
    }
    return data;
  }, []);

  const signOut = useCallback(() => {
    if (!supabase) return Promise.resolve();

    return enqueueReconcile(async () => {
      if (mountedRef.current) setError("");

      const activeId = localStorage.getItem("stones-current-user-id");
      syncManager.cancel();
      await useAppStore.getState().cancelPendingBlockWrites?.();

      let signOutError = null;
      let localSignOutSucceeded = false;

      try {
        const { error: authError } = await supabase.auth.signOut();
        if (authError) {
          signOutError = authError;
        } else {
          localSignOutSucceeded = true;
        }
      } catch (err) {
        signOutError = err;
      }

      if (!localSignOutSucceeded) {
        try {
          const { error: localError } = await supabase.auth.signOut({ scope: "local" });
          if (!localError) {
            localSignOutSucceeded = true;
          }
        } catch {
          // ignore local fallback error; proceed to local cleanup
        }
      }

      await clearLocalWorkspaceData();
      useAppStore.getState().resetWorkspaceState?.();
      lastCleanedUserIdRef.current = activeId || "__signed_out__";

      if (mountedRef.current) {
        setSession(null);
        setUser(null);
        setLoading(false);
        if (signOutError && !localSignOutSucceeded) {
          setError(signOutError.message || "Failed to sign out.");
        }
      }

      if (signOutError && !localSignOutSucceeded) {
        throw signOutError;
      }
    });
  }, [enqueueReconcile]);

  const value = useMemo(
    () => ({
      authEnabled: hasSupabaseConfig,
      session,
      user,
      loading,
      error,
      signUp,
      signIn,
      signInWithGoogle,
      signOut
    }),
    [error, loading, session, signIn, signInWithGoogle, signOut, signUp, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
