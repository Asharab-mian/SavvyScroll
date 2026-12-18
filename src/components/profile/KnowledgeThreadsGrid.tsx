import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Edit, FileText, Loader2, MoreVertical, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { EditPostModal } from "./EditPostModal";
import type { ThreadPost } from "@/hooks/useProfileData";
import { normalizeImageUrls } from "@/lib/tags";

interface KnowledgeThreadsGridProps {
  posts: ThreadPost[];
  isOwnProfile: boolean;
  isLoading?: boolean;
  onChanged?: () => void;
}

function formatDate(value: string | null) {
  if (!value) return "";
  try {
    return new Date(value).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export function KnowledgeThreadsGrid({
  posts,
  isOwnProfile,
  isLoading = false,
  onChanged,
}: KnowledgeThreadsGridProps) {
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingPost, setEditingPost] = useState<ThreadPost | null>(null);
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());

  const markImageFailed = (id: string) =>
    setFailedImages((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });

  const confirmDelete = async (postId: string) => {
    setDeletingId(postId);
    setConfirmDeleteId(null);

    try {
      const { error } = await supabase.from("posts").delete().eq("id", postId);
      if (error) throw error;

      toast.success("Thread deleted.");
      onChanged?.();
    } catch (error) {
      console.error("Delete error:", error);
      toast.error("Couldn't delete this thread. Please try again.");
    } finally {
      setDeletingId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
        {Array.from({ length: 9 }).map((_, index) => (
          <div key={index} className="aspect-square animate-pulse rounded-lg bg-alabaster" />
        ))}
      </div>
    );
  }

  if (posts.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-brand-line bg-white px-6 py-14 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-brand-soft">
          <FileText className="h-7 w-7 text-brand" />
        </div>
        <p className="font-serif text-lg font-semibold text-matte-black">
          No Knowledge Threads yet
        </p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-slate-gray">
          {isOwnProfile
            ? "Share your first study post — pictures, notes, diagrams or informational text."
            : "This learner hasn't published any posts yet."}
        </p>
        {isOwnProfile && (
          <p className="mt-4 text-xs font-medium uppercase tracking-wider text-muted-rose">
            Create Knowledge Post
          </p>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
        {posts.map((post) => {
          const pending = post.is_approved === false;
          const imageFailed = failedImages.has(post.id);
          const isDeleting = deletingId === post.id;
          const images = normalizeImageUrls(post.image_url, post.image_urls);

          return (
            <div
              key={post.id}
              className="group relative aspect-square overflow-hidden rounded-lg border border-line bg-canvas transition-all duration-200 ease-out hover:shadow-md"
            >
              <Link
                to="/post/$id"
                params={{ id: post.id }}
                aria-label={post.title}
                className="absolute inset-0 block"
              >
                {images.length === 0 ? (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-soft-blush p-3 text-center text-muted-rose">
                    <FileText className="h-8 w-8 shrink-0" />
                    <span className="line-clamp-3 text-[11px] font-semibold leading-snug text-matte-black">
                      {post.title}
                    </span>
                  </div>
                ) : imageFailed ? (
                  <div className="flex h-full w-full items-center justify-center bg-soft-blush text-muted-rose">
                    <FileText className="h-8 w-8" />
                  </div>
                ) : (
                  <img
                    src={images[0]}
                    alt={post.title}
                    loading="lazy"
                    onError={() => markImageFailed(post.id)}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                )}

                {images.length > 1 && (
                  <span className="absolute left-2 top-2 rounded-full bg-matte-black/75 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                    {images.length} pictures
                  </span>
                )}

                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-matte-black/80 via-matte-black/30 to-transparent p-2.5 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100">
                  <p className="line-clamp-2 text-xs font-medium leading-snug text-white">
                    {post.title}
                  </p>
                  {(post.category || post.subject_tag) && (
                    <span className="mt-1 inline-block rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-medium text-white">
                      {post.category || post.subject_tag}
                    </span>
                  )}
                </div>

                {pending && (
                  <div className="absolute inset-0 flex items-center justify-center bg-matte-black/50">
                    <span className="rounded-full bg-dusty-rose px-3 py-1 text-[11px] font-semibold text-white">
                      Pending review
                    </span>
                  </div>
                )}
              </Link>

              {isOwnProfile && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="Thread options"
                      className="absolute right-2 top-2 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-white/85 text-charcoal opacity-100 backdrop-blur-sm transition-opacity hover:bg-white sm:opacity-0 sm:group-hover:opacity-100"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-[150px]">
                    <DropdownMenuItem
                      onClick={() => setEditingPost(post)}
                      className="flex items-center gap-2 text-sm"
                    >
                      <Edit className="h-4 w-4" />
                      Edit thread
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => setConfirmDeleteId(post.id)}
                      className="flex items-center gap-2 text-sm text-destructive focus:text-destructive"
                    >
                      {isDeleting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          );
        })}
      </div>

      <p className="mt-4 text-center text-xs text-slate-gray">
        Showing {posts.length} {posts.length === 1 ? "thread" : "threads"}
        {posts[0]?.created_at ? ` · Latest ${formatDate(posts[0].created_at)}` : ""}
      </p>

      <EditPostModal
        post={editingPost}
        open={editingPost !== null}
        onOpenChange={(open) => !open && setEditingPost(null)}
        onSaved={() => onChanged?.()}
      />

      <AlertDialog
        open={confirmDeleteId !== null}
        onOpenChange={(open) => !open && setConfirmDeleteId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-serif">Delete Knowledge Thread?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the thread, its pictures and every interaction on it. This
              cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => confirmDeleteId && confirmDelete(confirmDeleteId)}
              disabled={deletingId !== null}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deletingId !== null ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Deleting...
                </span>
              ) : (
                "Delete"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
