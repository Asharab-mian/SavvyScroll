import type { Session, User } from "@supabase/supabase-js";

/**
 * Small helpers that keep a signed-in learner signed in.
 *
 * Supabase already persists the session in local storage. This module adds a
 * long-lived refresh-token cookie as a second safety net, so a cleared browser
 * cache or a blocked local-storage write does not force the learner to sign in
 * again, and remembers the last email + basic user details for a faster login.
 */

const REFRESH_COOKIE = "savvyscroll_refresh";
const USER_CACHE_KEY = "savvyscroll:last-user";
const EMAIL_CACHE_KEY = "savvyscroll:last-email";

const REMEMBER_SECONDS = 60 * 60 * 24 * 30; // 30 days of "stay signed in"

export interface RememberedUser {
  id: string;
  email: string | null;
  displayName: string;
  avatarUrl: string | null;
  savedAt: number;
}

function isBrowser() {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

function readCookie(name: string): string | null {
  if (!isBrowser()) return null;
  const prefix = `${name}=`;
  const match = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));

  if (!match) return null;

  const raw = match.slice(prefix.length);
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function writeCookie(name: string, value: string, maxAgeSeconds: number) {
  if (!isBrowser()) return;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${name}=${encodeURIComponent(
    value,
  )}; Path=/; Max-Age=${maxAgeSeconds}; SameSite=Lax${secure}`;
}

function deleteCookie(name: string) {
  if (!isBrowser()) return;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
}

function readJson<T>(key: string): T | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: nothing else to do */
  }
}

function userDisplayName(user: User) {
  const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  const candidates = [
    metadata["display_name"],
    metadata["full_name"],
    metadata["name"],
    user.email?.split("@")[0],
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  return "Learner";
}

function userAvatarUrl(user: User) {
  const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  const candidate = metadata["avatar_url"] ?? metadata["picture"];
  return typeof candidate === "string" && candidate ? candidate : null;
}

/** Persists the refresh token (30 days) and a small user snapshot. */
export function rememberSession(session: Session) {
  if (!isBrowser()) return;

  if (session.refresh_token) {
    writeCookie(REFRESH_COOKIE, session.refresh_token, REMEMBER_SECONDS);
  }

  writeJson(USER_CACHE_KEY, {
    id: session.user.id,
    email: session.user.email ?? null,
    displayName: userDisplayName(session.user),
    avatarUrl: userAvatarUrl(session.user),
    savedAt: Date.now(),
  } satisfies RememberedUser);

  if (session.user.email) {
    try {
      window.localStorage.setItem(EMAIL_CACHE_KEY, session.user.email);
    } catch {
      /* ignore blocked storage */
    }
  }
}

/** Clears the remembered session. The last email is kept to prefill the form. */
export function forgetRememberedSession() {
  if (!isBrowser()) return;
  deleteCookie(REFRESH_COOKIE);
  try {
    window.localStorage.removeItem(USER_CACHE_KEY);
  } catch {
    /* ignore blocked storage */
  }
}

export function readRememberedRefreshToken(): string | null {
  return readCookie(REFRESH_COOKIE);
}

export function readRememberedUser(): RememberedUser | null {
  return readJson<RememberedUser>(USER_CACHE_KEY);
}

export function readRememberedEmail(): string {
  if (!isBrowser()) return "";
  try {
    return window.localStorage.getItem(EMAIL_CACHE_KEY) ?? "";
  } catch {
    return "";
  }
}
