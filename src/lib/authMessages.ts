/**
 * Turns Supabase auth errors into calm, human-readable copy for the auth pages.
 */
export function describeAuthError(message: string): string {
  const value = message.toLowerCase();

  if (value.includes("invalid login credentials")) {
    return "Incorrect email or password. Please check your details and try again.";
  }
  if (value.includes("email not confirmed")) {
    return "Please confirm your email address first. We sent a confirmation link to your inbox.";
  }
  if (
    value.includes("user already registered") ||
    value.includes("already been registered") ||
    value.includes("already exists")
  ) {
    return "An account with this email already exists. Try signing in instead.";
  }
  if (value.includes("password should be") || value.includes("password is too weak")) {
    return "Your password is too weak. Use at least 8 characters.";
  }
  if (value.includes("unable to validate email") || value.includes("invalid email")) {
    return "Please enter a valid email address.";
  }
  if (value.includes("rate limit") || value.includes("too many")) {
    return "Too many attempts. Please wait a moment and try again.";
  }
  if (value.includes("failed to fetch") || value.includes("network")) {
    return "We couldn't reach the server. Check your connection and try again.";
  }

  return message;
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}
