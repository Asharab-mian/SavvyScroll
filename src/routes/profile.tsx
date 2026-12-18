import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { Logo } from "@/components/Logo";

export const Route = createFileRoute("/profile")({
  component: ProfileLayout,
});

function ProfileLayout() {
  return (
    <div className="min-h-screen bg-canvas font-sans text-ink">
      <div className="border-b border-line bg-white/90 backdrop-blur-sm">
        <div className="mx-auto flex h-14 w-full max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link to="/feed" className="flex items-center gap-2.5">
            <Logo size={28} className="shrink-0" />
            <span className="font-serif text-lg font-bold text-matte-black">
              Savvy<span className="text-muted-rose">Scroll</span>
            </span>
          </Link>

          <div className="flex items-center gap-1">
            <Link
              to="/messages"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-charcoal transition-colors hover:bg-brand-soft hover:text-brand"
            >
              <MessageCircle className="h-4 w-4" />
              Messages
            </Link>
            <Link
              to="/feed"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-charcoal transition-colors hover:bg-brand-soft hover:text-brand"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to feed
            </Link>
          </div>
        </div>
      </div>

      <main className="mx-auto w-full max-w-4xl pb-16">
        <Outlet />
      </main>
    </div>
  );
}
