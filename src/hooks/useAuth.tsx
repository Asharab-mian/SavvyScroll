import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User, Session } from "@supabase/supabase-js";
import { ensureProfile } from "@/lib/profileBootstrap";
import {
  forgetRememberedSession,
  readRememberedRefreshToken,
  rememberSession,
} from "@/lib/authSession";

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  loading: true,
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const sync = (next: Session | null) => {
      if (!active) return;
      setSession(next);
      setUser(next?.user ?? null);
      setLoading(false);

      if (next) rememberSession(next);
    };

    // Keep one listener for the whole app: it restores the session on boot and
    // refreshes the remembered copy whenever Supabase rotates the tokens.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === "SIGNED_OUT") forgetRememberedSession();

      if (event === "INITIAL_SESSION") {
        // A stored session is safe to show immediately. When there is none we
        // keep loading until the refresh-cookie fallback in `restoreSession`
        // has had a chance to run, otherwise the profile page could bounce the
        // learner to the sign-in screen while we are still restoring them.
        if (next) sync(next);
        return;
      }

      sync(next);

      if (next?.user && event === "SIGNED_IN") {
        // Never await Supabase calls inside this callback; schedule the
        // profile bootstrap for the next tick instead.
        window.setTimeout(() => {
          void ensureProfile(next.user);
        }, 0);
      }
    });

    const restoreSession = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        let restored = data.session ?? null;

        // Safety net: if storage was cleared but the 30-day refresh cookie is
        // still present, rebuild the session so the learner stays signed in.
        if (!restored) {
          const refreshToken = readRememberedRefreshToken();
          if (refreshToken) {
            const { data: refreshed, error } = await supabase.auth.refreshSession({
              refresh_token: refreshToken,
            });

            if (!error && refreshed.session) {
              restored = refreshed.session;
            } else if (error) {
              // Only drop the remembered token when Supabase says it is no
              // longer valid. A flaky network should not sign the learner out.
              const status =
                typeof error === "object" && error && "status" in error
                  ? Number(error.status)
                  : 0;

              if (status === 400 || status === 401 || status === 403) {
                forgetRememberedSession();
              }
            }
          }
        }

        if (!active) return;

        if (restored) {
          sync(restored);
          window.setTimeout(() => {
            void ensureProfile(restored.user);
          }, 0);
        }
      } catch (error) {
        console.warn("[auth] Could not restore the saved session:", error);
      } finally {
        if (active) setLoading(false);
      }
    };

    void restoreSession();

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  // Presence heartbeat: keep the learner marked as online while they browse.
  useEffect(() => {
    const userId = user?.id;
    if (!userId) return;

    const touch = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void supabase
        .from("profiles")
        .update({ last_seen: new Date().toISOString() })
        .eq("id", userId)
        .then(({ error }) => {
          if (error) console.warn("[presence] heartbeat failed:", error.message);
        });
    };

    const interval = window.setInterval(touch, 2 * 60 * 1000);
    const onVisible = () => {
      if (document.visibilityState === "visible") touch();
    };

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [user?.id]);

  const signOut = useCallback(async () => {
    forgetRememberedSession();
    try {
      await supabase.auth.signOut();
    } catch (error) {
      console.warn("[auth] Sign out failed:", error);
    } finally {
      setSession(null);
      setUser(null);
      setLoading(false);
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, session, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

export function useUser() {
  const { user, loading } = useAuth();
  return { user, loading };
}
