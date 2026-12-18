import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertCircle, ArrowLeft, ArrowRight, Loader2, Mail, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthLayout } from "@/components/auth/AuthLayout";
import {
  FormAlert,
  FormHeader,
  authInputClassName,
  authPrimaryButtonClassName,
} from "@/components/auth/AuthUi";
import { supabase } from "@/integrations/supabase/client";
import { describeAuthError, isValidEmail } from "@/lib/authMessages";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/forgot-password")({
  component: ForgotPasswordPage,
  head: () => ({
    meta: [
      { title: "Reset Password — SavvyScroll" },
      { name: "description", content: "Request a password reset link for your SavvyScroll account." },
    ],
  }),
});

function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (loading) return;

    setError(null);
    const trimmedEmail = email.trim();

    if (!isValidEmail(trimmedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }

    setLoading(true);
    try {
      const resetOptions: { redirectTo?: string } = {};
      if (typeof window !== "undefined") {
        resetOptions.redirectTo = `${window.location.origin}/reset-password`;
      }

      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        trimmedEmail,
        resetOptions,
      );

      if (resetError && !/user not found/i.test(resetError.message)) {
        setError(describeAuthError(resetError.message));
        return;
      }

      setSentTo(trimmedEmail);
    } catch (resetError) {
      setError(
        describeAuthError(resetError instanceof Error ? resetError.message : "Request failed."),
      );
    } finally {
      setLoading(false);
    }
  };

  if (sentTo) {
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
            Reset link sent
          </h1>
          <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-slate-gray">
            If an account exists for{" "}
            <span className="font-semibold text-matte-black">{sentTo}</span>, we&apos;ve sent a
            link to reset your password. Open it to choose a new one.
          </p>

          <Button asChild className={cn(authPrimaryButtonClassName, "mt-7")}>
            <Link to="/login">
              <ArrowLeft className="h-4 w-4" />
              Back to sign in
            </Link>
          </Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <FormHeader
        eyebrow="Account recovery"
        title="Reset your password"
        description="Enter the email linked to your account and we'll send you a secure reset link."
      />

      {error && (
        <FormAlert tone="error" icon={<AlertCircle className="h-4 w-4" />}>
          {error}
        </FormAlert>
      )}

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div>
          <Label htmlFor="reset-email" className="mb-1.5 block text-[13px] font-medium text-charcoal">
            Email address
          </Label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-gray" />
            <Input
              id="reset-email"
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              placeholder="you@example.com"
              className={authInputClassName}
            />
          </div>
        </div>

        <Button type="submit" disabled={loading} className={authPrimaryButtonClassName}>
          {loading ? (
            <span className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Sending reset link…
            </span>
          ) : (
            <>
              Send reset link
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </Button>
      </form>

      <p className="mt-7 border-t border-hairline-gray pt-5 text-center text-sm text-slate-gray">
        Remembered your password?{" "}
        <Link
          to="/login"
          className="font-semibold text-matte-black underline-offset-4 transition-colors hover:text-muted-rose hover:underline"
        >
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
