import { beforeEach, describe, expect, it } from "vitest";
import type { Session } from "@supabase/supabase-js";
import {
  forgetRememberedSession,
  readRememberedEmail,
  readRememberedRefreshToken,
  readRememberedUser,
  rememberSession,
} from "@/lib/authSession";

function makeSession(): Session {
  return {
    access_token: "access-token",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: "refresh-token-123",
    user: {
      id: "user-1",
      email: "learner@example.com",
      user_metadata: { display_name: "Ashar" },
      app_metadata: {},
      aud: "authenticated",
      created_at: new Date().toISOString(),
    },
  } as unknown as Session;
}

beforeEach(() => {
  forgetRememberedSession();
  window.localStorage.clear();
  document.cookie = "savvyscroll_refresh=; Path=/; Max-Age=0";
});

describe("remembered sign-in", () => {
  it("keeps the refresh token and user details for the next visit", () => {
    rememberSession(makeSession());

    expect(readRememberedRefreshToken()).toBe("refresh-token-123");
    expect(readRememberedUser()?.displayName).toBe("Ashar");
    expect(readRememberedEmail()).toBe("learner@example.com");
  });

  it("clears the session but keeps the email for the login form", () => {
    rememberSession(makeSession());
    forgetRememberedSession();

    expect(readRememberedRefreshToken()).toBeNull();
    expect(readRememberedUser()).toBeNull();
    expect(readRememberedEmail()).toBe("learner@example.com");
  });
});
