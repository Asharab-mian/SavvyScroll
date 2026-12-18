import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/components/auth/AuthPage";

export const Route = createFileRoute("/login")({
  component: LoginPage,
  head: () => ({
    meta: [
      { title: "Sign In — SavvyScroll" },
      {
        name: "description",
        content: "Sign in to SavvyScroll and continue learning with a focused study community.",
      },
    ],
  }),
});

function LoginPage() {
  return <AuthPage mode="login" />;
}
