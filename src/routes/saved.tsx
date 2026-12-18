import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import {
  Bookmark,
  BookOpen,
  Check,
  Compass,
  Heart,
  Home,
  Loader2,
  LogOut,
  Menu,
  MessageCircle,
  Plus,
  Search,
  Share2,
  Sparkles,
  User,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Logo } from "@/components/Logo";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { normalizeImageUrls, normalizeTags } from "@/lib/tags";
import { repairText } from "@/lib/text";
import { sharePost } from "@/lib/share";
import { toast } from "sonner";

export const Route = createFileRoute("/saved")({
  component: SavedLibraryPage,
  head: () => ({
    meta: [
      { title: "Saved Library — SavvyScroll" },
      {
        name: "description",
        content:
          "Every informative post you save on SavvyScroll is gathered in your personal library.",
      },
    ],
  }),
});

interface PostComment {
  id: string;
  post_id: string;
  user_id: string;
  content: string;
  created_at: string | null;
  author_name: string;
  author_username: string | null;
}

interface RawCommentAuthor {
  id?: string;
  username?: string | null;
  full_name?: string | null;
  display_name?: string | null;
}

interface RawCommentRow {
  id: string;
  post_id: string;
  user_id: string;
  content: string;
  created_at: string | null;
  author?: RawCommentAuthor | RawCommentAuthor[] | null;
}

interface PostAuthorRow {
  id?: string;
  username?: string | null;
  full_name?: string | null;
  display_name?: string | null;
  avatar_url?: string | null;
  is_ai_bot?: boolean | null;
}

interface RawPostRow {
  id: string;
  author_id: string;
  title: string;
  thread_content: string | null;
  image_url: string | null;
  image_urls: string[] | null;
  subject_tag: string | null;
  category: string | null;
  tags: string[] | null;
  created_at: string | null;
  author?: PostAuthorRow | PostAuthorRow[] | null;
}

interface Post {
  id: string;
  author_id: string;
  author_username: string | null;
  author_full_name: string | null;
  author_display_name: string | null;
  author_avatar_url: string | null;
  author_is_ai_bot: boolean | null;
  subject_tag: string | null;
  category: string;
  tags: string[] | null;
  created_at: string | null;
  title: string;
  thread_content: string | null;
  image_url: string | null;
  image_urls: string[];
  takeaways: string[];
  likes: number;
  comments: number;
}

interface SelfProfile {
  username: string | null;
  full_name: string | null;
  display_name: string | null;
  avatar_url: string | null;
  current_study_topic: string | null;
}

const NAV_ITEMS = [
  { icon: Home, label: "Home Feed", to: "/feed" },
  { icon: BookOpen, label: "Virtual Study Tutor", to: "/tutor" },
  { icon: Plus, label: "Create Post", to: "/create" },
  { icon: Bookmark, label: "Saved Library", to: "/saved" },
  { icon: User, label: "User Profile", to: "/profile" },
  { icon: Users, label: "Add Friends", to: "/friends" },
  { icon: MessageCircle, label: "Messages", to: "/messages" },
];

function SavedLibraryPage() {
  const { user, loading: authLoading, signOut } = useAuth();
  const navigate = useNavigate();

  const [posts, setPosts] = useState<Post[]>([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [liked, setLiked] = useState<Set<string>>(new Set());
  const [openComments, setOpenComments] = useState<string | null>(null);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, PostComment[]>>({});
  const [draftComments, setDraftComments] = useState<Record<string, string>>({});
  const [commentSubmitting, setCommentSubmitting] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selfProfile, setSelfProfile] = useState<SelfProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const metadata = (user?.user_metadata ?? {}) as Record<string, unknown>;
  const metadataName = [metadata["full_name"], metadata["display_name"], metadata["name"]].find(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  );
  const selfName =
    selfProfile?.full_name ||
    selfProfile?.display_name ||
    metadataName ||
    user?.email?.split("@")[0] ||
    "Learner";
  const selfHandle = selfProfile?.username ? `@${selfProfile.username}` : (user?.email ?? "");
  const selfAvatar =
    selfProfile?.avatar_url ??
    (typeof metadata["avatar_url"] === "string" ? metadata["avatar_url"] : undefined);
  const selfInitials =
    selfName
      .trim()
      .split(/\s+/)
      .map((part) => part.charAt(0))
      .join("")
      .slice(0, 2)
      .toUpperCase() || "L";

  useEffect(() => {
    if (!user?.id) {
      setSelfProfile(null);
      return;
    }

    let cancelled = false;
    void (async () => {
      const { data } = await supabase
        .from("profiles")
        .select("username, full_name, display_name, avatar_url, current_study_topic")
        .eq("id", user.id)
        .maybeSingle();
      if (!cancelled) setSelfProfile((data as SelfProfile | null) ?? null);
    })();

    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const loadData = useCallback(async () => {
    if (!user?.id) {
      setPosts([]);
      setSavedIds(new Set());
      setLiked(new Set());
      setCommentsByPost({});
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError(null);

    try {
      const { data: savesData, error: savesError } = await supabase
        .from("post_interactions")
        .select("post_id, created_at")
        .eq("user_id", user.id)
        .eq("type", "save")
        .order("created_at", { ascending: false });

      if (savesError) throw savesError;

      const orderedIds: string[] = [];
      for (const row of (savesData ?? []) as { post_id: string }[]) {
        if (row.post_id && !orderedIds.includes(row.post_id)) orderedIds.push(row.post_id);
      }

      if (orderedIds.length === 0) {
        setPosts([]);
        setSavedIds(new Set());
        setLiked(new Set());
        setCommentsByPost({});
        setOpenComments(null);
        return;
      }

      const { data: postsData, error: postsError } = await supabase
        .from("posts")
        .select(
          `
          *,
          author:profiles!posts_author_id_fkey (
            id,
            username,
            full_name,
            display_name,
            avatar_url,
            is_ai_bot
          )
        `,
        )
        .in("id", orderedIds)
        .eq("is_approved", true);

      if (postsError) throw postsError;

      const orderIndex = new Map(orderedIds.map((id, index) => [id, index]));
      const rawPosts = ((postsData ?? []) as RawPostRow[]).slice().sort((a, b) => {
        return (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0);
      });

      const formattedPosts: Post[] = rawPosts.map((p) => {
        const author = Array.isArray(p.author) ? p.author[0] : p.author;
        return {
          ...p,
          author_id: author?.id || p.author_id || "",
          author_username: author?.username ?? null,
          author_full_name: author?.full_name ? repairText(author.full_name) : null,
          author_display_name: author?.display_name ? repairText(author.display_name) : null,
          author_avatar_url: author?.avatar_url ?? null,
          author_is_ai_bot: author?.is_ai_bot ?? false,
          category: (p.category || p.subject_tag || "articles").toString().toLowerCase(),
          title: repairText(p.title ?? ""),
          thread_content: p.thread_content ? repairText(p.thread_content) : null,
          takeaways: p.thread_content
            ? repairText(p.thread_content)
                .split("\n")
                .map((line) => line.trim())
                .filter(Boolean)
            : [],
          likes: 0,
          comments: 0,
          tags: normalizeTags(p.tags).map((tag) => repairText(tag)),
          image_url: p.image_url ?? null,
          image_urls: normalizeImageUrls(p.image_url, p.image_urls),
        };
      });

      const postIds = formattedPosts.map((p) => p.id);

      if (postIds.length > 0) {
        const [interactionsResult, commentsResult] = await Promise.all([
          supabase
            .from("post_interactions")
            .select("post_id, user_id, type")
            .in("post_id", postIds),
          supabase
            .from("comments")
            .select(
              `id, post_id, user_id, content, created_at,
               author:profiles!comments_user_id_fkey (id, username, full_name, display_name)`,
            )
            .in("post_id", postIds)
            .order("created_at", { ascending: true }),
        ]);

        if (interactionsResult.error) {
          console.warn("[saved] Could not load interactions:", interactionsResult.error.message);
          setLiked(new Set());
        } else {
          const likeCounts = new Map<string, number>();
          const likedIds = new Set<string>();

          for (const row of (interactionsResult.data ?? []) as {
            post_id: string;
            user_id: string;
            type: string;
          }[]) {
            if (row.type === "like") {
              likeCounts.set(row.post_id, (likeCounts.get(row.post_id) ?? 0) + 1);
              if (row.user_id === user.id) likedIds.add(row.post_id);
            }
          }

          formattedPosts.forEach((post) => {
            post.likes = likeCounts.get(post.id) ?? 0;
          });
          setLiked(likedIds);
        }

        if (commentsResult.error) {
          console.warn("[saved] Could not load comments:", commentsResult.error.message);
          setCommentsByPost({});
        } else {
          const grouped: Record<string, PostComment[]> = {};
          for (const raw of (commentsResult.data ?? []) as RawCommentRow[]) {
            const authorRaw = Array.isArray(raw.author) ? raw.author[0] : raw.author;
            const comment: PostComment = {
              id: raw.id,
              post_id: raw.post_id,
              user_id: raw.user_id,
              content: repairText(raw.content),
              created_at: raw.created_at,
              author_name: repairText(
                authorRaw?.full_name || authorRaw?.display_name || authorRaw?.username || "Learner",
              ),
              author_username: authorRaw?.username ?? null,
            };
            grouped[raw.post_id] = [...(grouped[raw.post_id] ?? []), comment];
          }
          formattedPosts.forEach((post) => {
            post.comments = grouped[post.id]?.length ?? 0;
          });
          setCommentsByPost(grouped);
        }
      } else {
        setLiked(new Set());
        setCommentsByPost({});
      }

      setPosts(formattedPosts);
      setSavedIds(new Set(postIds));
    } catch (error) {
      console.error("[saved] Load error:", error);
      setLoadError("We couldn't load your saved library right now. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (authLoading) return;
    if (!user?.id) {
      setPosts([]);
      setSavedIds(new Set());
      setLiked(new Set());
      setCommentsByPost({});
      setLoading(false);
      return;
    }
    void loadData();
  }, [authLoading, user?.id, loadData]);

  const searchTokens = searchTerm.trim().toLowerCase().split(/\s+/).filter(Boolean);

  const visible = posts
    .filter((post) => savedIds.has(post.id))
    .filter((post) => {
      if (searchTokens.length === 0) return true;
      return searchTokens.every((token) => {
        if (token.startsWith("#")) {
          const tagQuery = token.replace(/^#+/, "");
          return tagQuery === "" || (post.tags ?? []).some((tag) => tag.includes(tagQuery));
        }
        const authorText =
          `${post.author_full_name ?? ""} ${post.author_display_name ?? ""} ${post.author_username ?? ""}`.toLowerCase();
        return (
          post.title.toLowerCase().includes(token) ||
          (post.thread_content ?? "").toLowerCase().includes(token) ||
          (post.tags ?? []).some((tag) => tag.includes(token)) ||
          post.category.includes(token) ||
          authorText.includes(token)
        );
      });
    });

  const toggleLike = async (post: Post) => {
    if (!user) {
      toast.info("Sign in to like posts.");
      return;
    }

    const isLiked = liked.has(post.id);
    setLiked((prev) => {
      const next = new Set(prev);
      if (isLiked) next.delete(post.id);
      else next.add(post.id);
      return next;
    });
    setPosts((prev) =>
      prev.map((item) =>
        item.id === post.id
          ? { ...item, likes: Math.max(0, item.likes + (isLiked ? -1 : 1)) }
          : item,
      ),
    );

    try {
      if (isLiked) {
        const { error } = await supabase
          .from("post_interactions")
          .delete()
          .eq("post_id", post.id)
          .eq("user_id", user.id)
          .eq("type", "like");
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("post_interactions")
          .insert({ post_id: post.id, user_id: user.id, type: "like" });
        if (error && error.code !== "23505") throw error;
      }
    } catch (error) {
      console.error("[saved] like error:", error);
      setLiked((prev) => {
        const next = new Set(prev);
        if (isLiked) next.add(post.id);
        else next.delete(post.id);
        return next;
      });
      setPosts((prev) =>
        prev.map((item) =>
          item.id === post.id
            ? { ...item, likes: Math.max(0, item.likes + (isLiked ? 1 : -1)) }
            : item,
        ),
      );
      const code =
        typeof error === "object" && error && "code" in error
          ? String((error as { code?: string }).code)
          : "";
      toast.error(
        code === "42501"
          ? "You don't have permission yet. Run the interactions SQL migration in Supabase."
          : "Couldn't update this post. Please try again.",
      );
    }
  };

  const removeSaved = async (post: Post) => {
    if (!user) {
      toast.info("Sign in to manage your saved library.");
      return;
    }

    setSavedIds((prev) => {
      const next = new Set(prev);
      next.delete(post.id);
      return next;
    });
    if (openComments === post.id) setOpenComments(null);

    try {
      const { error } = await supabase
        .from("post_interactions")
        .delete()
        .eq("post_id", post.id)
        .eq("user_id", user.id)
        .eq("type", "save");
      if (error) throw error;
      toast.success("Removed from your library");
    } catch (error) {
      console.error("[saved] remove error:", error);
      setSavedIds((prev) => {
        const next = new Set(prev);
        next.add(post.id);
        return next;
      });
      const code =
        typeof error === "object" && error && "code" in error
          ? String((error as { code?: string }).code)
          : "";
      toast.error(
        code === "42501"
          ? "You don't have permission yet. Run the interactions SQL migration in Supabase."
          : "Couldn't remove this post. Please try again.",
      );
    }
  };

  const handleShare = async (post: Post) => {
    const result = await sharePost({ id: post.id, title: post.title });
    if (result === "copied") toast.success("Link copied to clipboard");
    else if (result === "failed") toast.error("Couldn't share this post right now.");
  };

  const submitComment = async (postId: string) => {
    if (!user) {
      toast.info("Sign in to join the discussion.");
      return;
    }
    const text = (draftComments[postId] ?? "").trim();
    if (!text || commentSubmitting) return;

    setCommentSubmitting(postId);
    try {
      const { data, error } = await supabase
        .from("comments")
        .insert({ post_id: postId, user_id: user.id, content: text })
        .select("id, post_id, user_id, content, created_at")
        .single();

      if (error) throw error;

      const row = data as {
        id: string;
        post_id: string;
        user_id: string;
        content: string;
        created_at: string | null;
      };
      const newComment: PostComment = {
        ...row,
        author_name: selfName,
        author_username: selfProfile?.username ?? null,
      };
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: [...(prev[postId] ?? []), newComment],
      }));
      setDraftComments((prev) => ({ ...prev, [postId]: "" }));
    } catch (error) {
      console.error("[saved] Comment error:", error);
      const code =
        typeof error === "object" && error && "code" in error
          ? String((error as { code?: string }).code)
          : "";
      toast.error(
        code === "42501"
          ? "You don't have permission to comment yet. Run the comments SQL migration in Supabase."
          : "Couldn't post your comment. Please try again.",
      );
    } finally {
      setCommentSubmitting(null);
    }
  };

  const formatTime = (dateString: string | null) => {
    if (!dateString) return "";
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return "Just now";
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    return `${diffDays}d ago`;
  };

  const getAuthorName = (post: Post) =>
    post.author_full_name || post.author_display_name || post.author_username || "Anonymous";

  const getAuthorInitials = (post: Post) =>
    getAuthorName(post)
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);

  const handleSignOut = async () => {
    await signOut();
    await navigate({ to: "/login", replace: true });
  };

  const isActive = (to: string) => to === "/saved";

  return (
    <div className="min-h-screen bg-canvas font-sans text-ink lg:flex">
      {/* Left Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-line bg-white px-5 py-6 lg:flex">
        <Link to="/feed" className="mb-10 flex items-center gap-2.5 px-2">
          <Logo size={36} className="shrink-0" />
          <span className="font-serif text-2xl font-bold text-matte-black">
            Savvy<span className="text-muted-rose">Scroll</span>
          </span>
        </Link>

        <nav className="mb-8 flex flex-col gap-0.5">
          {NAV_ITEMS.map((item) => {
            const active = isActive(item.to);
            return (
              <Link
                key={item.label}
                to={item.to}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[15px] font-medium transition-all duration-150 ease-out ${
                  active
                    ? "bg-brand text-white shadow-sm"
                    : "text-charcoal hover:bg-brand-soft hover:text-brand"
                }`}
              >
                <item.icon
                  className={`h-5 w-5 shrink-0 ${active ? "text-white" : "text-slate-gray"}`}
                />
                {item.label}
                {active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-white/80" />}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto space-y-4 border-t border-line pt-6">
          <Link
            to={user ? "/profile" : "/login"}
            className="flex items-center gap-3 rounded-xl border border-line p-3 transition-all duration-150 ease-out hover:border-brand-line hover:bg-brand-soft/40"
          >
            <Avatar className="h-10 w-10 shrink-0">
              <AvatarImage src={selfAvatar} alt={selfName} className="object-cover" />
              <AvatarFallback className="bg-brand text-sm font-bold text-white">
                {selfInitials}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-matte-black">
                {user ? selfName : "Sign in"}
              </span>
              <span className="block truncate text-xs text-slate-gray">
                {user ? selfHandle || "View your profile" : "Save your progress"}
              </span>
              {user && selfProfile?.current_study_topic && (
                <span className="mt-1 flex items-center gap-1.5 truncate text-[11px] font-medium text-muted-rose">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-muted-rose" />
                  Studying {selfProfile.current_study_topic}
                </span>
              )}
            </div>
          </Link>

          {user && (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="flex w-full items-center justify-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-gray transition-all duration-150 ease-out hover:bg-brand-soft hover:text-brand"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6 lg:px-6">
        {/* Mobile top bar */}
        <div className="mb-5 flex items-center justify-between lg:hidden">
          <Link to="/feed" className="flex items-center gap-2">
            <Logo size={28} className="shrink-0" />
            <span className="font-serif text-xl font-bold text-matte-black">
              Savvy<span className="text-muted-rose">Scroll</span>
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open menu"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-white text-ink shadow-sm transition-all duration-150 ease-out hover:border-brand-line hover:bg-brand-soft"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>

        {/* Header */}
        <div className="mb-5 flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-soft-blush text-muted-rose">
              <Bookmark className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-serif text-2xl font-bold text-matte-black">Saved Library</h1>
              <p className="mt-0.5 text-sm text-slate-gray">
                Every post you save is gathered here for later.
              </p>
            </div>
          </div>
          {!loading && user && savedIds.size > 0 && (
            <span className="shrink-0 rounded-full border border-dusty-rose/50 bg-soft-blush px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-rose">
              {savedIds.size} {savedIds.size === 1 ? "post" : "posts"}
            </span>
          )}
        </div>

        {authLoading ? (
          <div className="space-y-6">
            {[...Array(2)].map((_, i) => (
              <div
                key={i}
                className="animate-pulse space-y-4 rounded-2xl border border-hairline-gray bg-white p-5"
              >
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-alabaster" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-24 rounded bg-alabaster" />
                    <div className="h-3 w-16 rounded bg-alabaster" />
                  </div>
                </div>
                <div className="h-5 w-3/4 rounded bg-alabaster" />
                <div className="aspect-[16/9] w-full rounded-xl bg-alabaster" />
              </div>
            ))}
          </div>
        ) : !user ? (
          <div className="rounded-2xl border-2 border-dashed border-brand-line bg-white p-12 text-center shadow-sm">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft text-brand">
              <Bookmark className="h-7 w-7" />
            </div>
            <p className="font-serif text-xl font-semibold text-matte-black">
              Sign in to open your Saved Library
            </p>
            <p className="mx-auto mt-2 max-w-sm text-sm text-slate-gray">
              Save any educational post from the feed and it will be waiting for you here.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
              <Button
                onClick={() => void navigate({ to: "/login" })}
                className="gap-2 bg-brand text-white hover:bg-brand-hover"
              >
                Sign in
              </Button>
              <Button
                variant="outline"
                onClick={() => void navigate({ to: "/feed" })}
                className="gap-2 border-line hover:bg-brand-soft hover:text-brand"
              >
                Browse the feed
              </Button>
            </div>
          </div>
        ) : (
          <>
            {/* Search within saved posts */}
            {posts.length > 0 && (
              <div className="relative mb-4">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-gray" />
                <input
                  type="text"
                  aria-label="Search saved posts"
                  placeholder="Search your saved posts, #tags, topics or authors..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full rounded-full border border-line bg-white py-2.5 pl-10 pr-10 text-sm text-ink shadow-sm outline-none transition-all duration-150 ease-out placeholder:text-ink-muted/70 focus:border-brand focus:ring-2 focus:ring-brand-soft"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm("")}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-slate-gray transition-colors hover:bg-soft-blush hover:text-matte-black"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            {searchTerm.trim() !== "" && visible.length > 0 && (
              <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-line bg-white px-3 py-2 shadow-sm">
                <span className="text-xs text-ink-muted">
                  Showing <span className="font-semibold text-ink">{visible.length}</span> of{" "}
                  {savedIds.size} saved {savedIds.size === 1 ? "post" : "posts"}
                </span>
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  className="text-xs font-semibold text-brand hover:underline"
                >
                  Clear search
                </button>
              </div>
            )}

            {loading ? (
              <div className="space-y-6">
                {[...Array(3)].map((_, i) => (
                  <div
                    key={i}
                    className="animate-pulse space-y-4 rounded-2xl border border-hairline-gray bg-white p-5"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-full bg-alabaster" />
                      <div className="flex-1 space-y-2">
                        <div className="h-4 w-24 rounded bg-alabaster" />
                        <div className="h-3 w-16 rounded bg-alabaster" />
                      </div>
                    </div>
                    <div className="h-5 w-3/4 rounded bg-alabaster" />
                    <div className="aspect-[16/9] w-full rounded-xl bg-alabaster" />
                  </div>
                ))}
              </div>
            ) : loadError ? (
              <div className="rounded-2xl border border-dusty-rose bg-soft-blush p-8 text-center">
                <p className="text-sm font-medium text-charcoal">{loadError}</p>
                <Button
                  variant="outline"
                  onClick={() => void loadData()}
                  className="mt-4 border-dusty-rose bg-white text-muted-rose hover:bg-white hover:text-matte-black"
                >
                  Try again
                </Button>
              </div>
            ) : visible.length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-brand-line bg-white p-12 text-center shadow-sm">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft text-brand">
                  {searchTerm.trim() !== "" ? (
                    <Search className="h-7 w-7" />
                  ) : (
                    <Bookmark className="h-7 w-7" />
                  )}
                </div>
                <p className="font-serif text-xl font-semibold text-matte-black">
                  {searchTerm.trim() !== ""
                    ? "No saved posts match your search"
                    : "Your saved library is empty"}
                </p>
                <p className="mx-auto mt-2 max-w-sm text-sm text-slate-gray">
                  {searchTerm.trim() !== ""
                    ? "Try a different keyword or clear the search to see all your saved posts."
                    : "Tap Save on any post in the feed and it will appear here for later reading."}
                </p>
                {searchTerm.trim() !== "" ? (
                  <Button
                    variant="outline"
                    onClick={() => setSearchTerm("")}
                    className="mt-6 gap-2 border-dusty-rose hover:bg-soft-blush"
                  >
                    <X className="h-4 w-4" />
                    Clear search
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    onClick={() => void navigate({ to: "/feed" })}
                    className="mt-6 gap-2 border-dusty-rose hover:bg-soft-blush"
                  >
                    <Compass className="h-4 w-4" />
                    Explore the feed
                  </Button>
                )}
              </div>
            ) : (
              visible.map((post) => {
                const isLiked = liked.has(post.id);
                const postComments = commentsByPost[post.id] ?? [];
                const commentCount = postComments.length;
                const authorName = getAuthorName(post);
                const authorInitials = getAuthorInitials(post);

                return (
                  <article
                    key={post.id}
                    className="mb-5 overflow-hidden rounded-2xl border border-line bg-white shadow-sm transition-all duration-200 ease-out hover:border-brand-line hover:shadow-md"
                  >
                    <header className="flex items-start gap-3 px-4 pt-4">
                      <AuthorAvatarLink
                        username={post.author_username}
                        name={authorName}
                        avatarUrl={post.author_avatar_url}
                        initials={authorInitials}
                      />
                      <div className="min-w-0 flex-1">
                        <AuthorNameLink
                          username={post.author_username}
                          name={authorName}
                          isBot={Boolean(post.author_is_ai_bot)}
                        />
                        <p className="flex items-center gap-1 text-xs text-slate-gray">
                          <span>{formatTime(post.created_at)}</span>
                          {post.author_is_ai_bot && (
                            <span className="text-muted-rose">• Knowledge Bot</span>
                          )}
                        </p>
                      </div>
                      {post.category && (
                        <span className="shrink-0 rounded-full border border-brand-soft bg-brand-soft px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-brand">
                          {post.category}
                        </span>
                      )}
                    </header>

                    <div className="px-4 pt-3">
                      <h2 className="font-serif text-[1.35rem] font-semibold leading-snug text-matte-black">
                        {post.title}
                      </h2>
                      <p className="mt-1.5 line-clamp-3 text-[15px] leading-relaxed text-slate-gray">
                        {post.thread_content?.split("\n")[0] ||
                          "Tap to read the full knowledge thread."}
                      </p>
                      {post.tags && post.tags.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {post.tags.map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => setSearchTerm(`#${tag}`)}
                              className="rounded-full border border-line bg-white px-2 py-0.5 text-[11px] font-medium text-slate-gray transition-all duration-150 ease-out hover:border-brand-line hover:bg-brand-soft/40 hover:text-brand"
                            >
                              #{tag}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {post.image_urls.length > 0 && (
                      <Link to="/post/$id" params={{ id: post.id }} className="relative mt-3 block">
                        {post.image_urls.length === 1 ? (
                          <img
                            src={post.image_urls[0]}
                            alt={post.title}
                            loading="lazy"
                            className="aspect-[16/9] w-full object-cover"
                          />
                        ) : (
                          <div className="flex snap-x snap-mandatory overflow-x-auto">
                            {post.image_urls.map((url, index) => (
                              <img
                                key={`${post.id}-image-${index}`}
                                src={url}
                                alt={`${post.title} — picture ${index + 1}`}
                                loading="lazy"
                                className="aspect-[16/9] w-full shrink-0 snap-center object-cover"
                              />
                            ))}
                          </div>
                        )}
                        {post.image_urls.length > 1 && (
                          <span className="absolute right-3 top-3 rounded-full bg-matte-black/75 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
                            1–{post.image_urls.length} pictures
                          </span>
                        )}
                      </Link>
                    )}

                    <div className="px-4 py-3.5">
                      {post.takeaways.length > 1 && (
                        <>
                          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-brand">
                            Key takeaways
                          </p>
                          <ul className="space-y-1.5">
                            {post.takeaways.slice(0, 3).map((t, index) => (
                              <li
                                key={`${post.id}-takeaway-${index}`}
                                className="flex gap-2 text-[15px] text-charcoal"
                              >
                                <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                                {t}
                              </li>
                            ))}
                          </ul>
                        </>
                      )}

                      <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-line pt-3 sm:gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void toggleLike(post)}
                          aria-label={isLiked ? "Unlike post" : "Like post"}
                          aria-pressed={isLiked}
                          className={`gap-1.5 px-2 hover:bg-soft-blush/60 hover:text-matte-black sm:px-3 ${
                            isLiked ? "text-muted-rose" : "text-slate-gray"
                          }`}
                        >
                          <Heart
                            className={`h-4.5 w-4.5 ${isLiked ? "fill-muted-rose text-muted-rose" : ""}`}
                          />
                          {post.likes}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setOpenComments(openComments === post.id ? null : post.id)}
                          className="gap-1.5 px-2 text-slate-gray hover:bg-soft-blush/60 hover:text-matte-black sm:px-3"
                        >
                          <MessageCircle className="h-4.5 w-4.5" />
                          Discuss ({commentCount})
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void handleShare(post)}
                          className="gap-1.5 px-2 text-slate-gray hover:bg-soft-blush/60 hover:text-matte-black sm:px-3"
                        >
                          <Share2 className="h-4.5 w-4.5" />
                          Share
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void removeSaved(post)}
                          aria-label="Remove from saved library"
                          title="Remove from saved library"
                          className="ml-auto gap-1.5 px-2 text-muted-rose hover:bg-soft-blush/60 hover:text-matte-black sm:px-3"
                        >
                          <Bookmark className="h-4.5 w-4.5 fill-muted-rose text-muted-rose" />
                          Saved
                        </Button>
                      </div>

                      {openComments === post.id && (
                        <div className="mt-3 rounded-xl border border-line bg-canvas p-3.5">
                          {postComments.length === 0 ? (
                            <p className="text-sm text-slate-gray">
                              No comments yet — ask a question to start the discussion.
                            </p>
                          ) : (
                            <ul className="space-y-3">
                              {postComments.map((comment) => (
                                <li key={comment.id} className="text-sm">
                                  <span className="font-semibold text-matte-black">
                                    {comment.user_id === user?.id ? "You" : comment.author_name}
                                  </span>{" "}
                                  <span className="text-charcoal">{comment.content}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                          <div className="mt-3 flex gap-2">
                            <Input
                              value={draftComments[post.id] ?? ""}
                              onChange={(e) =>
                                setDraftComments((prev) => ({
                                  ...prev,
                                  [post.id]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter" && !e.shiftKey) {
                                  e.preventDefault();
                                  void submitComment(post.id);
                                }
                              }}
                              placeholder={
                                user ? "Add a study question..." : "Sign in to comment..."
                              }
                              className="border-hairline-gray bg-white focus:border-dusty-rose focus:ring-soft-blush"
                            />
                            <Button
                              size="sm"
                              onClick={() => void submitComment(post.id)}
                              disabled={
                                !(draftComments[post.id] ?? "").trim() ||
                                commentSubmitting === post.id
                              }
                              className="bg-brand text-white hover:bg-brand-hover disabled:opacity-40"
                            >
                              {commentSubmitting === post.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                "Post"
                              )}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </>
        )}
      </main>

      {/* Mobile Menu Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-matte-black/40 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="absolute right-0 top-0 flex h-full w-72 max-w-[80%] flex-col border-l border-line bg-white p-5 shadow-xl">
            <div className="mb-6 flex items-center justify-between">
              <span className="font-serif text-xl font-bold text-matte-black">
                Savvy<span className="text-muted-rose">Scroll</span>
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-charcoal transition-all duration-150 ease-out hover:border-brand-line hover:bg-brand-soft"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <Link
              to={user ? "/profile" : "/login"}
              onClick={() => setMobileMenuOpen(false)}
              className="block"
            >
              <div className="mb-6 flex items-center gap-3 rounded-xl border border-line bg-brand-soft/50 p-3">
                <Avatar className="h-10 w-10 bg-brand">
                  <AvatarImage src={selfAvatar} alt={selfName} className="object-cover" />
                  <AvatarFallback className="text-sm font-bold text-white">
                    {selfInitials}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="truncate font-semibold text-matte-black">
                    {user ? selfName : "Sign in"}
                  </p>
                  <p className="truncate text-xs text-slate-gray">
                    {user ? selfHandle || "View your profile" : "Save your progress"}
                  </p>
                </div>
              </div>
            </Link>

            <nav className="mb-6 flex flex-col gap-1">
              {NAV_ITEMS.map((item) => {
                const active = isActive(item.to);
                return (
                  <Link
                    key={item.label}
                    to={item.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[15px] font-medium transition-all duration-150 ease-out ${
                      active
                        ? "bg-brand text-white shadow-sm"
                        : "text-charcoal hover:bg-brand-soft hover:text-brand"
                    }`}
                  >
                    <item.icon className={`h-5 w-5 ${active ? "text-white" : "text-slate-gray"}`} />
                    {item.label}
                    {active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-white/80" />}
                  </Link>
                );
              })}
            </nav>

            <div className="mt-auto space-y-4">
              {user && (
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="flex w-full items-center justify-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-gray transition-all duration-150 ease-out hover:bg-brand-soft hover:text-brand"
                >
                  <LogOut className="h-4 w-4" />
                  Sign out
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AuthorAvatarLink({
  username,
  name,
  avatarUrl,
  initials,
}: {
  username: string | null;
  name: string;
  avatarUrl: string | null;
  initials: string;
}) {
  const avatar = (
    <Avatar className="h-10 w-10">
      <AvatarImage src={avatarUrl ?? undefined} alt={name} className="object-cover" />
      <AvatarFallback className="bg-brand-soft text-sm font-bold text-muted-rose">
        {initials}
      </AvatarFallback>
    </Avatar>
  );

  if (!username) {
    return <span className="flex-shrink-0">{avatar}</span>;
  }

  return (
    <Link
      to="/profile/$username"
      params={{ username }}
      className="flex-shrink-0"
      aria-label={`View ${name}'s profile`}
    >
      {avatar}
    </Link>
  );
}

function AuthorNameLink({
  username,
  name,
  isBot,
}: {
  username: string | null;
  name: string;
  isBot: boolean;
}) {
  const content = (
    <>
      <span className="truncate">{name}</span>
      {isBot && (
        <span
          className="flex h-4 w-4 items-center justify-center rounded-full bg-muted-rose text-white"
          title="Knowledge Bot"
        >
          <Check className="h-3 w-3" strokeWidth={3} />
        </span>
      )}
    </>
  );

  const className = "flex items-center gap-1.5 font-semibold text-matte-black";

  if (!username) {
    return <div className={className}>{content}</div>;
  }

  return (
    <Link
      to="/profile/$username"
      params={{ username }}
      className={`${className} transition-colors hover:text-muted-rose`}
      aria-label={`View ${name}'s profile`}
    >
      {content}
    </Link>
  );
}
