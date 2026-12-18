import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/components/auth/AuthPage";

export const Route = createFileRoute("/signup")({
  component: SignupPage,
  head: () => ({
    meta: [
      { title: "Create Account — SavvyScroll" },
      {
        name: "description",
        content:
          "Create your SavvyScroll account, choose your study interests and build a calmer learning feed.",
      },
    ],
  }),
});

function SignupPage() {
  return <AuthPage mode="signup" />;
}
