import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft, FileText, ImagePlus, Plus } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { CreatePostModal, type CreatePostMode } from "@/components/profile/CreatePostModal";
import { Logo } from "@/components/Logo";

export const Route = createFileRoute("/create")({
  component: CreatePage,
});

function CreatePage() {
  const [mode, setMode] = useState<CreatePostMode | null>(null);
  const navigate = useNavigate();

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

          <Link
            to="/feed"
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-charcoal transition-colors hover:bg-brand-soft hover:text-brand"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to feed
          </Link>
        </div>
      </div>

      <main className="mx-auto w-full max-w-4xl px-4 pb-16 pt-8 sm:px-6">
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-soft-blush text-muted-rose">
            <Plus className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-serif text-2xl font-bold text-matte-black">Create a Post</h1>
            <p className="text-sm text-slate-gray">
              Choose how you want to share — pictures or plain text. Every post is checked by AI for
              educational value.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setMode("image")}
            className="group flex flex-col items-start rounded-2xl border border-line bg-white p-6 text-left shadow-sm transition-all duration-200 ease-out hover:border-brand-line hover:shadow-md"
          >
            <span className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-brand-soft text-brand transition-colors group-hover:bg-brand group-hover:text-white">
              <ImagePlus className="h-6 w-6" />
            </span>
            <span className="font-serif text-xl font-semibold text-matte-black">Picture Post</span>
            <span className="mt-2 text-sm leading-relaxed text-slate-gray">
              Upload one or more pictures — study notes, diagrams, book pages or visual summaries —
              with a title, description, category and tags.
            </span>
            <span className="mt-5 text-xs font-semibold uppercase tracking-wider text-muted-rose">
              Multiple images · Any image type
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMode("text")}
            className="group flex flex-col items-start rounded-2xl border border-line bg-white p-6 text-left shadow-sm transition-all duration-200 ease-out hover:border-brand-line hover:shadow-md"
          >
            <span className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-brand-soft text-brand transition-colors group-hover:bg-brand group-hover:text-white">
              <FileText className="h-6 w-6" />
            </span>
            <span className="font-serif text-xl font-semibold text-matte-black">Text Post</span>
            <span className="mt-2 text-sm leading-relaxed text-slate-gray">
              Share informational text without any pictures — study notes, explanations, key facts
              or a helpful concept breakdown.
            </span>
            <span className="mt-5 text-xs font-semibold uppercase tracking-wider text-muted-rose">
              Text only · AI educational check
            </span>
          </button>
        </div>

        <CreatePostModal
          open={mode !== null}
          mode={mode ?? "image"}
          onOpenChange={(open) => {
            if (!open) {
              // Closed after publishing or cancelling — go back to the live feed.
              setMode(null);
              void navigate({ to: "/feed" });
            }
          }}
          onCreated={() => {
            setMode(null);
            void navigate({ to: "/feed" });
          }}
        />
      </main>
    </div>
  );
}
