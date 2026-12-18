import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Bookmark,
  CalendarDays,
  Check,
  FileText,
  Heart,
  Loader2,
  MessageCircle,
  Share2,
  UserRound,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { ProfileMessage } from "@/components/profile";
import { normalizeImageUrls, normalizeTags } from "@/lib/tags";
import { repairText } from "@/lib/text";
import { sharePost } from "@/lib/share";
import { toast } from "sonner";

interface ThreadComment {
  id: string;
  post_id: string;
  user_id: string;
  content: string;
  created_at: string | null;
  author_name: string;
}

interface RawThreadComment {
  id: string;
  post_id: string;
  user_id: string;
  content: string;
  created_at: string | null;
  author?:
    | {
        username?: string | null;
        full_name?: string | null;
        display_name?: string | null;
      }
    | Array<{
        username?: string | null;
        full_name?: string | null;
        display_name?: string | null;
      }>
    | null;
}

interface ThreadAuthor {
  id: string;
  username: string | null;
  full_name: string | null;
  display_name: string | null;
  avatar_url: string | null;
  is_ai_bot: boolean | null;
}

interface ThreadDetail {
  id: string;
  author_id: string;
  title: string;
  image_url: string | null;
  image_urls?: string[] | null;
  subject_tag: string | null;
  category?: string | null;
  tags?: string[] | null;
  thread_content: string | null;
  is_approved: boolean | null;
  created_at: string | null;
  author: ThreadAuthor | null;
}

export const Route = createFileRoute("/post/$id")({
  component: ThreadPage,
  head: () => ({
    meta: [
      { title: "Knowledge Thread — SavvyScroll" },
      {
        name: "description",
        content: "Read a visual knowledge thread on SavvyScroll.",
      },
    ],
  }),
});

function formatDate(value: string | null) {
  if (!value) return "";
  try {
    return new Date(value).toLocaleDateString(undefined, {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

function authorName(author: ThreadAuthor | null) {
  return repairText(author?.full_name || author?.display_name || author?.username || "Learner");
}

function ThreadPage() {
  const { id } = Route.useParams();
  const { user, loading: authLoading } = useAuth();

  const [thread, setThread] = useState<ThreadDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Set<number>>(new Set());

  const [likeCount, setLikeCount] = useState(0);
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [comments, setComments] = useState<ThreadComment[]>([]);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [draftComment, setDraftComment] = useState("");
  const [commenting, setCommenting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const load = async () => {
      const { data, error: loadError } = await supabase
        .from("posts")
        .select(
          `*, author:profiles!posts_author_id_fkey (
            id, username, full_name, display_name, avatar_url, is_ai_bot
          )`,
        )
        .eq("id", id)
        .maybeSingle();

      if (cancelled) return;

      if (loadError) {
        console.error("Thread load error:", loadError);
        setError("We couldn't load this thread.");
        setLoading(false);
        return;
      }

      const rawThread = (data as ThreadDetail | null) ?? null;
      setThread(
        rawThread
          ? {
              ...rawThread,
              title: repairText(rawThread.title ?? ""),
              thread_content: rawThread.thread_content
                ? repairText(rawThread.thread_content)
                : null,
              ...(rawThread.tags ? { tags: rawThread.tags.map((tag) => repairText(tag)) } : {}),
              author: rawThread.author
                ? {
                    ...rawThread.author,
                    full_name: rawThread.author.full_name
                      ? repairText(rawThread.author.full_name)
                      : rawThread.author.full_name,
                    display_name: rawThread.author.display_name
                      ? repairText(rawThread.author.display_name)
                      : rawThread.author.display_name,
                  }
                : rawThread.author,
            }
          : null,
      );
      setLoading(false);
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    if (!thread?.id) return;
    let cancelled = false;

    const loadEngagement = async () => {
      const [interactionsResult, commentsResult] = await Promise.all([
        supabase.from("post_interactions").select("user_id, type").eq("post_id", thread.id),
        supabase
          .from("comments")
          .select(
            `id, post_id, user_id, content, created_at,
             author:profiles!comments_user_id_fkey (username, full_name, display_name)`,
          )
          .eq("post_id", thread.id)
          .order("created_at", { ascending: true }),
      ]);

      if (cancelled) return;

      if (interactionsResult.error) {
        console.warn("[post] Could not load interactions:", interactionsResult.error.message);
      } else {
        const rows = (interactionsResult.data ?? []) as { user_id: string; type: string }[];
        const likes = rows.filter((row) => row.type === "like").length;
        setLikeCount(likes);
        if (user?.id) {
          setLiked(rows.some((row) => row.type === "like" && row.user_id === user.id));
          setSaved(rows.some((row) => row.type === "save" && row.user_id === user.id));
        } else {
          setLiked(false);
          setSaved(false);
        }
      }

      if (commentsResult.error) {
        console.warn("[post] Could not load comments:", commentsResult.error.message);
      } else {
        const formatted = ((commentsResult.data ?? []) as RawThreadComment[]).map((raw) => {
          const author = Array.isArray(raw.author) ? raw.author[0] : raw.author;
          return {
            id: raw.id,
            post_id: raw.post_id,
            user_id: raw.user_id,
            content: repairText(raw.content),
            created_at: raw.created_at,
            author_name: repairText(
              author?.full_name || author?.display_name || author?.username || "Learner",
            ),
          };
        });
        setComments(formatted);
      }
    };

    void loadEngagement();
    return () => {
      cancelled = true;
    };
  }, [thread?.id, user?.id]);

  const toggleInteraction = async (kind: "like" | "save") => {
    if (!thread) return;
    if (!user) {
      toast.info(
        kind === "like" ? "Sign in to like posts." : "Sign in to save posts to your library.",
      );
      return;
    }

    const isActive = kind === "like" ? liked : saved;
    if (kind === "like") {
      setLiked(!isActive);
      setLikeCount((prev) => Math.max(0, prev + (isActive ? -1 : 1)));
    } else {
      setSaved(!isActive);
    }

    try {
      if (isActive) {
        const { error } = await supabase
          .from("post_interactions")
          .delete()
          .eq("post_id", thread.id)
          .eq("user_id", user.id)
          .eq("type", kind);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("post_interactions")
          .insert({ post_id: thread.id, user_id: user.id, type: kind });
        if (error && error.code !== "23505") throw error;
      }
      if (kind === "save") {
        toast.success(isActive ? "Removed from your library" : "Saved to your library");
      }
    } catch (actionError) {
      console.error(`[post] ${kind} error:`, actionError);
      if (kind === "like") {
        setLiked(isActive);
        setLikeCount((prev) => Math.max(0, prev + (isActive ? 1 : -1)));
      } else {
        setSaved(isActive);
      }
      toast.error("Couldn't update this post. Please try again.");
    }
  };

  const submitComment = async () => {
    if (!thread) return;
    if (!user) {
      toast.info("Sign in to join the discussion.");
      return;
    }
    const text = draftComment.trim();
    if (!text || commenting) return;

    setCommenting(true);
    try {
      const { data, error: insertError } = await supabase
        .from("comments")
        .insert({ post_id: thread.id, user_id: user.id, content: text })
        .select("id, post_id, user_id, content, created_at")
        .single();

      if (insertError) throw insertError;

      const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
      const metadataName = [meta["full_name"], meta["display_name"], meta["name"]].find(
        (value): value is string => typeof value === "string" && value.trim().length > 0,
      );
      const selfName = metadataName || user.email?.split("@")[0] || "Learner";

      const row = data as {
        id: string;
        post_id: string;
        user_id: string;
        content: string;
        created_at: string | null;
      };
      setComments((prev) => [...prev, { ...row, author_name: selfName }]);
      setDraftComment("");
    } catch (commentError) {
      console.error("[post] Comment error:", commentError);
      toast.error("Couldn't post your comment. Please try again.");
    } finally {
      setCommenting(false);
    }
  };

  if (loading || authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <Loader2 className="h-6 w-6 animate-spin text-muted-rose" />
      </div>
    );
  }

  const isAuthor = Boolean(user && thread && user.id === thread.author_id);
  const visible = Boolean(thread && (thread.is_approved || isAuthor));

  if (error || !thread || !visible) {
    return (
      <div className="min-h-screen bg-canvas">
        <ThreadTopBar />
        <ProfileMessage
          icon={error ? <Loader2 className="h-8 w-8" /> : <FileText className="h-8 w-8" />}
          title={error ? "Something went wrong" : "Thread unavailable"}
          description={
            error ??
            "This knowledge thread doesn't exist, was removed, or is still waiting for review."
          }
        >
          <Button asChild className="bg-brand text-white hover:bg-brand-hover">
            <Link to="/feed">Back to feed</Link>
          </Button>
        </ProfileMessage>
      </div>
    );
  }

  const takeaways = (thread.thread_content ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const images = normalizeImageUrls(thread.image_url, thread.image_urls);

  const markImageFailed = (index: number) =>
    setFailedImages((prev) => {
      const next = new Set(prev);
      next.add(index);
      return next;
    });

  const name = authorName(thread.author);
  const handle = thread.author?.username ? `@${thread.author.username}` : null;
  const initials = name
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen bg-canvas">
      <ThreadTopBar />

      <main className="mx-auto w-full max-w-2xl px-4 pb-20 pt-6 sm:px-6">
        <article className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
          {/* Author */}
          <header className="flex items-center gap-3 px-4 pt-4 sm:px-6">
            {handle ? (
              <Link
                to="/profile/$username"
                params={{ username: thread.author!.username! }}
                className="shrink-0"
                aria-label={`View ${name}'s profile`}
              >
                <AuthorAvatar
                  url={thread.author?.avatar_url ?? null}
                  name={name}
                  initials={initials}
                />
              </Link>
            ) : (
              <AuthorAvatar
                url={thread.author?.avatar_url ?? null}
                name={name}
                initials={initials}
              />
            )}

            <div className="min-w-0 flex-1">
              {handle ? (
                <Link
                  to="/profile/$username"
                  params={{ username: thread.author!.username! }}
                  className="flex items-center gap-1.5 font-semibold text-matte-black transition-colors hover:text-muted-rose"
                >
                  <span className="truncate">{name}</span>
                  {thread.author?.is_ai_bot && <VerifiedBadge />}
                </Link>
              ) : (
                <p className="flex items-center gap-1.5 font-semibold text-matte-black">
                  <span className="truncate">{name}</span>
                  {thread.author?.is_ai_bot && <VerifiedBadge />}
                </p>
              )}

              <p className="flex items-center gap-1.5 text-xs text-slate-gray">
                {handle && <span>{handle}</span>}
                {handle && <span aria-hidden>·</span>}
                <span className="inline-flex items-center gap-1">
                  <CalendarDays className="h-3 w-3" />
                  {formatDate(thread.created_at)}
                </span>
                {thread.author?.is_ai_bot && (
                  <span className="text-muted-rose">· Knowledge Bot</span>
                )}
              </p>
            </div>

            {thread.is_approved === false && isAuthor && (
              <Badge className="border-transparent bg-dusty-rose text-white hover:bg-dusty-rose">
                Pending review
              </Badge>
            )}
          </header>

          {/* Title & tags */}
          <div className="px-4 pt-4 sm:px-6">
            {(thread.category || thread.subject_tag) && (
              <span className="inline-block rounded-full border border-brand-soft bg-brand-soft px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-brand">
                {thread.category || thread.subject_tag}
              </span>
            )}
            <h1 className="mt-3 font-serif text-2xl font-bold leading-snug text-matte-black sm:text-3xl">
              {thread.title}
            </h1>
            {normalizeTags(thread.tags).length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {normalizeTags(thread.tags).map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-line bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-gray"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Images */}
          {images.length > 0 && (
            <div className="mt-5 space-y-2 border-y border-line bg-canvas p-2">
              {images.map((url, index) => (
                <div
                  key={`${thread.id}-image-${index}`}
                  className="overflow-hidden rounded-lg bg-white"
                >
                  {failedImages.has(index) ? (
                    <div className="flex aspect-[16/9] items-center justify-center text-muted-rose">
                      <FileText className="h-10 w-10" />
                    </div>
                  ) : (
                    <img
                      src={url}
                      alt={`${thread.title} — picture ${index + 1}`}
                      onError={() => markImageFailed(index)}
                      className={`w-full object-cover ${
                        images.length === 1 ? "aspect-[16/9]" : "max-h-[70vh]"
                      }`}
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Takeaways / Content */}
          <div className="px-4 py-5 sm:px-6">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-brand">
              {images.length === 0 ? "Post content" : "Key takeaways"}
            </h2>

            {takeaways.length > 0 ? (
              <ul className="space-y-3">
                {takeaways.map((takeaway, index) => (
                  <li key={index} className="flex gap-3 text-[15px] leading-relaxed text-charcoal">
                    <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-muted-rose" />
                    <span>{takeaway}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-gray">
                {images.length === 0
                  ? "This post has no written content yet."
                  : "This thread has no written takeaways yet — the pictures above are the study material."}
              </p>
            )}

            {/* Actions */}
            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void toggleInteraction("like")}
                aria-label={liked ? "Unlike post" : "Like post"}
                aria-pressed={liked}
                className={`gap-1.5 hover:bg-soft-blush/60 hover:text-matte-black ${
                  liked ? "text-muted-rose" : "text-slate-gray"
                }`}
              >
                <Heart
                  className={`h-4.5 w-4.5 ${liked ? "fill-muted-rose text-muted-rose" : ""}`}
                />
                {likeCount}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setCommentsOpen((prev) => !prev)}
                className="gap-1.5 text-slate-gray hover:bg-soft-blush/60 hover:text-matte-black"
              >
                <MessageCircle className="h-4.5 w-4.5" />
                Discuss ({comments.length})
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={async () => {
                  const result = await sharePost({ id: thread.id, title: thread.title });
                  if (result === "copied") toast.success("Link copied to clipboard");
                  else if (result === "failed") toast.error("Couldn't share this post right now.");
                }}
                className="gap-1.5 text-slate-gray hover:bg-soft-blush/60 hover:text-matte-black"
              >
                <Share2 className="h-4.5 w-4.5" />
                Share
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void toggleInteraction("save")}
                aria-pressed={saved}
                className={`ml-auto gap-1.5 hover:bg-soft-blush/60 hover:text-matte-black ${
                  saved ? "text-muted-rose" : "text-slate-gray"
                }`}
              >
                <Bookmark
                  className={`h-4.5 w-4.5 ${saved ? "fill-muted-rose text-muted-rose" : ""}`}
                />
                {saved ? "Saved" : "Save"}
              </Button>
            </div>
          </div>
        </article>

        {commentsOpen && (
          <section className="mt-5 rounded-2xl border border-line bg-white p-4 shadow-sm sm:p-6">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-brand">
              Discussion ({comments.length})
            </h2>
            {comments.length === 0 ? (
              <p className="text-sm text-slate-gray">
                No comments yet — ask a question to start the discussion.
              </p>
            ) : (
              <ul className="space-y-3">
                {comments.map((comment) => (
                  <li key={comment.id} className="text-sm">
                    <span className="font-semibold text-matte-black">
                      {comment.user_id === user?.id ? "You" : comment.author_name}
                    </span>{" "}
                    <span className="text-charcoal">{comment.content}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4 flex gap-2">
              <Input
                value={draftComment}
                onChange={(e) => setDraftComment(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void submitComment();
                  }
                }}
                placeholder={user ? "Add a study question..." : "Sign in to comment..."}
                className="border-line bg-white focus:border-brand focus:ring-brand-soft"
              />
              <Button
                size="sm"
                onClick={() => void submitComment()}
                disabled={!draftComment.trim() || commenting}
                className="bg-brand text-white hover:bg-brand-hover disabled:opacity-40"
              >
                {commenting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Post"}
              </Button>
            </div>
            {!user && (
              <p className="mt-2 text-xs text-slate-gray">
                <Link to="/login" className="font-semibold text-muted-rose hover:underline">
                  Sign in
                </Link>{" "}
                to like, save and comment.
              </p>
            )}
          </section>
        )}

        <div className="mt-5 flex flex-col items-center justify-between gap-3 rounded-xl border border-brand-line bg-brand-soft px-4 py-3.5 sm:flex-row">
          <p className="text-sm text-charcoal">
            Keep learning with the community —{" "}
            <span className="font-semibold text-matte-black">scroll with purpose.</span>
          </p>
          <Button
            asChild
            variant="outline"
            className="w-full border-brand-line bg-white text-brand hover:bg-white hover:text-brand sm:w-auto"
          >
            <Link to="/feed">Explore more threads</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}

function ThreadTopBar() {
  return (
    <div className="sticky top-0 z-20 border-b border-line bg-white/90 backdrop-blur-sm">
      <div className="mx-auto flex h-14 w-full max-w-2xl items-center justify-between px-4 sm:px-6">
        <Link
          to="/feed"
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-charcoal transition-colors hover:bg-brand-soft hover:text-brand"
        >
          <ArrowLeft className="h-4 w-4" />
          Feed
        </Link>
        <span className="font-serif text-base font-bold text-matte-black">
          Savvy<span className="text-muted-rose">Scroll</span>
        </span>
        <Link
          to="/profile"
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-charcoal transition-colors hover:bg-brand-soft hover:text-brand"
        >
          <UserRound className="h-4 w-4" />
          Profile
        </Link>
      </div>
    </div>
  );
}

function AuthorAvatar({
  url,
  name,
  initials,
}: {
  url: string | null;
  name: string;
  initials: string;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <Avatar className="h-10 w-10 border border-brand-line">
      <AvatarImage
        src={url && !failed ? url : undefined}
        alt={name}
        onError={() => setFailed(true)}
      />
      <AvatarFallback className="bg-brand-soft text-sm font-bold text-brand">
        {initials}
      </AvatarFallback>
    </Avatar>
  );
}

function VerifiedBadge() {
  return (
    <span
      className="flex h-4 w-4 items-center justify-center rounded-full bg-muted-rose text-white"
      title="Knowledge Bot"
    >
      <Check className="h-3 w-3" strokeWidth={3} />
    </span>
  );
}
