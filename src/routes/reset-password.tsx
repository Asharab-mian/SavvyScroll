import { useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthLayout, AuthLoading } from "@/components/auth/AuthLayout";
import {
  FormAlert,
  FormHeader,
  authInputClassName,
  authPrimaryButtonClassName,
} from "@/components/auth/AuthUi";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { describeAuthError } from "@/lib/authMessages";
import { cn } from "@/lib/utils";

const MIN_PASSWORD_LENGTH = 8;

export const Route = createFileRoute("/reset-password")({
  component: ResetPasswordPage,
  head: () => ({
    meta: [
      { title: "Choose a New Password — SavvyScroll" },
      { name: "description", content: "Set a new password for your SavvyScroll account." },
    ],
  }),
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (authLoading) {
    return <AuthLoading />;
  }

  if (!user) {
    return (
      <AuthLayout>
        <div className="text-center">
          <span className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-soft-blush text-muted-rose">
            <AlertCircle className="h-6 w-6" />
          </span>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-rose">
            Link unavailable
          </p>
          <h1 className="mt-2 font-serif text-[1.75rem] font-semibold leading-tight tracking-tight text-matte-black">
            This reset link has expired
          </h1>
          <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-slate-gray">
            Reset links can only be used once and expire after a short time. Request a fresh link
            to choose a new password.
          </p>

          <Button asChild className={cn(authPrimaryButtonClassName, "mt-7")}>
            <Link to="/forgot-password">
              Request a new link
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </AuthLayout>
    );
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (loading) return;

    setError(null);

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Your password needs at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (password !== confirmPassword) {
      setError("Those passwords don't match. Please re-enter them.");
      return;
    }

    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(describeAuthError(updateError.message));
        return;
      }

      toast.success("Password updated. You're signed in.");
      await navigate({ to: "/feed", replace: true });
    } catch (updateError) {
      setError(
        describeAuthError(updateError instanceof Error ? updateError.message : "Update failed."),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout>
      <FormHeader
        eyebrow="Account recovery"
        title="Choose a new password"
        description="Set a strong password you haven't used before. You'll stay signed in on this device."
      />

      {error && (
        <FormAlert tone="error" icon={<AlertCircle className="h-4 w-4" />}>
          {error}
        </FormAlert>
      )}

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div>
          <Label htmlFor="new-password" className="mb-1.5 block text-[13px] font-medium text-charcoal">
            New password
          </Label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-gray" />
            <Input
              id="new-password"
              type={showPassword ? "text" : "password"}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              placeholder="At least 8 characters"
              className={cn(authInputClassName, "pr-11")}
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-slate-gray transition-colors hover:text-muted-rose focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-dusty-rose"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div>
          <Label
            htmlFor="confirm-password"
            className="mb-1.5 block text-[13px] font-medium text-charcoal"
          >
            Confirm new password
          </Label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-gray" />
            <Input
              id="confirm-password"
              type={showPassword ? "text" : "password"}
              required
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              placeholder="Re-enter your new password"
              className={authInputClassName}
            />
          </div>
        </div>

        <Button type="submit" disabled={loading} className={authPrimaryButtonClassName}>
          {loading ? (
            <span className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Updating password…
            </span>
          ) : (
            <>
              Update password
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </Button>
      </form>
    </AuthLayout>
  );
}
