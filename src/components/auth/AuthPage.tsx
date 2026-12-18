import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  MailCheck,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { AuthLayout, AuthLoading } from "@/components/auth/AuthLayout";
import { InterestPicker } from "@/components/auth/InterestPicker";
import {
  FormAlert,
  FormHeader,
  authInputClassName as inputClassName,
  authPrimaryButtonClassName as primaryButtonClassName,
} from "@/components/auth/AuthUi";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { ensureProfile } from "@/lib/profileBootstrap";
import { readRememberedEmail, rememberSession } from "@/lib/authSession";
import { describeAuthError, isValidEmail } from "@/lib/authMessages";
import { cn } from "@/lib/utils";

const MAX_INTERESTS = 3;
const MIN_PASSWORD_LENGTH = 8;

interface AuthPageProps {
  mode: "login" | "signup";
}

function PasswordField({
  id,
  value,
  onChange,
  visible,
  onToggle,
  autoComplete,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  visible: boolean;
  onToggle: () => void;
  autoComplete: string;
  placeholder: string;
}) {
  return (
    <div className="relative">
      <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-gray" />
      <Input
        id={id}
        type={visible ? "text" : "password"}
        required
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete={autoComplete}
        placeholder={placeholder}
        className={cn(inputClassName, "pr-11")}
      />
      <button
        type="button"
        onClick={onToggle}
        aria-label={visible ? "Hide password" : "Show password"}
        className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-slate-gray transition-colors hover:text-muted-rose focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-dusty-rose"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

export function AuthPage({ mode }: AuthPageProps) {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  // Login
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Sign up
  const [fullName, setFullName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [interests, setInterests] = useState<string[]>([]);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [awaitingEmail, setAwaitingEmail] = useState<string | null>(null);

  useEffect(() => {
    setEmail(readRememberedEmail());
  }, []);

  useEffect(() => {
    if (!authLoading && user) {
      void navigate({ to: "/feed", replace: true });
    }
  }, [authLoading, user, navigate]);

  if (authLoading || user) {
    return <AuthLoading />;
  }

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    if (loading) return;

    setError(null);
    const trimmedEmail = email.trim();

    if (!isValidEmail(trimmedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (!password) {
      setError("Please enter your password.");
      return;
    }

    setLoading(true);
    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (signInError) {
        setError(describeAuthError(signInError.message));
        return;
      }

      if (data.session) {
        rememberSession(data.session);
        try {
          await ensureProfile(data.session.user);
        } catch (profileError) {
          console.warn("[auth] Profile sync failed after sign in:", profileError);
        }
      }

      await navigate({ to: "/feed", replace: true });
    } catch (signInError) {
      setError(
        describeAuthError(signInError instanceof Error ? signInError.message : "Sign in failed."),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (event: FormEvent) => {
    event.preventDefault();
    if (loading) return;

    setError(null);
    const trimmedName = fullName.trim();
    const trimmedEmail = signupEmail.trim();

    if (trimmedName.length < 2) {
      setError("Please enter your full name.");
      return;
    }
    if (!isValidEmail(trimmedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (signupPassword.length < MIN_PASSWORD_LENGTH) {
      setError(`Your password needs at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (interests.length === 0) {
      setError("Choose at least one study interest so we can personalise your feed.");
      return;
    }
    if (!acceptTerms) {
      setError("Please accept the Terms of Service and Privacy Policy to continue.");
      return;
    }

    setLoading(true);
    try {
      const signUpOptions: {
        emailRedirectTo?: string;
        data: {
          display_name: string;
          full_name: string;
          study_interests: string[];
        };
      } = {
        data: {
          display_name: trimmedName,
          full_name: trimmedName,
          study_interests: interests,
        },
      };

      if (typeof window !== "undefined") {
        signUpOptions.emailRedirectTo = `${window.location.origin}/feed`;
      }

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: trimmedEmail,
        password: signupPassword,
        options: signUpOptions,
      });

      if (signUpError) {
        setError(describeAuthError(signUpError.message));
        return;
      }

      // Supabase hides existing accounts by returning a user with no identities.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setError("An account with this email already exists. Try signing in instead.");
        return;
      }

      if (data.session && data.user) {
        rememberSession(data.session);
        try {
          await ensureProfile(data.user, { force: true });
        } catch (profileError) {
          console.warn("[auth] Profile creation failed after sign up:", profileError);
        }
        await navigate({ to: "/feed", replace: true });
        return;
      }

      setAwaitingEmail(trimmedEmail);
    } catch (signUpError) {
      setError(
        describeAuthError(signUpError instanceof Error ? signUpError.message : "Sign up failed."),
      );
    } finally {
      setLoading(false);
    }
  };

  if (mode === "signup" && awaitingEmail) {
    return (
      <AuthLayout>
        <div className="text-center">
          <span className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-soft-blush text-muted-rose">
            <MailCheck className="h-6 w-6" />
          </span>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-rose">
            Check your inbox
          </p>
          <h1 className="mt-2 font-serif text-[1.75rem] font-semibold leading-tight tracking-tight text-matte-black">
            Confirm your email
          </h1>
          <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-slate-gray">
            We sent a confirmation link to{" "}
            <span className="font-semibold text-matte-black">{awaitingEmail}</span>. Open it to
            activate your account — you&apos;ll be taken straight to your feed.
          </p>
          <p className="mx-auto mt-3 max-w-xs text-xs leading-relaxed text-slate-gray">
            It can take a minute to arrive. Remember to check your spam folder.
          </p>

          <Button asChild className={cn(primaryButtonClassName, "mt-7")}>
            <Link to="/login">
              Go to sign in
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>

          <button
            type="button"
            onClick={() => {
              setAwaitingEmail(null);
              setError(null);
            }}
            className="mt-4 text-xs font-medium text-slate-gray underline-offset-4 transition-colors hover:text-muted-rose hover:underline"
          >
            Use a different email
          </button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      {mode === "login" ? (
        <>
          <FormHeader
            eyebrow="Welcome back"
            title="Sign in to SavvyScroll"
            description="Pick up where you left off — your feed, threads and study circle are waiting."
          />

          {error && (
            <FormAlert tone="error" icon={<AlertCircle className="h-4 w-4" />}>
              {error}
            </FormAlert>
          )}

          <form onSubmit={handleLogin} className="space-y-5" noValidate>
            <div>
              <Label htmlFor="login-email" className="mb-1.5 block text-[13px] font-medium text-charcoal">
                Email address
              </Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-gray" />
                <Input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  placeholder="you@example.com"
                  className={inputClassName}
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-3">
                <Label htmlFor="login-password" className="block text-[13px] font-medium text-charcoal">
                  Password
                </Label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-medium text-muted-rose underline-offset-4 transition-colors hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-dusty-rose"
                >
                  Forgot password?
                </Link>
              </div>
              <PasswordField
                id="login-password"
                value={password}
                onChange={setPassword}
                visible={showPassword}
                onToggle={() => setShowPassword((value) => !value)}
                autoComplete="current-password"
                placeholder="Enter your password"
              />
            </div>

            <Button type="submit" disabled={loading} className={primaryButtonClassName}>
              {loading ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Signing in…
                </span>
              ) : (
                <>
                  Sign in
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          </form>

          <p className="mt-7 border-t border-hairline-gray pt-5 text-center text-sm text-slate-gray">
            New to SavvyScroll?{" "}
            <Link
              to="/signup"
              className="font-semibold text-matte-black underline-offset-4 transition-colors hover:text-muted-rose hover:underline"
            >
              Create an account
            </Link>
          </p>
        </>
      ) : (
        <>
          <FormHeader
            eyebrow="Create your account"
            title="Start learning with intent"
            description="Join a focused community of readers, students and lifelong learners."
          />

          {error && (
            <FormAlert tone="error" icon={<AlertCircle className="h-4 w-4" />}>
              {error}
            </FormAlert>
          )}

          <form onSubmit={handleSignup} className="space-y-5" noValidate>
            <div>
              <Label htmlFor="signup-name" className="mb-1.5 block text-[13px] font-medium text-charcoal">
                Full name
              </Label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-gray" />
                <Input
                  id="signup-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  autoComplete="name"
                  placeholder="Jane Doe"
                  maxLength={100}
                  className={inputClassName}
                />
              </div>
            </div>

            <div>
              <Label htmlFor="signup-email" className="mb-1.5 block text-[13px] font-medium text-charcoal">
                Email address
              </Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-gray" />
                <Input
                  id="signup-email"
                  type="email"
                  required
                  value={signupEmail}
                  onChange={(event) => setSignupEmail(event.target.value)}
                  autoComplete="email"
                  placeholder="you@example.com"
                  className={inputClassName}
                />
              </div>
            </div>

            <div>
              <Label
                htmlFor="signup-password"
                className="mb-1.5 block text-[13px] font-medium text-charcoal"
              >
                Password
              </Label>
              <PasswordField
                id="signup-password"
                value={signupPassword}
                onChange={setSignupPassword}
                visible={showPassword}
                onToggle={() => setShowPassword((value) => !value)}
                autoComplete="new-password"
                placeholder="At least 8 characters"
              />
              <p className="mt-1.5 text-xs text-slate-gray">
                Use at least {MIN_PASSWORD_LENGTH} characters.
              </p>
            </div>

            <fieldset>
              <legend className="mb-1 text-[13px] font-medium text-charcoal">
                Main study interests
              </legend>
              <p className="mb-3 text-xs leading-relaxed text-slate-gray">
                Choose up to {MAX_INTERESTS} — we&apos;ll tailor your feed around them.
              </p>
              <InterestPicker value={interests} onChange={setInterests} max={MAX_INTERESTS} />
              <p className="mt-2 text-xs text-slate-gray">
                {interests.length} of {MAX_INTERESTS} selected
              </p>
            </fieldset>

            <div className="flex items-start gap-2.5">
              <Checkbox
                id="signup-terms"
                checked={acceptTerms}
                onCheckedChange={(value) => setAcceptTerms(value === true)}
                className="mt-0.5 border-hairline-gray data-[state=checked]:border-muted-rose data-[state=checked]:bg-muted-rose"
              />
              <Label
                htmlFor="signup-terms"
                className="text-xs font-normal leading-relaxed text-slate-gray"
              >
                I agree to the{" "}
                <span className="font-semibold text-matte-black">Terms of Service</span> and{" "}
                <span className="font-semibold text-matte-black">Privacy Policy</span>.
              </Label>
            </div>

            <Button type="submit" disabled={loading} className={primaryButtonClassName}>
              {loading ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Creating account…
                </span>
              ) : (
                <>
                  Create account
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          </form>

          <p className="mt-7 border-t border-hairline-gray pt-5 text-center text-sm text-slate-gray">
            Already have an account?{" "}
            <Link
              to="/login"
              className="font-semibold text-matte-black underline-offset-4 transition-colors hover:text-muted-rose hover:underline"
            >
              Sign in
            </Link>
          </p>
        </>
      )}
    </AuthLayout>
  );
}

