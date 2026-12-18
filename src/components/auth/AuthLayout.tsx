import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, Compass, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/Logo";

interface AuthLayoutProps {
  children: ReactNode;
}

const PILLARS = [
  {
    icon: BookOpen,
    title: "Curated knowledge threads",
    description: "Book summaries, diagrams and study notes — never noise.",
  },
  {
    icon: Compass,
    title: "Learn beside focused peers",
    description: "See what others are studying right now and stay accountable.",
  },
  {
    icon: ShieldCheck,
    title: "A calm, considered feed",
    description: "No videos, no autoplay, no endless scroll. Just depth.",
  },
];

/**
 * Shared split-screen shell for the sign in, sign up and password pages.
 * White / alabaster canvas, matte black type, muted dusty rose accents only.
 */
export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className="min-h-screen bg-alabaster font-sans text-matte-black lg:grid lg:grid-cols-[1.05fr_1fr]">
      {/* Mission panel */}
      <aside className="relative hidden min-h-screen flex-col justify-between overflow-hidden border-r border-hairline-gray bg-white px-12 py-12 lg:flex xl:px-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-28 top-1/4 h-80 w-80 rounded-full bg-soft-blush/80 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 right-0 h-72 w-72 rounded-full bg-soft-blush/60 blur-3xl"
        />

        <Link
          to="/login"
          className="relative z-10 inline-flex w-fit items-center gap-3 rounded-lg focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-dusty-rose focus-visible:ring-offset-4 focus-visible:ring-offset-white"
        >
          <Logo size={40} className="shrink-0" />
          <span className="font-serif text-2xl font-bold tracking-tight text-matte-black">
            Savvy<span className="text-muted-rose">Scroll</span>
          </span>
        </Link>

        <div className="relative z-10 max-w-lg">
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-dusty-rose/70 bg-soft-blush px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-rose">
            <span className="h-1.5 w-1.5 rounded-full bg-muted-rose" />
            Knowledge-first social feed
          </p>

          <h1 className="font-serif text-[2.6rem] font-semibold leading-[1.12] tracking-tight text-matte-black xl:text-[3.1rem]">
            Scroll with intention.
            <br />
            <span className="text-muted-rose">Learn with depth.</span>
          </h1>

          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-slate-gray">
            SavvyScroll turns idle browsing into steady progress. Follow thoughtful threads, share
            what you are learning, and study alongside a community that values substance.
          </p>

          <ul className="mt-9 space-y-5">
            {PILLARS.map((pillar) => (
              <li key={pillar.title} className="flex items-start gap-3.5">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-dusty-rose/60 bg-soft-blush text-muted-rose">
                  <pillar.icon className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-matte-black">
                    {pillar.title}
                  </span>
                  <span className="mt-0.5 block text-[13px] leading-relaxed text-slate-gray">
                    {pillar.description}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative z-10 flex items-center gap-3 text-xs text-slate-gray">
          <span className="h-px w-8 bg-dusty-rose" />
          A calmer place to study, share and grow.
        </p>
      </aside>

      {/* Form panel */}
      <main className="relative flex min-h-screen items-center justify-center px-4 py-10 sm:px-8 lg:py-12">
        <div className="w-full max-w-[440px]">
          <div className="mb-7 flex items-center justify-center gap-3 lg:hidden">
            <Logo size={36} className="shrink-0" />
            <span className="font-serif text-2xl font-bold tracking-tight text-matte-black">
              Savvy<span className="text-muted-rose">Scroll</span>
            </span>
          </div>

          <div className="rounded-2xl border border-hairline-gray bg-white p-6 shadow-sm sm:p-9">
            {children}
          </div>

          <p className="mt-5 text-center text-[11px] leading-relaxed text-slate-gray">
            Protected by Supabase Auth. Your details are never shared.
          </p>
        </div>
      </main>
    </div>
  );
}

export function AuthLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-alabaster">
      <Logo size={52} className="animate-pulse" />
    </div>
  );
}
