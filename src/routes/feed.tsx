import { createFileRoute, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, useCallback, useMemo } from "react";
import {
  BookOpen,
  Bookmark,
  Check,
  Hash,
  Heart,
  Home,
  Layers,
  Loader2,
  LogOut,
  Menu,
  MessageCircle,
  Newspaper,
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
import { useUnreadMessages } from "@/hooks/useUnreadMessages";
import { normalizeImageUrls, normalizeTags } from "@/lib/tags";
import { repairText } from "@/lib/text";
import { sharePost } from "@/lib/share";
import { toast } from "sonner";

type FilterType = "all" | "news" | "articles" | "study" | "books";

const FILTERS: { id: FilterType; label: string; icon: typeof Newspaper }[] = [
  { id: "all", label: "All", icon: Layers },
  { id: "news", label: "News", icon: Newspaper },
  { id: "articles", label: "Articles", icon: BookOpen },
  { id: "study", label: "Study", icon: Sparkles },
  { id: "books", label: "Books", icon: BookOpen },
];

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

interface OnlineLearner {
  id: string;
  username: string | null;
  full_name: string | null;
  display_name: string | null;
  avatar_url: string | null;
  current_study_topic: string | null;
  initials: string;
}

type OnlineLearnerRow = Omit<OnlineLearner, "initials">;

const ONLINE_WINDOW_MS = 10 * 60 * 1000;

function toOnlineLearner(row: OnlineLearnerRow): OnlineLearner {
  const name = row.full_name || row.display_name || row.username || "Learner";
  const initials =
    name
      .trim()
      .split(/\s+/)
      .map((part) => part.charAt(0))
      .join("")
      .slice(0, 2)
      .toUpperCase() || "L";

  return { ...row, initials };
}

function FeedPage() {
  const [filter, setFilter] = useState<FilterType>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);
  const [liked, setLiked] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [openComments, setOpenComments] = useState<string | null>(null);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, PostComment[]>>({});
  const [draftComments, setDraftComments] = useState<Record<string, string>>({});
  const [commentSubmitting, setCommentSubmitting] = useState<string | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [onlineLearners, setOnlineLearners] = useState<OnlineLearner[]>([]);
  const [friendIds, setFriendIds] = useState<string[]>([]);
  const { unreadByUser, totalUnread } = useUnreadMessages();
  const [selfProfile, setSelfProfile] = useState<{
    username: string | null;
    full_name: string | null;
    display_name: string | null;
    avatar_url: string | null;
    current_study_topic: string | null;
    study_interests: string[] | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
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
      .split(/\s+/)
      .map((part) => part.charAt(0))
      .join("")
      .slice(0, 2)
      .toUpperCase() || "YO";

  const isRouteActive = (to: string) => {
    if (to === "/feed") return pathname === "/feed" || pathname === "/";
    return pathname === to || pathname.startsWith(`${to}/`);
  };

  const navItems = [
    { icon: Home, label: "Home Feed", to: "/feed" },
    { icon: BookOpen, label: "Virtual Study Tutor", to: "/tutor" },
    { icon: Plus, label: "Create Post", to: "/create" },
    { icon: Bookmark, label: "Saved Library", to: "/saved" },
    { icon: User, label: "User Profile", to: "/profile" },
    { icon: Users, label: "Add Friends", to: "/friends" },
    { icon: MessageCircle, label: "Messages", to: "/messages" },
  ];

  useEffect(() => {
    if (!user?.id) {
      setSelfProfile(null);
      return;
    }

    let cancelled = false;

    void (async () => {
      const { data } = await supabase
        .from("profiles")
        .select(
          "username, full_name, display_name, avatar_url, current_study_topic, study_interests",
        )
        .eq("id", user.id)
        .maybeSingle();

      if (!cancelled) {
        setSelfProfile(
          (data as {
            username: string | null;
            full_name: string | null;
            display_name: string | null;
            avatar_url: string | null;
            current_study_topic: string | null;
            study_interests: string[] | null;
          } | null) ?? null,
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const refreshOnlineLearners = useCallback(async () => {
    let learnersQuery = supabase
      .from("profiles")
      .select("id, username, full_name, display_name, avatar_url, current_study_topic")
      .eq("is_ai_bot", false)
      .gte("last_seen", new Date(Date.now() - ONLINE_WINDOW_MS).toISOString())
      .order("last_seen", { ascending: false })
      .limit(50);

    if (user?.id) {
      learnersQuery = learnersQuery.neq("id", user.id);
    }

    const { data, error } = await learnersQuery;
    if (error) {
      console.warn("[feed] Could not refresh online learners:", error.message);
      return;
    }

    setOnlineLearners(((data ?? []) as OnlineLearnerRow[]).map(toOnlineLearner));
  }, [user?.id]);

  // Load accepted friend ids for the "Online Friends" section and keep them
  // fresh through Realtime and a periodic refresh.
  useEffect(() => {
    if (!user?.id) {
      setFriendIds([]);
      return;
    }

    let cancelled = false;
    const userId = user.id;

    const loadFriends = async () => {
      const { data, error } = await supabase
        .from("friendships")
        .select("user_id, friend_id")
        .eq("status", "accepted")
        .or(`user_id.eq.${userId},friend_id.eq.${userId}`);

      if (cancelled) return;
      if (error) {
        console.warn("[feed] Could not load friends:", error.message);
        return;
      }

      const ids = new Set<string>();
      for (const row of (data ?? []) as { user_id: string; friend_id: string }[]) {
        if (row.user_id === userId) ids.add(row.friend_id);
        if (row.friend_id === userId) ids.add(row.user_id);
      }
      setFriendIds(Array.from(ids));
    };

    void loadFriends();
    const interval = window.setInterval(() => void loadFriends(), 60 * 1000);

    const channel = supabase
      .channel(`feed-friends-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "friendships" }, (payload) => {
        const row = (payload.new ?? payload.old) as { user_id?: string; friend_id?: string } | null;
        if (row?.user_id && row?.friend_id && row.user_id !== userId && row.friend_id !== userId) {
          return;
        }
        void loadFriends();
      })
      .subscribe();

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      void supabase.removeChannel(channel);
    };
  }, [user?.id]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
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
        .eq("is_approved", true)
        .order("created_at", { ascending: false })
        .limit(100);

      if (postsError) throw postsError;

      let learnersQuery = supabase
        .from("profiles")
        .select("id, username, full_name, display_name, avatar_url, current_study_topic")
        .eq("is_ai_bot", false)
        .gte("last_seen", new Date(Date.now() - ONLINE_WINDOW_MS).toISOString())
        .order("last_seen", { ascending: false })
        .limit(50);

      if (user?.id) {
        learnersQuery = learnersQuery.neq("id", user.id);
      }

      const { data: learnersData, error: learnersError } = await learnersQuery;

      if (learnersError) throw learnersError;

      const formattedPosts: Post[] = (postsData || []).map((p) => ({
        ...p,
        author_id: p.author?.id || "",
        author_username: p.author?.username || null,
        author_full_name: p.author?.full_name ? repairText(p.author.full_name) : null,
        author_display_name: p.author?.display_name ? repairText(p.author.display_name) : null,
        author_avatar_url: p.author?.avatar_url || null,
        author_is_ai_bot: p.author?.is_ai_bot || false,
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
      }));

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
          console.warn("[feed] Could not load interactions:", interactionsResult.error.message);
          setLiked(new Set());
          setSaved(new Set());
        } else {
          const likeCounts = new Map<string, number>();
          const likedIds = new Set<string>();
          const savedIds = new Set<string>();

          for (const row of (interactionsResult.data ?? []) as {
            post_id: string;
            user_id: string;
            type: string;
          }[]) {
            if (row.type === "like") {
              likeCounts.set(row.post_id, (likeCounts.get(row.post_id) ?? 0) + 1);
              if (user?.id && row.user_id === user.id) likedIds.add(row.post_id);
            } else if (row.type === "save" && user?.id && row.user_id === user.id) {
              savedIds.add(row.post_id);
            }
          }

          formattedPosts.forEach((post) => {
            post.likes = likeCounts.get(post.id) ?? 0;
          });
          setLiked(likedIds);
          setSaved(savedIds);
        }

        if (commentsResult.error) {
          console.warn("[feed] Could not load comments:", commentsResult.error.message);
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
        setSaved(new Set());
        setCommentsByPost({});
      }

      setPosts(formattedPosts);
      setOnlineLearners(((learnersData ?? []) as OnlineLearnerRow[]).map(toOnlineLearner));
    } catch (error) {
      console.error("Feed load error:", error);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void loadData();
    const interval = window.setInterval(() => {
      void refreshOnlineLearners();
    }, 60 * 1000);

    return () => window.clearInterval(interval);
  }, [user?.id, loadData, refreshOnlineLearners]);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const post of posts) {
      for (const tag of post.tags ?? []) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [posts]);

  const interestOptions = useMemo(() => {
    const raw = selfProfile?.study_interests ?? [];
    return Array.from(new Set(raw.map((item) => item.trim()).filter(Boolean)));
  }, [selfProfile?.study_interests]);

  const postMatchesInterest = (post: Post, interest: string) => {
    const needle = interest.trim().toLowerCase();
    if (!needle) return false;
    const haystack = [
      post.category,
      post.subject_tag ?? "",
      post.title,
      post.thread_content ?? "",
      ...(post.tags ?? []),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle) || (needle === "books" && post.category === "books");
  };

  const searchTokens = searchTerm.trim().toLowerCase().split(/\s+/).filter(Boolean);

  const visible = posts.filter((post) => {
    const matchesFilter = filter === "all" || post.category === filter;
    const matchesTags = selectedTags.every((tag) => (post.tags ?? []).includes(tag));
    const matchesInterests =
      selectedInterests.length === 0 ||
      selectedInterests.some((interest) => postMatchesInterest(post, interest));
    const matchesSearch =
      searchTokens.length === 0 ||
      searchTokens.every((token) => {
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

    return matchesFilter && matchesTags && matchesInterests && matchesSearch;
  });

  // Friends (accepted) who are currently online, then everyone else online.
  const onlineFriends = onlineLearners.filter((learner) => friendIds.includes(learner.id));
  const otherOnlineLearners = onlineLearners.filter((learner) => !friendIds.includes(learner.id));

  const hasActiveFilters =
    filter !== "all" ||
    searchTerm.trim() !== "" ||
    selectedTags.length > 0 ||
    selectedInterests.length > 0;

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag],
    );
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const toggleInterest = (interest: string) => {
    setSelectedInterests((prev) =>
      prev.includes(interest) ? prev.filter((item) => item !== interest) : [...prev, interest],
    );
  };

  const clearFilters = () => {
    setFilter("all");
    setSearchTerm("");
    setSelectedTags([]);
    setSelectedInterests([]);
  };

  const toggleInteraction = async (post: Post, kind: "like" | "save") => {
    if (!user) {
      toast.info(
        kind === "like" ? "Sign in to like posts." : "Sign in to save posts to your library.",
      );
      return;
    }

    const isActive = kind === "like" ? liked.has(post.id) : saved.has(post.id);
    const updateActiveSet = (updater: (prev: Set<string>) => Set<string>) => {
      if (kind === "like") setLiked(updater);
      else setSaved(updater);
    };
    const adjustLikeCount = (delta: number) => {
      if (kind !== "like") return;
      setPosts((prev) =>
        prev.map((item) =>
          item.id === post.id ? { ...item, likes: Math.max(0, item.likes + delta) } : item,
        ),
      );
    };

    // Optimistic update
    updateActiveSet((prev) => {
      const next = new Set(prev);
      if (isActive) next.delete(post.id);
      else next.add(post.id);
      return next;
    });
    adjustLikeCount(isActive ? -1 : 1);

    try {
      if (isActive) {
        const { error } = await supabase
          .from("post_interactions")
          .delete()
          .eq("post_id", post.id)
          .eq("user_id", user.id)
          .eq("type", kind);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("post_interactions")
          .insert({ post_id: post.id, user_id: user.id, type: kind });
        if (error && error.code !== "23505") throw error;
      }

      if (kind === "save") {
        toast.success(isActive ? "Removed from your library" : "Saved to your library");
      }
    } catch (error) {
      console.error(`[feed] ${kind} error:`, error);
      // Revert optimistic update
      updateActiveSet((prev) => {
        const next = new Set(prev);
        if (isActive) next.add(post.id);
        else next.delete(post.id);
        return next;
      });
      adjustLikeCount(isActive ? 1 : -1);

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
      console.error("[feed] Comment error:", error);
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

  const getAuthorName = (post: Post) => {
    return post.author_full_name || post.author_display_name || post.author_username || "Anonymous";
  };

  const getAuthorInitials = (post: Post) => {
    const name = getAuthorName(post);
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  const handleSignOut = async () => {
    await signOut();
    await navigate({ to: "/login", replace: true });
  };

  return (
    <div className="min-h-screen bg-canvas font-sans text-ink lg:flex">
      {/* Left Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-line bg-white lg:flex">
        <div className="mb-10 flex items-center gap-2.5 px-2">
          <Logo size={36} className="shrink-0" />
          <span className="font-serif text-2xl font-bold text-matte-black">
            Savvy<span className="text-muted-rose">Scroll</span>
          </span>
        </div>

        <nav className="flex flex-col gap-0.5 mb-8">
          {navItems.map((item) => {
            const active = isRouteActive(item.to);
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
                {item.to === "/messages" && totalUnread > 0 ? (
                  <span
                    className={`ml-auto flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[10px] font-semibold ${
                      active ? "bg-white text-brand" : "bg-brand text-white"
                    }`}
                  >
                    {totalUnread > 9 ? "9+" : totalUnread}
                  </span>
                ) : (
                  active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-white/80" />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto space-y-4 border-t border-line pt-6">
          {/* User Profile Card */}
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
                <span className="mt-1 flex items-center gap-1.5 truncate text-[11px] font-medium text-brand">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                  Studying {selfProfile.current_study_topic}
                </span>
              )}
            </div>
          </Link>

          {/* Streak Card - More Elegant */}
          {user && (
            <div className="rounded-xl border border-line bg-white p-4 shadow-sm transition-all duration-200 ease-out hover:border-brand-line">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-serif text-base font-semibold text-matte-black">
                    5-day streak
                  </p>
                  <p className="mt-0.5 text-sm text-slate-gray">Consistency over intensity.</p>
                </div>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-bold text-brand">
                  5
                </span>
              </div>
              <div className="mt-3 flex gap-1">
                {["M", "T", "W", "T", "F"].map((d, i) => (
                  <span
                    key={i}
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold transition-colors duration-150 ${
                      i < 5 ? "bg-brand text-white" : "border border-line bg-canvas text-slate-gray"
                    }`}
                  >
                    {d}
                  </span>
                ))}
              </div>
            </div>
          )}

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

      {/* Center Feed */}
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6 lg:px-6">
        {/* Mobile top bar */}
        <div className="mb-5 flex items-center justify-between lg:hidden">
          <p className="font-serif text-2xl font-bold text-matte-black">
            Savvy<span className="text-muted-rose">Scroll</span>
          </p>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open menu"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-white text-ink shadow-sm transition-all duration-150 ease-out hover:border-brand-line hover:bg-brand-soft"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>

        {/* Search Bar */}
        <div className="relative mb-4">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="text"
            aria-label="Search posts"
            placeholder="Search posts, #tags, topics or authors..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full rounded-full border border-line bg-white py-2.5 pl-10 pr-10 text-sm text-ink shadow-sm outline-none transition-all duration-150 ease-out placeholder:text-ink-muted/70 focus:border-brand focus:ring-2 focus:ring-brand-soft"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm("")}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-ink-muted transition-colors duration-150 hover:bg-brand-soft hover:text-brand"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Category Filter Pills */}
        <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
          {FILTERS.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm font-medium transition-all duration-150 ease-out ${
                  active
                    ? "border-brand bg-brand text-white shadow-sm"
                    : "border-line bg-white text-slate-gray hover:border-brand-line hover:bg-brand-soft/40 hover:text-brand"
                }`}
              >
                <f.icon className={`h-3.5 w-3.5 ${active ? "text-white" : "text-slate-gray"}`} />
                {f.label}
              </button>
            );
          })}
        </div>

        {/* Interest quick filters */}
        {interestOptions.length > 0 && (
          <div className="mb-4">
            <div className="mb-2 flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-brand" />
              <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Your interests
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {interestOptions.map((interest) => {
                const active = selectedInterests.includes(interest);
                return (
                  <button
                    key={interest}
                    type="button"
                    onClick={() => toggleInterest(interest)}
                    aria-pressed={active}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition-all duration-150 ease-out ${
                      active
                        ? "border-brand/50 bg-brand-soft text-brand shadow-sm"
                        : "border-brand-soft bg-brand-soft text-brand hover:bg-brand-soft-hover"
                    }`}
                  >
                    {interest}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Browse tags */}
        {allTags.length > 0 && (
          <div className="mb-5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Hash className="h-3.5 w-3.5 text-brand" />
                <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Browse tags
                </span>
              </div>
              {selectedTags.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedTags([])}
                  className="text-xs font-medium text-brand hover:underline"
                >
                  Clear tags
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {allTags.slice(0, 18).map(([tag, count]) => {
                const active = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-all duration-150 ease-out ${
                      active
                        ? "border-brand-soft bg-brand-soft text-brand hover:bg-brand-soft-hover"
                        : "border-line bg-white text-slate-gray hover:border-brand-line hover:bg-brand-soft/40 hover:text-brand"
                    }`}
                  >
                    #{tag}
                    <span
                      className={`text-[10px] ${active ? "text-brand/70" : "text-slate-gray/80"}`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {hasActiveFilters && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-white px-3 py-2 shadow-sm">
            <span className="text-xs text-ink-muted">
              Showing <span className="font-semibold text-ink">{visible.length}</span> of{" "}
              {posts.length} {posts.length === 1 ? "thread" : "threads"}
            </span>
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-semibold text-brand hover:underline"
            >
              Clear search &amp; filters
            </button>
          </div>
        )}

        {/* Feed Content */}
        {loading ? (
          <div className="space-y-5">
            {[...Array(3)].map((_, i) => (
              <div
                key={i}
                className="animate-pulse space-y-4 rounded-2xl border border-line bg-white p-4 shadow-sm"
              >
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-canvas" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-24 rounded bg-canvas" />
                    <div className="h-3 w-16 rounded bg-canvas" />
                  </div>
                </div>
                <div className="h-5 w-3/4 rounded bg-canvas" />
                <div className="aspect-[16/9] w-full rounded-xl bg-canvas" />
              </div>
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-brand-line bg-white p-12 text-center shadow-sm">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft text-brand">
              {hasActiveFilters ? (
                <Search className="h-7 w-7" />
              ) : (
                <Newspaper className="h-7 w-7" />
              )}
            </div>
            <p className="font-serif text-xl font-semibold text-matte-black">
              {hasActiveFilters ? "No posts match your search" : "No knowledge threads yet"}
            </p>
            <p className="mx-auto mt-2 max-w-sm text-sm text-slate-gray">
              {hasActiveFilters
                ? "Try a different keyword, tag, category or interest filter."
                : "Be the first to share insights on this topic. Create a post to start the conversation."}
            </p>
            {hasActiveFilters ? (
              <Button
                variant="outline"
                className="mt-6 gap-2 border-brand-line hover:bg-brand-soft"
                onClick={clearFilters}
              >
                <X className="h-4 w-4" />
                Clear search &amp; filters
              </Button>
            ) : (
              <Button
                variant="outline"
                className="mt-6 gap-2 border-brand-line hover:bg-brand-soft"
                onClick={() => navigate({ to: "/create" })}
              >
                <Plus className="h-4 w-4" />
                Create your first post
              </Button>
            )}
          </div>
        ) : (
          visible.map((post) => {
            const isLiked = liked.has(post.id);
            const isSaved = saved.has(post.id);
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
                      {post.author_is_ai_bot && <span className="text-brand">• Knowledge Bot</span>}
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
                      {post.tags.map((tag) => {
                        const active = selectedTags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => toggleTag(tag)}
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium transition-all duration-150 ease-out ${
                              active
                                ? "border-brand-soft bg-brand-soft text-brand hover:bg-brand-soft-hover"
                                : "border-line bg-white text-slate-gray hover:border-brand-line hover:bg-brand-soft/40 hover:text-brand"
                            }`}
                          >
                            #{tag}
                          </button>
                        );
                      })}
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
                      onClick={() => void toggleInteraction(post, "like")}
                      aria-label={isLiked ? "Unlike post" : "Like post"}
                      aria-pressed={isLiked}
                      className={`gap-1.5 px-2 hover:bg-brand-soft/60 hover:text-brand sm:px-3 ${
                        isLiked ? "text-brand" : "text-slate-gray"
                      }`}
                    >
                      <Heart className={`h-4.5 w-4.5 ${isLiked ? "fill-brand text-brand" : ""}`} />
                      {post.likes}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setOpenComments(openComments === post.id ? null : post.id)}
                      className="gap-1.5 px-2 text-slate-gray hover:bg-brand-soft/60 hover:text-brand sm:px-3"
                    >
                      <MessageCircle className="h-4.5 w-4.5" />
                      Discuss ({commentCount})
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleShare(post)}
                      className="gap-1.5 px-2 text-slate-gray hover:bg-brand-soft/60 hover:text-brand sm:px-3"
                    >
                      <Share2 className="h-4.5 w-4.5" />
                      Share
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void toggleInteraction(post, "save")}
                      aria-pressed={isSaved}
                      className={`ml-auto gap-1.5 px-2 hover:bg-brand-soft/60 hover:text-brand sm:px-3 ${
                        isSaved ? "text-brand" : "text-slate-gray"
                      }`}
                    >
                      <Bookmark
                        className={`h-4.5 w-4.5 ${isSaved ? "fill-brand text-brand" : ""}`}
                      />
                      {isSaved ? "Saved" : "Save"}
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
                          placeholder={user ? "Add a study question..." : "Sign in to comment..."}
                          className="border-line bg-white focus:border-brand focus:ring-brand-soft"
                        />
                        <Button
                          size="sm"
                          onClick={() => void submitComment(post.id)}
                          disabled={
                            !(draftComments[post.id] ?? "").trim() || commentSubmitting === post.id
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
      </main>

      {/* Right Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-80 shrink-0 flex-col gap-4 overflow-y-auto border-l border-line bg-canvas p-4 xl:flex">
        {/* Online Friends (friends who are online) */}
        <section className="rounded-xl border border-line bg-white p-4 shadow-sm transition-all duration-200 ease-out hover:shadow-md">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Online Friends
            </h3>
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-soft text-brand">
              <Users className="h-3.5 w-3.5" />
            </span>
          </div>
          <ul className="space-y-1">
            {onlineFriends.slice(0, 6).map((u) => (
              <li key={u.id}>
                <LearnerLink learner={u} unreadCount={unreadByUser[u.id] ?? 0} />
              </li>
            ))}
            {onlineFriends.length === 0 && (
              <li className="py-6 text-center text-sm text-ink-muted">
                <p>No online friends right now</p>
                <p className="text-xs text-ink-muted/70">
                  Accept a friend request to see them here.
                </p>
                <Link
                  to="/friends"
                  className="mt-2 inline-block text-xs font-semibold text-brand hover:underline"
                >
                  Find friends
                </Link>
              </li>
            )}
          </ul>
        </section>

        {/* Online Learners */}
        <section className="rounded-xl border border-line bg-white p-4 shadow-sm transition-all duration-200 ease-out hover:shadow-md">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Online Learners
            </h3>
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-soft text-brand">
              <Users className="h-3.5 w-3.5" />
            </span>
          </div>
          <ul className="space-y-1">
            {otherOnlineLearners.slice(0, 8).map((u) => (
              <li key={u.id}>
                <LearnerLink learner={u} unreadCount={unreadByUser[u.id] ?? 0} />
              </li>
            ))}
            {otherOnlineLearners.length === 0 && (
              <li className="py-6 text-center text-sm text-ink-muted">
                <div className="flex flex-col items-center gap-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-canvas text-ink-muted">
                    <Users className="h-5 w-5" />
                  </div>
                  <span>No one online right now</span>
                  <p className="text-xs text-ink-muted/70">Check back later to study together</p>
                </div>
              </li>
            )}
          </ul>
        </section>

        {/* Featured Knowledge Bots */}
        <section className="rounded-xl border border-line bg-white p-4 shadow-sm transition-all duration-200 ease-out hover:shadow-md">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Featured Knowledge Bots
            </h3>
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-soft text-brand">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
          </div>
          <ul className="space-y-1">
            {[
              { name: "BookDigest", desc: "Book summaries", initials: "B" },
              { name: "ScienceVisuals", desc: "Visual diagrams", initials: "S" },
              { name: "DailyConcepts", desc: "Key concepts daily", initials: "D" },
            ].map((b) => (
              <li key={b.name}>
                <Link
                  to="/profile/$username"
                  params={{ username: b.name.toLowerCase() }}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-all duration-150 ease-out hover:bg-brand-soft/60"
                >
                  <Avatar className="h-9 w-9 shrink-0 bg-brand">
                    <AvatarFallback className="text-xs font-bold text-white">
                      {b.initials}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <span className="flex items-center gap-1 text-sm font-semibold text-ink">
                      @{b.name}
                      <span
                        className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-brand text-white"
                        title="Knowledge Bot"
                      >
                        <Check className="h-2.5 w-2.5" strokeWidth={3} />
                      </span>
                    </span>
                    <span className="block truncate text-xs text-ink-muted">{b.desc}</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* Daily Insight Card - Polished */}
        <div className="rounded-xl border border-line bg-white p-4 shadow-sm transition-all duration-200 ease-out hover:shadow-md">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-serif font-semibold text-ink">Daily Insight</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                Spaced repetition beats re-reading. Review yesterday&apos;s thread for 5 minutes
                before scrolling today&apos;s.
              </p>
            </div>
          </div>
        </div>
      </aside>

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
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-charcoal transition-all duration-150 hover:border-brand-line hover:bg-brand-soft"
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
                  {user && selfProfile?.current_study_topic && (
                    <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] font-medium text-muted-rose">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-muted-rose" />
                      Studying {selfProfile.current_study_topic}
                    </p>
                  )}
                </div>
              </div>
            </Link>

            <nav className="mb-6 flex flex-col gap-1">
              {navItems.map((item) => {
                const active = isRouteActive(item.to);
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
                    {item.to === "/messages" && totalUnread > 0 ? (
                      <span
                        className={`ml-auto flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[10px] font-semibold ${
                          active ? "bg-white text-brand" : "bg-brand text-white"
                        }`}
                      >
                        {totalUnread > 9 ? "9+" : totalUnread}
                      </span>
                    ) : (
                      active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-white/80" />
                    )}
                  </Link>
                );
              })}
            </nav>

            <div className="mt-auto space-y-4">
              {user && (
                <div className="rounded-xl border border-line bg-white p-4 shadow-sm">
                  <p className="font-serif text-base font-semibold text-matte-black">
                    5-day streak
                  </p>
                  <p className="mt-0.5 text-sm text-slate-gray">Consistency over intensity.</p>
                  <div className="mt-3 flex gap-1">
                    {["M", "T", "W", "T", "F"].map((d, i) => (
                      <span
                        key={i}
                        className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold ${
                          i < 5
                            ? "bg-brand text-white"
                            : "border border-line bg-canvas text-slate-gray"
                        }`}
                      >
                        {d}
                      </span>
                    ))}
                  </div>
                </div>
              )}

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

function LearnerLink({
  learner,
  unreadCount = 0,
}: {
  learner: OnlineLearner;
  unreadCount?: number;
}) {
  const content = (
    <>
      <Avatar className="h-9 w-9 shrink-0">
        <AvatarImage
          src={learner.avatar_url ?? undefined}
          alt={learner.full_name || learner.username || "User"}
        />
        <AvatarFallback className="bg-brand-soft text-xs font-bold text-muted-rose">
          {learner.initials}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <span className="block truncate text-sm font-semibold text-matte-black">
          {learner.full_name || learner.display_name || learner.username || "User"}
        </span>
        <span className="block truncate text-xs text-slate-gray flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-muted-rose" />
          Online • Studying {learner.current_study_topic || "General"}
        </span>
      </div>
    </>
  );

  const className =
    "flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-all duration-150 hover:bg-soft-blush/60";

  return (
    <Link to="/messages/$userId" params={{ userId: learner.id }} className={className}>
      {content}
      {unreadCount > 0 && (
        <span
          className="ml-auto flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-muted-rose px-1.5 text-[10px] font-semibold text-white"
          aria-label={`${unreadCount} unread ${unreadCount === 1 ? "message" : "messages"}`}
        >
          {unreadCount > 9 ? "9+" : unreadCount}
        </span>
      )}
    </Link>
  );
}

export const Route = createFileRoute("/feed")({
  component: FeedPage,
});
