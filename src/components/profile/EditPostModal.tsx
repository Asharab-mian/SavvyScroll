import { useEffect, useRef, useState } from "react";
import { Hash, ImagePlus, Loader2, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  IMAGE_ACCEPT,
  MAX_IMAGE_BYTES,
  MAX_POST_IMAGES,
  MAX_TAGS,
  formatTags,
  imageExtension,
  normalizeImageUrls,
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
import type { ThreadPost } from "@/hooks/useProfileData";

interface EditPostModalProps {
  post: ThreadPost | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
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

function describeThreadSaveError(error: unknown): string {
  if (typeof error === "object" && error) {
    const code = "code" in error ? String(error.code) : "";
    const message = "message" in error && typeof error.message === "string" ? error.message : "";

    if (code === "42501") {
      return "Your account can't edit this thread. Run the profile SQL migration in Supabase, then try again.";
    }
    if (/bucket|storage|mime|payload/i.test(message)) {
      return "Image upload failed because Supabase Storage isn't set up yet. Create the 'knowledge-images' bucket (or run the provided SQL migration), then save again.";
    }
  }

  return "Couldn't update this thread. Please try again.";
}

async function uploadThreadImage(authorId: string, file: File, index: number): Promise<string> {
  const extension = imageExtension(file);
  const path = `${authorId}/thread-${Date.now()}-${index}-${makeId().slice(0, 8)}.${extension}`;

  const { error } = await supabase.storage
    .from("knowledge-images")
    .upload(path, file, {
      cacheControl: "3600",
      contentType: file.type || undefined,
      upsert: true,
    });

  if (error) throw error;

  const { data } = supabase.storage.from("knowledge-images").getPublicUrl(path);
  return data.publicUrl;
}

export function EditPostModal({ post, open, onOpenChange, onSaved }: EditPostModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState("");
  const [subjectTag, setSubjectTag] = useState("");
  const [content, setContent] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [existingImages, setExistingImages] = useState<string[]>([]);
  const [newImages, setNewImages] = useState<PendingImage[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !post) {
      setNewImages((prev) => {
        prev.forEach((item) => URL.revokeObjectURL(item.preview));
        return [];
      });
      return;
    }
    setTitle(post.title);
    setSubjectTag(post.subject_tag ?? "");
    setContent(post.thread_content ?? "");
    const existingTags = post.tags ?? [];
    setTags(existingTags);
    setTagsInput(formatTags(existingTags));
    setExistingImages(normalizeImageUrls(post.image_url, post.image_urls));
    setNewImages((prev) => {
      prev.forEach((item) => URL.revokeObjectURL(item.preview));
      return [];
    });
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [open, post]);

  const totalImages = existingImages.length + newImages.length;

  const applyFiles = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const remainingSlots = MAX_POST_IMAGES - totalImages;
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
      setNewImages((prev) => [...prev, ...accepted]);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    applyFiles(files);
    event.target.value = "";
  };

  const removeExistingImage = (url: string) => {
    setExistingImages((prev) => prev.filter((item) => item !== url));
  };

  const removeNewImage = (id: string) => {
    setNewImages((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.preview);
      return prev.filter((item) => item.id !== id);
    });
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
    if (!post || loading) return;

    const nextTitle = title.trim();
    if (!nextTitle) {
      toast.error("A thread needs a title.");
      return;
    }

    setLoading(true);

    try {
      const uploadedUrls: string[] = [];
      for (const [index, item] of newImages.entries()) {
        const url = await uploadThreadImage(post.author_id, item.file, index);
        uploadedUrls.push(url);
      }

      const allImages = [...existingImages, ...uploadedUrls];

      const { error } = await supabase
        .from("posts")
        .update({
          title: nextTitle,
          subject_tag: subjectTag.trim() || null,
          thread_content: content.trim() || null,
          tags,
          image_url: allImages[0] ?? null,
          image_urls: allImages,
        })
        .eq("id", post.id);

      if (error) throw error;

      toast.success("Thread updated.");
      onSaved();
      onOpenChange(false);
    } catch (error) {
      console.error("Thread update error:", error);
      toast.error(describeThreadSaveError(error));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !loading && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader className="pb-2">
          <DialogTitle className="font-serif text-xl text-matte-black">
            Edit Knowledge Thread
          </DialogTitle>
          <DialogDescription>
            Keep the summary accurate and study-focused. Edited threads still need to follow the
            education-only rule.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <Label htmlFor="thread-title" className="mb-1 block text-sm font-medium text-charcoal">
              Title
            </Label>
            <Input
              id="thread-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={140}
              placeholder="What is this thread about?"
            />
          </div>

          <div>
            <Label htmlFor="thread-tag" className="mb-1 block text-sm font-medium text-charcoal">
              Subject
            </Label>
            <Input
              id="thread-tag"
              value={subjectTag}
              onChange={(e) => setSubjectTag(e.target.value)}
              maxLength={40}
              placeholder="e.g. Algebra, Biology, Book Summary"
            />
          </div>

          <div>
            <Label htmlFor="thread-tags" className="mb-1 block text-sm font-medium text-charcoal">
              Tags
            </Label>
            <div className="relative">
              <Hash className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-gray" />
              <Input
                id="thread-tags"
                value={tagsInput}
                onChange={(e) => handleTagsChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    setTags(parseTags(tagsInput));
                  }
                }}
                placeholder="science, biology, exam-prep"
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
              Up to {MAX_TAGS} tags · Separate with commas or spaces
            </p>
          </div>

          <div>
            <Label
              htmlFor="thread-content"
              className="mb-1 block text-sm font-medium text-charcoal"
            >
              Description / key takeaways
            </Label>
            <Textarea
              id="thread-content"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={6}
              maxLength={4000}
              placeholder="One takeaway per line..."
              className="border-hairline-gray bg-white focus:border-dusty-rose focus:ring-soft-blush"
            />
            <p className="mt-1 text-xs text-slate-gray">
              Each line becomes a bullet point in the thread.
            </p>
          </div>

          <div>
            <Label className="mb-2 flex items-center justify-between text-sm font-medium text-charcoal">
              <span>
                Thread pictures
                {totalImages > 0 && (
                  <span className="ml-1.5 text-xs font-normal text-slate-gray">
                    ({totalImages}/{MAX_POST_IMAGES})
                  </span>
                )}
              </span>
            </Label>

            {totalImages > 0 && (
              <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {existingImages.map((url, index) => (
                  <div
                    key={`existing-${url}`}
                    className="relative overflow-hidden rounded-xl border border-hairline-gray bg-alabaster"
                  >
                    <img
                      src={url}
                      alt={`Thread picture ${index + 1}`}
                      className="aspect-square w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removeExistingImage(url)}
                      disabled={loading}
                      aria-label={`Remove picture ${index + 1}`}
                      className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-matte-black shadow-sm transition-colors hover:bg-soft-blush hover:text-muted-rose"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                {newImages.map((item, index) => (
                  <div
                    key={item.id}
                    className="relative overflow-hidden rounded-xl border border-hairline-gray bg-alabaster"
                  >
                    <img
                      src={item.preview}
                      alt={`New picture ${index + 1}`}
                      className="aspect-square w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removeNewImage(item.id)}
                      disabled={loading}
                      aria-label={`Remove new picture ${index + 1}`}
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
              id="thread-image"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              disabled={loading || totalImages >= MAX_POST_IMAGES}
              className="w-full gap-2 border-dusty-rose text-muted-rose hover:bg-soft-blush hover:text-muted-rose"
            >
              <ImagePlus className="h-4 w-4" />
              {totalImages > 0 ? "Add more pictures" : "Add pictures"} (any image type, up to{" "}
              {MAX_POST_IMAGES}, max {Math.round(MAX_IMAGE_BYTES / (1024 * 1024))}MB each)
            </Button>
          </div>

          <div className="flex flex-col-reverse gap-3 border-t border-hairline-gray pt-4 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={loading}
              className="text-charcoal hover:bg-soft-blush/60"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={loading}
              className="bg-brand text-white hover:bg-brand-hover"
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </span>
              ) : (
                "Save changes"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
