import { useEffect, useRef, useState } from "react";
import { AlertCircle, Hash, ImagePlus, Loader2, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import {
  IMAGE_ACCEPT,
  MAX_IMAGE_BYTES,
  MAX_POST_IMAGES,
  MAX_TAGS,
  MAX_TAG_LENGTH,
  formatTags,
  imageExtension,
  parseTags,
  validatePostImage,
} from "@/lib/tags";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const CATEGORIES = ["News", "Articles", "Study", "Books"] as const;
type Category = (typeof CATEGORIES)[number];
export type CreatePostMode = "image" | "text";

interface CreatePostModalProps {
  open: boolean;
  mode?: CreatePostMode;
  onOpenChange: (open: boolean) => void;
  onCreated?: () => void;
}

interface PendingImage {
  id: string;
  file: File;
  preview: string;
}

function makeId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function uploadPostImage(
  authorId: string,
  file: File,
  index: number,
): Promise<{ publicUrl: string; path: string }> {
  const extension = imageExtension(file);
  const path = `${authorId}/post-${Date.now()}-${index}-${makeId().slice(0, 8)}.${extension}`;

  const { error } = await supabase.storage
    .from("knowledge-images")
    .upload(path, file, {
      cacheControl: "3600",
      contentType: file.type || undefined,
      upsert: true,
    });

  if (error) throw error;

  const { data } = supabase.storage.from("knowledge-images").getPublicUrl(path);
  return { publicUrl: data.publicUrl, path };
}

async function deleteUploadedImages(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await supabase.storage.from("knowledge-images").remove(paths);
  if (error) console.warn("[create-post] Could not clean up uploaded images:", error.message);
}

interface ModerationResponse {
  approved?: unknown;
  reason?: unknown;
}

function readModerationResponse(data: unknown): { approved: boolean; reason: string } | null {
  if (!data || typeof data !== "object") return null;
  const result = data as ModerationResponse;
  if (typeof result.approved !== "boolean") return null;
  return {
    approved: result.approved,
    reason: typeof result.reason === "string" ? result.reason : "",
  };
}

async function moderateWithAI(
  title: string,
  description: string,
  category: Category,
  tags: string[],
): Promise<{ approved: boolean; reason: string }> {
  // Only Title, Description, Category and Tags are sent for moderation.
  const { data, error } = await supabase.functions.invoke("moderate-post", {
    body: {
      title,
      description,
      category,
      tags,
    },
  });

  if (error) {
    console.error("AI moderation error:", error);

    // Edge functions return a polite { approved, reason } body even on non-2xx.
    const context = (error as { context?: unknown }).context;
    if (
      context &&
      typeof context === "object" &&
      "json" in context &&
      typeof context.json === "function"
    ) {
      try {
        const errorBody = await (context as Response).json();
        const parsed = readModerationResponse(errorBody);
        if (parsed) return parsed;
      } catch {
        // Fall through to the generic error below.
      }
    }

    throw new Error("Moderation service unavailable");
  }

  const parsed = readModerationResponse(data);
  if (!parsed) {
    console.error("Invalid moderation response:", data);
    throw new Error("Moderation service returned an invalid response");
  }

  return parsed;
}

function describePublishError(error: unknown): string {
  if (typeof error === "object" && error) {
    const code = "code" in error ? String((error as { code?: unknown }).code) : "";
    const message =
      "message" in error && typeof (error as { message?: unknown }).message === "string"
        ? String((error as { message?: string }).message)
        : "";

    if (/moderation/i.test(message)) {
      return "We couldn't review your post right now. Nothing was published — please try again in a moment.";
    }
    if (/bucket|storage|mime|payload|file size/i.test(message)) {
      return `Picture upload failed. Please try again with an image file under ${Math.round(MAX_IMAGE_BYTES / (1024 * 1024))}MB.`;
    }
    if (code === "42501") {
      return "You don't have permission to publish right now. Please sign in again and retry.";
    }
    if (code === "42703" || code === "PGRST204" || /column .* does not exist/i.test(message)) {
      return "Publishing isn't fully set up yet (database schema). Please apply the latest SQL migration.";
    }
  }

  return "Couldn't publish your post right now. Please try again.";
}

export function CreatePostModal({
  open,
  mode = "image",
  onOpenChange,
  onCreated,
}: CreatePostModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { user } = useAuth();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<Category>("Articles");
  const [tagsInput, setTagsInput] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [images, setImages] = useState<PendingImage[]>([]);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [moderating, setModerating] = useState(false);
  const [moderationError, setModerationError] = useState<string | null>(null);
  const wasOpenRef = useRef(false);

  const isTextMode = mode === "text";

  // Initialize form when modal opens
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      wasOpenRef.current = true;
      setTitle("");
      setDescription("");
      setCategory("Articles");
      setTagsInput("");
      setTags([]);
      setImages((prev) => {
        prev.forEach((item) => URL.revokeObjectURL(item.preview));
        return [];
      });
      setDragging(false);
      setModerationError(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } else if (!open) {
      wasOpenRef.current = false;
      setImages((prev) => {
        prev.forEach((item) => URL.revokeObjectURL(item.preview));
        return [];
      });
    }
  }, [open]);

  const busy = loading || moderating;

  const applyImageFiles = (fileList: FileList | File[]) => {
    if (isTextMode) return;
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const remainingSlots = MAX_POST_IMAGES - images.length;
    if (remainingSlots <= 0) {
      toast.error(`You can add up to ${MAX_POST_IMAGES} pictures per post.`);
      return;
    }

    const accepted: PendingImage[] = [];
    let firstProblem: string | null = null;

    for (const file of incoming.slice(0, remainingSlots)) {
      const problem = validatePostImage(file);
      if (problem) {
        if (!firstProblem) firstProblem = problem;
        continue;
      }
      accepted.push({
        id: makeId(),
        file,
        preview: URL.createObjectURL(file),
      });
    }

    if (incoming.length > remainingSlots) {
      toast.error(`Only ${MAX_POST_IMAGES} pictures are allowed — extra pictures were skipped.`);
    } else if (firstProblem) {
      toast.error(firstProblem);
    }

    if (accepted.length > 0) {
      setImages((prev) => [...prev, ...accepted]);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    applyImageFiles(files);
    event.target.value = "";
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (busy || isTextMode) return;
    if (event.dataTransfer.files?.length) applyImageFiles(event.dataTransfer.files);
  };

  const removeImage = (id: string) => {
    setImages((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.preview);
      return prev.filter((item) => item.id !== id);
    });
  };

  const clearImages = () => {
    setImages((prev) => {
      prev.forEach((item) => URL.revokeObjectURL(item.preview));
      return [];
    });
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleTagsChange = (value: string) => {
    setTagsInput(value);
    setTags(parseTags(value));
  };

  const removeTag = (tagToRemove: string) => {
    const next = tags.filter((t) => t !== tagToRemove);
    setTags(next);
    setTagsInput(next.length > 0 ? formatTags(next) : "");
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user || busy) return;

    const nextTitle = title.trim();
    const nextDescription = description.trim();
    if (!nextTitle) {
      toast.error("A title is required.");
      return;
    }
    if (isTextMode && !nextDescription) {
      toast.error("Write something informational for your text post.");
      return;
    }
    if (!isTextMode && images.length === 0) {
      toast.error("Add at least one picture for your knowledge thread.");
      return;
    }

    setLoading(true);
    setModerating(true);
    setModerationError(null);
    const uploadedPaths: string[] = [];
    const uploadedUrls: string[] = [];

    try {
      // 1. Upload all pictures to Supabase Storage first (picture posts only).
      if (!isTextMode) {
        for (const [index, item] of images.entries()) {
          const uploaded = await uploadPostImage(user.id, item.file, index);
          uploadedPaths.push(uploaded.path);
          uploadedUrls.push(uploaded.publicUrl);
        }
      }

      // 2. Ask the Edge Function to review the post text (Title, Description, Category, Tags).
      const moderation = await moderateWithAI(nextTitle, nextDescription, category, tags);

      // 3. If not approved, show Gemini's polite reason and remove any uploaded images.
      if (!moderation.approved) {
        const reason =
          moderation.reason.trim() ||
          "Thanks for sharing! This post doesn't look clearly educational, so please keep threads study-focused and try again.";
        setModerationError(reason);
        toast.error(reason);
        await deleteUploadedImages(uploadedPaths);
        uploadedPaths.length = 0;
        return;
      }

      // 4. Approved — save the post with title, description, category, tags and image URLs.
      const lowerCategory = category.toLowerCase();
      const { error } = await supabase.from("posts").insert({
        author_id: user.id,
        title: nextTitle,
        thread_content: nextDescription || null,
        category: lowerCategory,
        subject_tag: lowerCategory,
        tags,
        image_url: uploadedUrls[0] ?? null,
        image_urls: uploadedUrls,
        is_approved: true,
      });

      if (error) throw error;

      uploadedPaths.length = 0; // Saved successfully; keep the stored images.
      toast.success(
        isTextMode
          ? "Published! Your text post is now live on the feed."
          : "Published! Your thread is now live on the feed.",
      );
      onCreated?.();
      onOpenChange(false);
    } catch (error) {
      console.error("Create post error:", error);
      if (uploadedPaths.length > 0) {
        await deleteUploadedImages(uploadedPaths);
        uploadedPaths.length = 0;
      }

      const message = describePublishError(error);
      setModerationError(message);
      toast.error(message);
    } finally {
      setLoading(false);
      setModerating(false);
    }
  };

  if (!open) return null;

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader className="pb-2">
          <DialogTitle className="font-serif text-xl text-matte-black">
            {isTextMode ? "Create Text Post" : "Create Knowledge Thread"}
          </DialogTitle>
          <DialogDescription>
            {isTextMode
              ? "Share study notes, an explanation, or a helpful fact. Every text post is checked for educational value before publishing."
              : "Share a visual study thread with one or more pictures — notes, diagrams, or book breakdowns. All posts are reviewed for educational value before publishing."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Picture upload (picture mode only, images only) */}
          {!isTextMode && (
            <div>
              <Label className="mb-2 flex items-center justify-between text-sm font-medium text-charcoal">
                <span className="flex items-center gap-1.5">
                  <span className="text-muted-rose">*</span>
                  Pictures
                  {images.length > 0 && (
                    <span className="text-xs font-normal text-slate-gray">
                      ({images.length}/{MAX_POST_IMAGES})
                    </span>
                  )}
                </span>
                {images.length > 0 && (
                  <button
                    type="button"
                    onClick={clearImages}
                    disabled={busy}
                    className="text-xs font-medium text-muted-rose hover:underline disabled:opacity-50"
                  >
                    Clear all
                  </button>
                )}
              </Label>

              {images.length > 0 && (
                <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {images.map((item, index) => (
                    <div
                      key={item.id}
                      className="relative overflow-hidden rounded-xl border border-hairline-gray bg-alabaster"
                    >
                      <img
                        src={item.preview}
                        alt={`Selected picture ${index + 1}`}
                        className="aspect-square w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => removeImage(item.id)}
                        disabled={busy}
                        aria-label={`Remove picture ${index + 1}`}
                        className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-matte-black shadow-sm transition-colors hover:bg-soft-blush hover:text-muted-rose"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept={IMAGE_ACCEPT}
                multiple
                onChange={handleFileChange}
                className="sr-only"
                id="post-image"
              />
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!busy) setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDrop}
                className={`rounded-xl border border-dashed p-3 text-center transition-colors ${
                  dragging ? "border-muted-rose bg-soft-blush" : "border-dusty-rose/70 bg-white"
                }`}
              >
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={busy || images.length >= MAX_POST_IMAGES}
                  className="w-full gap-2 border-dusty-rose text-muted-rose hover:bg-soft-blush hover:text-muted-rose"
                >
                  <ImagePlus className="h-4 w-4" />
                  {images.length > 0 ? "Add more pictures" : "Choose or drop pictures"}
                </Button>
                <p className="mt-2 text-xs text-slate-gray">
                  Any image type — JPEG, PNG, WebP, GIF, BMP, AVIF, HEIC and more · Up to{" "}
                  {MAX_POST_IMAGES} pictures · Max {Math.round(MAX_IMAGE_BYTES / (1024 * 1024))}MB
                  each · No videos
                </p>
              </div>
            </div>
          )}

          {/* Title */}
          <div>
            <Label htmlFor="post-title" className="mb-1 block text-sm font-medium text-charcoal">
              Title
            </Label>
            <Input
              id="post-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={140}
              placeholder="What is this post about?"
              disabled={busy}
            />
          </div>

          {/* Description / Content */}
          <div>
            <Label
              htmlFor="post-description"
              className="mb-1 block text-sm font-medium text-charcoal"
            >
              {isTextMode ? "Content" : "Description"}
              {isTextMode && <span className="ml-1 text-muted-rose">*</span>}
            </Label>
            <Textarea
              id="post-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={isTextMode ? 8 : 4}
              maxLength={4000}
              placeholder={
                isTextMode
                  ? "Write your study notes, explanation, or helpful facts here..."
                  : "Explain your thread — key takeaways, one per line if you like..."
              }
              className="border-hairline-gray bg-white focus:border-dusty-rose focus:ring-soft-blush"
              disabled={busy}
            />
          </div>

          {/* Category */}
          <div>
            <Label className="mb-2 block text-sm font-medium text-charcoal">Category</Label>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  disabled={busy}
                  className={`flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm font-medium transition-all duration-150 ${
                    category === cat
                      ? "border-muted-rose bg-soft-blush text-muted-rose shadow-sm"
                      : "border-hairline-gray bg-white text-charcoal hover:border-dusty-rose hover:bg-soft-blush/50"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Tags */}
          <div>
            <Label htmlFor="post-tags" className="mb-1 block text-sm font-medium text-charcoal">
              Tags
            </Label>
            <div className="relative">
              <Hash className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-gray" />
              <Input
                id="post-tags"
                value={tagsInput}
                onChange={(e) => handleTagsChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    // Enter adds the tag instead of submitting the whole form.
                    e.preventDefault();
                    setTags(parseTags(tagsInput));
                  }
                }}
                placeholder="science, biology, exam-prep"
                disabled={busy}
                className="pl-9"
              />
            </div>
            {tags.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {tags.map((tag) => (
                  <Badge
                    key={tag}
                    variant="secondary"
                    className="gap-1 border-dusty-rose text-muted-rose hover:bg-soft-blush"
                    onClick={() => removeTag(tag)}
                  >
                    #<span>{tag}</span>
                    <X
                      className="h-3 w-3 cursor-pointer hover:text-matte-black"
                      aria-hidden="true"
                    />
                  </Badge>
                ))}
              </div>
            )}
            <p className="mt-1 text-xs text-slate-gray">
              Up to {MAX_TAGS} tags · {MAX_TAG_LENGTH} characters each · Separate with commas or
              spaces
            </p>
          </div>

          {moderationError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-dusty-rose bg-soft-blush px-3.5 py-3 text-sm text-charcoal"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-muted-rose" />
              <p>{moderationError}</p>
            </div>
          )}

          {/* Submit */}
          <div className="flex flex-col-reverse gap-3 border-t border-hairline-gray pt-4 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={busy}
              className="text-charcoal hover:bg-soft-blush/60"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={busy || (!isTextMode && images.length === 0)}
              className="bg-brand text-white hover:bg-brand-hover disabled:opacity-40"
            >
              {moderating ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  AI Review...
                </span>
              ) : loading ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Publishing...
                </span>
              ) : isTextMode ? (
                "Publish Text Post"
              ) : (
                "Publish Thread"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
