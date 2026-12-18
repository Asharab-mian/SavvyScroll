import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { AuthLoading } from "@/components/auth/AuthLayout";
import { useAuth } from "@/hooks/useAuth";

export const Route = createFileRoute("/")({
  component: EntryRedirect,
  head: () => ({
    meta: [
      { title: "SavvyScroll — Knowledge-First Social Feed" },
      {
        name: "description",
        content: "Transform passive scrolling into active learning with SavvyScroll.",
      },
    ],
  }),
});

/**
 * The app entry point sends signed-in learners to the main feed and everyone
 * else to the sign-in page.
 */
function EntryRedirect() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (loading) return;
    void navigate({ to: user ? "/feed" : "/login", replace: true });
  }, [loading, user, navigate]);

  return <AuthLoading />;
}
