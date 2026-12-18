import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { sanitizeInterests } from "@/lib/studyInterests";

/**
 * Makes sure every signed-in learner has a row in `profiles`.
 *
 * This is what lets the "User Profile" link work straight after sign-up: the
 * profile is created from the account metadata (or healed if it was never
 * created), and `last_seen` is refreshed so the learner shows as online.
 */

export interface ProfileRecord {
  id: string;
  username: string | null;
  full_name: string | null;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  current_study_topic: string | null;
  study_interests: string[] | null;
  is_ai_bot: boolean | null;
  last_seen: string | null;
}

const PROFILE_COLUMNS =
  "id, username, full_name, display_name, avatar_url, bio, current_study_topic, study_interests, is_ai_bot, last_seen";

const LAST_SEEN_REFRESH_MS = 5 * 60 * 1000;
const inFlight = new Map<string, Promise<ProfileRecord | null>>();

function metadata(user: User): Record<string, unknown> {
  return (user.user_metadata ?? {}) as Record<string, unknown>;
}

function firstString(values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function displayNameFor(user: User): string {
  const meta = metadata(user);
  return (
    firstString([
      meta["display_name"],
      meta["full_name"],
      meta["name"],
      user.email?.split("@")[0],
    ]) ?? "Learner"
  );
}

function fullNameFor(user: User): string | null {
  const meta = metadata(user);
  return firstString([meta["full_name"], meta["name"]]);
}

function avatarFor(user: User): string | null {
  const meta = metadata(user);
  return firstString([meta["avatar_url"], meta["picture"]]);
}

function interestsFor(user: User): string[] {
  const meta = metadata(user);
  return sanitizeInterests(meta["study_interests"]);
}

function usernameRoot(user: User): string {
  const meta = metadata(user);
  const raw =
    firstString([
      meta["username"],
      meta["display_name"],
      meta["full_name"],
      meta["name"],
      user.email?.split("@")[0],
    ]) ?? "learner";

  const normalized = raw
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_]+/g, "")
    .slice(0, 24);

  if (normalized.length >= 3) return normalized;
  return `${normalized || "learner"}${Math.floor(100 + Math.random() * 900)}`.slice(0, 30);
}

function withSuffix(root: string, attempt: number): string {
  if (attempt === 0) return root;
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${root.slice(0, 30 - suffix.length)}${suffix}`;
}

async function pickAvailableUsername(user: User, attempt: number): Promise<string> {
  const root = usernameRoot(user);
  const candidate = withSuffix(root, attempt);

  if (attempt === 0) {
    const { data } = await supabase
      .from("profiles")
      .select("id")
      .eq("username", candidate)
      .maybeSingle();
    if (!data) return candidate;
    return withSuffix(root, 1);
  }

  return candidate;
}

async function provisionProfile(user: User): Promise<ProfileRecord | null> {
  const { data: existing, error: lookupError } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", user.id)
    .maybeSingle();

  if (lookupError) {
    console.warn("[profile] lookup failed:", lookupError.message);
    return null;
  }

  if (existing) {
    const row = existing as ProfileRecord;
    const patch: {
      username?: string;
      last_seen?: string;
      study_interests?: string[];
      display_name?: string;
      full_name?: string;
      avatar_url?: string;
    } = {};

    if (!row.username) {
      const username = await pickAvailableUsername(user, 0);
      if (username) patch.username = username;
    }

    // Heal sign-ups where the trigger only stored the essentials.
    const meta = metadata(user);
    if (!row.display_name) {
      const displayName = firstString([meta["display_name"], meta["full_name"], meta["name"]]);
      if (displayName) patch.display_name = displayName;
    }
    if (!row.full_name) {
      const fullName = fullNameFor(user);
      if (fullName) patch.full_name = fullName;
    }
    if (!row.avatar_url) {
      const avatar = avatarFor(user);
      if (avatar) patch.avatar_url = avatar;
    }

    // Heal sign-ups where interests were chosen before a profile existed
    // (e.g. email confirmation meant the row was created elsewhere).
    if (!row.study_interests || row.study_interests.length === 0) {
      const interests = interestsFor(user);
      if (interests.length > 0) patch.study_interests = interests;
    }

    const lastSeen = row.last_seen ? Date.parse(row.last_seen) : 0;
    if (!lastSeen || Date.now() - lastSeen > LAST_SEEN_REFRESH_MS) {
      patch.last_seen = new Date().toISOString();
    }

    if (Object.keys(patch).length === 0) return row;

    const { data: updated, error: updateError } = await supabase
      .from("profiles")
      .update(patch)
      .eq("id", user.id)
      .select(PROFILE_COLUMNS)
      .maybeSingle();

    if (updateError) {
      // A blocked `last_seen` ping should never stop the profile from loading.
      console.warn("[profile] refresh failed:", updateError.message);
      return row;
    }

    return (updated as ProfileRecord | null) ?? { ...row, ...patch };
  }

  // No profile yet: create it from the account so the profile page works.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const username = await pickAvailableUsername(user, attempt);

    const { data: inserted, error: insertError } = await supabase
      .from("profiles")
      .insert({
        id: user.id,
        username,
        display_name: displayNameFor(user),
        full_name: fullNameFor(user),
        avatar_url: avatarFor(user),
        study_interests: interestsFor(user),
        last_seen: new Date().toISOString(),
      })
      .select(PROFILE_COLUMNS)
      .single();

    if (!insertError && inserted) return inserted as ProfileRecord;

    if (insertError?.code === "23505") {
      // The row (or the username) may already exist from a trigger or a race.
      const { data: raced } = await supabase
        .from("profiles")
        .select(PROFILE_COLUMNS)
        .eq("id", user.id)
        .maybeSingle();

      if (raced) return raced as ProfileRecord;
      continue;
    }

    if (insertError) {
      console.warn("[profile] could not create profile:", insertError.message);
      return null;
    }

    // Insert succeeded but the returning select was hidden by RLS.
    const { data: created } = await supabase
      .from("profiles")
      .select(PROFILE_COLUMNS)
      .eq("id", user.id)
      .maybeSingle();

    return (created as ProfileRecord | null) ?? null;
  }

  return null;
}

/**
 * Returns the learner's profile row, creating or repairing it when needed.
 * Concurrent calls for the same learner share one request.
 */
export function ensureProfile(
  user: User,
  options: { force?: boolean } = {},
): Promise<ProfileRecord | null> {
  const pending = inFlight.get(user.id);
  if (pending && !options.force) return pending;

  const task = provisionProfile(user).finally(() => {
    if (inFlight.get(user.id) === task) inFlight.delete(user.id);
  });

  inFlight.set(user.id, task);
  return task;
}
