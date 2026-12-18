import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertCircle,
  BookOpen,
  Bookmark,
  GraduationCap,
  History,
  Home,
  ImagePlus,
  Loader2,
  LogOut,
  Menu,
  MessageCircle,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  User,
  Users,
  X,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Logo";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { IMAGE_ACCEPT, MAX_IMAGE_BYTES, validatePostImage } from "@/lib/tags";
import {
  getMostRecentTutorConversation,
  loadTutorConversations,
  upsertTutorConversation,
  type TutorChatMessage,
  type TutorConversation,
} from "@/lib/tutorHistory";
import { toast } from "sonner";

export const Route = createFileRoute("/tutor")({
  component: StudyTutorPage,
  head: () => ({
    meta: [
      { title: "Virtual Study Tutor — SavvyScroll" },
      {
        name: "description",
        content:
          "Ask study questions or upload a photo of a problem and receive formal, step-by-step academic guidance.",
      },
    ],
  }),
});

interface ApiMessage {
  role: "user" | "assistant";
  content: string;
  imageDataUrl?: string;
}

interface PendingImage {
  file: File;
  preview: string;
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

const SUGGESTIONS = [
  "Explain photosynthesis step by step.",
  "Solve 2x + 5 = 17 and show each step.",
  "Why did World War I begin?",
  "Explain Big-O notation with an example.",
];

function makeId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read the selected image."));
    reader.readAsDataURL(file);
  });
}

async function requestTutor(messages: ApiMessage[]): Promise<string> {
  const { data, error } = await supabase.functions.invoke("study-tutor", {
    body: { messages },
  });

  if (error) {
    console.error("Study tutor error:", error);

    let serverMessage: string | null = null;
    const context = (error as { context?: unknown }).context;
    if (
      context &&
      typeof context === "object" &&
      "json" in context &&
      typeof context.json === "function"
    ) {
      try {
        const body = await (context as Response).json();
        if (
          body &&
          typeof body === "object" &&
          "error" in body &&
          typeof (body as { error?: unknown }).error === "string"
        ) {
          serverMessage = (body as { error: string }).error;
        }
      } catch {
        // Fall through to the generic message below.
      }
    }

    throw new Error(
      serverMessage ??
        "The study tutor couldn't be reached. Please check your connection and try again.",
    );
  }

  const result = data as { reply?: unknown } | null;
  if (!result || typeof result.reply !== "string" || !result.reply.trim()) {
    console.error("Invalid study tutor response:", data);
    throw new Error("The study tutor returned an unexpected response. Please try again.");
  }

  return result.reply;
}

function formatMath(expression: string): string {
  return expression
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "($1)/($2)")
    .replace(/\\sqrt\{([^{}]+)\}/g, "√($1)")
    .replace(/\\times/g, "×")
    .replace(/\\cdot/g, "·")
    .replace(/\\div/g, "÷")
    .replace(/\\pm/g, "±")
    .replace(/\\leq?/g, "≤")
    .replace(/\\geq?/g, "≥")
    .replace(/\\neq/g, "≠")
    .replace(/\\approx/g, "≈")
    .replace(/\\pi/g, "π")
    .replace(/\\theta/g, "θ")
    .replace(/\\alpha/g, "α")
    .replace(/\\beta/g, "β")
    .replace(/\\Delta/g, "Δ")
    .replace(/\\infty/g, "∞")
    .replace(/\\rightarrow|\\to/g, "→")
    .replace(/\\left|\\right/g, "")
    .replace(/\^\{([^{}]+)\}/g, "^$1")
    .replace(/_\{([^{}]+)\}/g, "_$1")
    .replace(/\\[a-zA-Z]+/g, " ")
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\$\$[^$]+\$\$|\$[^$\n]+\$|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null = null;
  let index = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**")) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${index}`} className="font-semibold text-matte-black">
          {renderInline(token.slice(2, -2), `${keyPrefix}-b-${index}`)}
        </strong>,
      );
    } else if (token.startsWith("$$") || token.startsWith("$")) {
      const inner = token.startsWith("$$") ? token.slice(2, -2) : token.slice(1, -1);
      nodes.push(
        <span key={`${keyPrefix}-m-${index}`} className="font-serif italic text-matte-black">
          {formatMath(inner)}
        </span>,
      );
    } else if (token.startsWith("`")) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${index}`}
          className="rounded bg-soft-blush px-1.5 py-0.5 font-mono text-[13px] text-muted-rose"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else {
      nodes.push(
        <em key={`${keyPrefix}-i-${index}`} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    }
    lastIndex = match.index + token.length;
    index += 1;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function RichMessage({ content }: { content: string }) {
  const blocks: ReactNode[] = [];
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  let i = 0;
  let key = 0;

  const isSpecialLine = (line: string) =>
    line.trim().startsWith("```") ||
    line.trim().startsWith("$$") ||
    /^#{1,3}\s+/.test(line) ||
    /^\s*[-*•]\s+/.test(line) ||
    /^\s*\d+[.)]\s+/.test(line) ||
    /^\s*(\*{3,}|-{3,})\s*$/.test(line);

  while (i < lines.length) {
    const line = lines[i] ?? "";

    if (line.trim().startsWith("```")) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? "").trim().startsWith("```")) {
        codeLines.push(lines[i] ?? "");
        i += 1;
      }
      i += 1; // Skip the closing fence.
      blocks.push(
        <pre
          key={key}
          className="overflow-x-auto rounded-lg bg-matte-black p-3 text-xs leading-relaxed text-white"
        >
          <code className="font-mono">{codeLines.join("\n")}</code>
        </pre>,
      );
      key += 1;
      continue;
    }

    if (line.trim().startsWith("$$")) {
      const mathLines: string[] = [];
      const sameLineClose = line.trim().indexOf("$$", 2);
      if (sameLineClose !== -1) {
        mathLines.push(line.trim().slice(2, sameLineClose));
        i += 1;
      } else {
        mathLines.push(line.trim().slice(2));
        i += 1;
        while (i < lines.length) {
          const current = lines[i] ?? "";
          const closeIndex = current.indexOf("$$");
          if (closeIndex !== -1) {
            mathLines.push(current.slice(0, closeIndex));
            i += 1;
            break;
          }
          mathLines.push(current);
          i += 1;
        }
      }
      blocks.push(
        <div
          key={key}
          className="my-2 overflow-x-auto rounded-lg bg-alabaster px-3.5 py-2.5 text-center font-serif text-[15px] italic text-matte-black"
        >
          {formatMath(mathLines.join(" "))}
        </div>,
      );
      key += 1;
      continue;
    }

    if (/^\s*(\*{3,}|-{3,})\s*$/.test(line)) {
      blocks.push(<hr key={key} className="my-3 border-hairline-gray" />);
      key += 1;
      i += 1;
      continue;
    }

    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      const level = heading[1]?.length ?? 1;
      const text = heading[2] ?? "";
      const className =
        level === 1
          ? "font-serif text-lg font-semibold text-matte-black"
          : level === 2
            ? "font-serif text-base font-semibold text-matte-black"
            : "text-xs font-semibold uppercase tracking-wider text-muted-rose";
      blocks.push(
        <p key={key} className={className}>
          {renderInline(text, `h-${key}`)}
        </p>,
      );
      key += 1;
      i += 1;
      continue;
    }

    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i] ?? "")) {
        items.push((lines[i] ?? "").replace(/^\s*[-*•]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul key={key} className="list-disc space-y-1 pl-5 marker:text-muted-rose">
          {items.map((item, itemIndex) => (
            <li key={itemIndex}>{renderInline(item, `ul-${key}-${itemIndex}`)}</li>
          ))}
        </ul>,
      );
      key += 1;
      continue;
    }

    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i] ?? "")) {
        items.push((lines[i] ?? "").replace(/^\s*\d+[.)]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol
          key={key}
          className="list-decimal space-y-1 pl-5 marker:font-medium marker:text-muted-rose"
        >
          {items.map((item, itemIndex) => (
            <li key={itemIndex}>{renderInline(item, `ol-${key}-${itemIndex}`)}</li>
          ))}
        </ol>,
      );
      key += 1;
      continue;
    }

    if (line.trim() === "") {
      i += 1;
      continue;
    }

    const paragraph: string[] = [];
    while (i < lines.length) {
      const current = lines[i] ?? "";
      if (current.trim() === "" || isSpecialLine(current)) break;
      paragraph.push(current);
      i += 1;
    }
    blocks.push(
      <p key={key} className="whitespace-pre-wrap">
        {renderInline(paragraph.join("\n"), `p-${key}`)}
      </p>,
    );
    key += 1;
  }

  return <div className="space-y-2.5 text-[15px] leading-relaxed text-charcoal">{blocks}</div>;
}

function StudyTutorPage() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  const [messages, setMessages] = useState<TutorChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [pendingImage, setPendingImage] = useState<PendingImage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFailed, setLastFailed] = useState<ApiMessage[] | null>(null);
  const [currentChatId, setCurrentChatId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [conversations, setConversations] = useState<TutorConversation[]>(() =>
    loadTutorConversations(),
  );

  const [selfProfile, setSelfProfile] = useState<SelfProfile | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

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

  // Release the object URL used for the pending-image preview.
  useEffect(() => {
    return () => {
      if (pendingImage) URL.revokeObjectURL(pendingImage.preview);
    };
  }, [pendingImage]);

  // Restore the most recent tutor conversation from browser storage.
  useEffect(() => {
    const conversation = getMostRecentTutorConversation();
    if (conversation) {
      setCurrentChatId(conversation.id);
      setMessages(conversation.messages.map((message) => ({ ...message })));
    }
  }, []);

  // Persist the current conversation. Tutor chats are saved only in the
  // current browser (localStorage), never to Supabase.
  useEffect(() => {
    if (currentChatId === null || messages.length === 0) return;
    const existing = loadTutorConversations().find((item) => item.id === currentChatId);
    const conversation: TutorConversation = {
      id: currentChatId,
      createdAt: existing?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
      messages: messages.map((message) => ({ ...message })),
    };
    upsertTutorConversation(conversation);
    setConversations(loadTutorConversations());
  }, [messages, currentChatId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading, error]);

  const clearPendingImage = () => {
    setPendingImage(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleImageSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const problem = validatePostImage(file);
    if (problem) {
      toast.error(problem);
      return;
    }

    setPendingImage({ file, preview: URL.createObjectURL(file) });
  };

  const submitMessage = async (text: string, imageDataUrl?: string) => {
    const userMessage: TutorChatMessage = {
      id: makeId(),
      role: "user",
      content: text,
      ...(imageDataUrl ? { imageDataUrl } : {}),
    };

    // A new conversation starts when the current chat is empty.
    if (currentChatId === null) {
      setCurrentChatId(makeId());
    }

    const apiMessages: ApiMessage[] = [...messages, userMessage].slice(-12).map((message) => ({
      role: message.role,
      content: message.content,
      ...(message.imageDataUrl ? { imageDataUrl: message.imageDataUrl } : {}),
    }));

    setMessages((prev) => [...prev, userMessage]);
    setError(null);
    setLastFailed(null);
    setLoading(true);

    try {
      const reply = await requestTutor(apiMessages);
      setMessages((prev) => [...prev, { id: makeId(), role: "assistant", content: reply }]);
    } catch (requestError) {
      const message =
        requestError instanceof Error
          ? requestError.message
          : "The tutor couldn't reply right now. Please try again.";
      setError(message);
      setLastFailed(apiMessages);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async () => {
    if (loading) return;
    const text = input.trim();
    const imageFile = pendingImage?.file ?? null;
    if (!text && !imageFile) return;

    let imageDataUrl: string | undefined;
    if (imageFile) {
      try {
        imageDataUrl = await fileToDataUrl(imageFile);
      } catch {
        toast.error("Could not read the selected image. Please choose another file.");
        return;
      }
    }

    setInput("");
    clearPendingImage();
    await submitMessage(text, imageDataUrl);
  };

  const sendSuggestion = async (suggestion: string) => {
    if (loading) return;
    await submitMessage(suggestion);
  };

  const retryLast = async () => {
    if (!lastFailed || loading) return;
    setError(null);
    setLoading(true);
    try {
      const reply = await requestTutor(lastFailed);
      setMessages((prev) => [...prev, { id: makeId(), role: "assistant", content: reply }]);
      setLastFailed(null);
    } catch (requestError) {
      const message =
        requestError instanceof Error
          ? requestError.message
          : "The tutor couldn't reply right now. Please try again.";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const startNewChat = () => {
    if (loading) return;
    setMessages([]);
    setCurrentChatId(null);
    setInput("");
    setError(null);
    setLastFailed(null);
    clearPendingImage();
    setHistoryOpen(false);
    setMobileMenuOpen(false);
  };

  const openConversation = (conversation: TutorConversation) => {
    setMessages(conversation.messages.map((message) => ({ ...message })));
    setCurrentChatId(conversation.id);
    setHistoryOpen(false);
  };

  const conversationPreview = (conversation: TutorConversation): string => {
    const firstUser = conversation.messages.find((message) => message.role === "user");
    if (!firstUser) return "New chat";
    if (!firstUser.content.trim()) return "Image question";
    const firstLine = firstUser.content.trim().split("\n")[0] ?? "";
    return firstLine.slice(0, 48);
  };

  const formatConversationTime = (timestamp: number) => {
    try {
      return new Date(timestamp).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "";
    }
  };

  const handleSignOut = async () => {
    await signOut();
    await navigate({ to: "/login", replace: true });
  };

  const isActive = (to: string) => to === "/tutor";

  return (
    <div className="min-h-screen bg-canvas font-sans text-ink lg:flex lg:h-screen lg:overflow-hidden">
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

      {/* Center Chat */}
      <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-1 flex-col px-4 py-6 lg:h-screen lg:min-h-0 lg:px-6">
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
        <div className="relative mb-4 flex shrink-0 items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-soft-blush text-muted-rose">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-serif text-2xl font-bold text-matte-black">
                Virtual Study Tutor
              </h1>
              <p className="mt-0.5 text-sm text-slate-gray">
                Formal, step-by-step academic guidance — ask a question or upload a photo of a
                problem.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setHistoryOpen((prev) => !prev)}
              className="gap-1.5 border-line bg-white text-charcoal hover:bg-brand-soft hover:text-brand"
              aria-expanded={historyOpen}
            >
              <History className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">History</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={startNewChat}
              disabled={loading}
              className="gap-1.5 border-line bg-white text-charcoal hover:bg-brand-soft hover:text-brand"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">New chat</span>
            </Button>
          </div>
        </div>

        {historyOpen && (
          <div className="absolute right-0 top-full z-50 mb-2 w-80 rounded-xl border border-line bg-white p-3 shadow-lg">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-gray">
              Past chats
            </p>
            <button
              type="button"
              onClick={() => {
                setHistoryOpen(false);
                startNewChat();
              }}
              className="mb-2 w-full rounded-lg border border-line bg-white px-3 py-2 text-left text-sm text-charcoal transition-colors hover:border-brand-line hover:bg-brand-soft/40 hover:text-brand"
            >
              Start a new chat
            </button>
            {conversations.length === 0 ? (
              <p className="py-2 text-sm text-slate-gray">No saved chats yet.</p>
            ) : (
              <ul className="max-h-72 space-y-1 overflow-y-auto">
                {conversations.map((conversation) => (
                  <li key={conversation.id}>
                    <button
                      type="button"
                      onClick={() => openConversation(conversation)}
                      className="w-full rounded-lg border border-line bg-white px-3 py-2 text-left transition-colors hover:border-brand-line hover:bg-brand-soft/40"
                    >
                      <span className="block truncate text-sm text-charcoal">
                        {conversationPreview(conversation)}
                      </span>
                      <span className="block truncate text-xs text-slate-gray">
                        {formatConversationTime(conversation.updatedAt)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Messages */}
        <div className="flex-1 space-y-5 overflow-y-auto px-1 py-4">
          {messages.length === 0 && !loading ? (
            <div className="flex h-full flex-col items-center justify-center py-8 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-soft-blush text-muted-rose">
                <Sparkles className="h-6 w-6" />
              </div>
              <h2 className="font-serif text-xl font-semibold text-matte-black">
                How can I help you study today?
              </h2>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-gray">
                Ask about mathematics, science, history, programming, books, or study skills. You
                can also attach a picture of a problem and I will walk through it step by step.
              </p>
              <div className="mt-6 grid w-full max-w-lg gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => void sendSuggestion(suggestion)}
                    className="rounded-xl border border-line bg-white px-3.5 py-3 text-left text-sm text-charcoal shadow-sm transition-all duration-200 ease-out hover:border-brand-line hover:bg-brand-soft/40 hover:shadow-md"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message) =>
              message.role === "user" ? (
                <div key={message.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-brand px-4 py-3 text-white shadow-sm">
                    {message.imageDataUrl && (
                      <img
                        src={message.imageDataUrl}
                        alt="Uploaded problem"
                        className="mb-2 max-h-64 w-auto rounded-lg border border-white/15 object-contain"
                      />
                    )}
                    {message.content && (
                      <p className="whitespace-pre-wrap text-[15px] leading-relaxed">
                        {message.content}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div key={message.id} className="flex justify-start gap-3">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-soft-blush text-muted-rose">
                    <GraduationCap className="h-4 w-4" />
                  </div>
                  <div className="max-w-[85%] rounded-2xl rounded-tl-sm border border-line bg-white px-4 py-3 shadow-sm">
                    <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-rose">
                      Study Tutor
                    </p>
                    <RichMessage content={message.content} />
                  </div>
                </div>
              ),
            )
          )}

          {loading && (
            <div className="flex justify-start gap-3">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-soft-blush text-muted-rose">
                <GraduationCap className="h-4 w-4" />
              </div>
              <div className="flex items-center gap-2 rounded-2xl rounded-tl-sm border border-line bg-white px-4 py-3 text-sm text-slate-gray shadow-sm">
                <Loader2 className="h-4 w-4 animate-spin text-muted-rose" />
                Preparing a step-by-step explanation...
              </div>
            </div>
          )}

          {error && !loading && (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-xl border border-dusty-rose bg-soft-blush px-3.5 py-3 text-sm text-charcoal sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-muted-rose" />
                <p>{error}</p>
              </div>
              {lastFailed && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void retryLast()}
                  className="shrink-0 border-dusty-rose bg-white text-muted-rose hover:bg-white hover:text-matte-black"
                >
                  Try again
                </Button>
              )}
            </div>
          )}

          <div ref={endRef} />
        </div>

        {/* Composer */}
        <div className="shrink-0 border-t border-line bg-white pb-2 pt-3">
          <div className="rounded-2xl border border-line bg-white p-3 shadow-sm transition-all duration-150 ease-out focus-within:border-brand focus-within:ring-2 focus-within:ring-brand-soft">
            {pendingImage && (
              <div className="mb-2 flex items-center gap-3 rounded-xl border border-hairline-gray bg-alabaster p-2">
                <img
                  src={pendingImage.preview}
                  alt="Selected problem"
                  className="h-16 w-16 rounded-lg border border-hairline-gray object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-matte-black">
                    {pendingImage.file.name}
                  </p>
                  <p className="text-[11px] text-slate-gray">Ready to send with your question</p>
                </div>
                <button
                  type="button"
                  onClick={clearPendingImage}
                  aria-label="Remove image"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-gray transition-colors hover:bg-soft-blush hover:text-muted-rose"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            <div className="flex items-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept={IMAGE_ACCEPT}
                onChange={handleImageSelect}
                className="sr-only"
                id="tutor-image"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={loading}
                aria-label="Upload a picture of a problem"
                title="Upload a picture of a problem"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-gray transition-colors hover:bg-brand-soft hover:text-brand disabled:opacity-50"
              >
                <ImagePlus className="h-5 w-5" />
              </button>

              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                rows={1}
                disabled={loading}
                placeholder={
                  pendingImage
                    ? "Add a note about the image (optional)..."
                    : "Ask a study question..."
                }
                aria-label="Study question"
                className="max-h-36 min-h-[40px] flex-1 resize-none border-0 bg-transparent px-1 py-2 text-sm text-charcoal outline-none placeholder:text-slate-gray/70 disabled:opacity-60"
              />

              <Button
                type="button"
                onClick={() => void handleSend()}
                disabled={loading || (!input.trim() && !pendingImage)}
                aria-label="Send question"
                className="h-10 shrink-0 gap-1.5 rounded-lg bg-brand px-3.5 text-white hover:bg-brand-hover disabled:opacity-40"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    <span className="hidden sm:inline">Send</span>
                  </>
                )}
              </Button>
            </div>
          </div>
          <p className="mt-2 text-center text-[11px] text-slate-gray">
            Enter to send · Shift+Enter for a new line · Any image type up to{" "}
            {Math.round(MAX_IMAGE_BYTES / (1024 * 1024))}MB
          </p>
        </div>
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
