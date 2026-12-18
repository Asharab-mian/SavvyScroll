import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { sanitizeInterests } from "@/lib/studyInterests";
import { InterestPicker } from "@/components/auth/InterestPicker";
import type { ProfileRow } from "@/hooks/useProfileData";

interface EditProfileModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: ProfileRow;
  onSuccess: () => void;
}

const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,30}$/;
const MAX_INTERESTS = 3;
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

function describeProfileSaveError(error: unknown): string {
  if (typeof error === "object" && error) {
    const code = "code" in error ? String(error.code) : "";
    const message = "message" in error && typeof error.message === "string" ? error.message : "";

    if (code === "23505") return "That username is already taken.";
    if (code === "42501") {
      return "Your account can't update this profile yet. Run the profile SQL migration in Supabase, then try again.";
    }
    if (/bucket|storage|mime|payload/i.test(message)) {
      return "Photo upload failed because Supabase Storage isn't set up yet. Create the 'avatars' bucket (or run the provided SQL migration), then save again.";
    }
  }

  return "Couldn't save your profile. Please try again.";
}

async function uploadAvatar(userId: string, file: File): Promise<string> {
  const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
  const path = `${userId}/avatar-${Date.now()}.${extension}`;

  // "avatars" is the preferred bucket; fall back to the shared knowledge bucket
  // so uploads still work on projects where only one bucket exists.
  const buckets = ["avatars", "knowledge-images"];
  let lastError: unknown = null;

  for (const bucket of buckets) {
    const { error } = await supabase.storage.from(bucket).upload(path, file, {
      cacheControl: "3600",
      upsert: true,
    });

    if (!error) {
      const { data } = supabase.storage.from(bucket).getPublicUrl(path);
      return data.publicUrl;
    }

    lastError = error;
  }

  throw lastError ?? new Error("Avatar upload failed");
}

export function EditProfileModal({
  open,
  onOpenChange,
  profile,
  onSuccess,
}: EditProfileModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({
    username: profile.username || "",
    full_name: profile.full_name || "",
    display_name: profile.display_name || "",
    bio: profile.bio || "",
    current_study_topic: profile.current_study_topic || "",
  });
  const [interests, setInterests] = useState<string[]>(() =>
    sanitizeInterests(profile.study_interests),
  );
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(profile.avatar_url);
  const [avatarRemoved, setAvatarRemoved] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // Only reset form when the modal is first opened, not when profile changes while open
    if (!open) {
      wasOpen.current = false;
      return;
    }
    if (wasOpen.current) return;
    wasOpen.current = true;

    setForm({
      username: profile.username || "",
      full_name: profile.full_name || "",
      display_name: profile.display_name || "",
      bio: profile.bio || "",
      current_study_topic: profile.current_study_topic || "",
    });
    setInterests(sanitizeInterests(profile.study_interests));
    setAvatarPreview(profile.avatar_url);
    setAvatarFile(null);
    setAvatarRemoved(false);
    setAvatarError(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [open, profile]);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      toast.error("Choose a JPEG, PNG, WebP or GIF image.");
      return;
    }

    if (file.size > MAX_AVATAR_BYTES) {
      toast.error("Image must be smaller than 5MB.");
      return;
    }

    setAvatarFile(file);
    setAvatarRemoved(false);
    setAvatarError(false);

    const reader = new FileReader();
    reader.onload = (e) => setAvatarPreview(e.target?.result as string);
    reader.readAsDataURL(file);
  };

  const handleRemoveAvatar = () => {
    setAvatarFile(null);
    setAvatarRemoved(true);
    setAvatarPreview(null);
    setAvatarError(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const wasOpen = useRef(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;

    const username = form.username.trim().replace(/^@/, "");
    const fullName = form.full_name.trim();
    const displayName = form.display_name.trim();
    const bio = form.bio.trim();
    const topic = form.current_study_topic.trim();

    if (!username) {
      toast.error("Please choose a username so learners can find your profile.");
      return;
    }
    if (!USERNAME_PATTERN.test(username)) {
      toast.error("Username must be 3–30 characters: letters, numbers and underscores only.");
      return;
    }

    setLoading(true);

    try {
      if (username && username !== (profile.username ?? "")) {
        const { data: existing, error: checkError } = await supabase
          .from("profiles")
          .select("id")
          .eq("username", username)
          .neq("id", profile.id)
          .maybeSingle();

        if (checkError) throw checkError;
        if (existing) {
          toast.error("That username is already taken.");
          setLoading(false);
          return;
        }
      }

      let avatarUrl = avatarRemoved ? null : profile.avatar_url;
      if (avatarFile) {
        avatarUrl = await uploadAvatar(profile.id, avatarFile);
      }

      const { error: updateError } = await supabase
        .from("profiles")
        .update({
          username: username || null,
          full_name: fullName || null,
          display_name: displayName || null,
          bio: bio || null,
          current_study_topic: topic || null,
          study_interests: interests,
          avatar_url: avatarUrl,
          updated_at: new Date().toISOString(),
        })
        .eq("id", profile.id);

      if (updateError) throw updateError;

      toast.success("Profile updated.");
      onSuccess();
      onOpenChange(false);
    } catch (error) {
      console.error("Profile update error:", error);
      toast.error(describeProfileSaveError(error));
    } finally {
      setLoading(false);
    }
  };

  const previewName =
    form.full_name || form.display_name || form.username || profile.username || "Learner";

  return (
    <Dialog open={open} onOpenChange={(next) => !loading && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader className="pb-2">
          <DialogTitle className="font-serif text-xl text-matte-black">Edit Profile</DialogTitle>
          <DialogDescription>Update how other learners see you on SavvyScroll.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="flex flex-col items-center gap-4">
            <div className="relative">
              <Avatar className="h-24 w-24 border border-dusty-rose/70 ring-4 ring-soft-blush">
                <AvatarImage
                  src={avatarPreview && !avatarError ? avatarPreview : undefined}
                  alt={previewName}
                  onError={() => setAvatarError(true)}
                  className="object-cover"
                />
                <AvatarFallback className="bg-soft-blush font-serif text-2xl font-bold text-muted-rose">
                  {(previewName.charAt(0) || "L").toUpperCase()}
                </AvatarFallback>
              </Avatar>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Change profile picture"
                className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-brand text-white transition-colors hover:bg-brand-hover"
              >
                <Camera className="h-4 w-4" />
              </button>

              {avatarPreview && (
                <button
                  type="button"
                  onClick={handleRemoveAvatar}
                  aria-label="Remove profile picture"
                  className="absolute -top-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-brand text-white transition-colors hover:bg-brand-hover"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <input
              ref={fileInputRef}
              id="avatar"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleFileChange}
              className="sr-only"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="text-sm font-medium text-muted-rose hover:underline"
            >
              Change photo
            </button>
            <p className="text-xs text-slate-gray">JPEG, PNG, WebP or GIF. Max 5MB.</p>
          </div>

          <div className="space-y-4">
            <div>
              <Label htmlFor="username" className="mb-1 block text-sm font-medium text-charcoal">
                Username
              </Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-rose">
                  @
                </span>
                <Input
                  id="username"
                  value={form.username}
                  onChange={(e) => setForm((prev) => ({ ...prev, username: e.target.value }))}
                  placeholder="yourusername"
                  className="pl-7"
                  maxLength={30}
                  autoComplete="username"
                />
              </div>
              <p className="mt-1 text-xs text-slate-gray">
                Letters, numbers and underscores only. This is your public link.
              </p>
            </div>

            <div>
              <Label htmlFor="full_name" className="mb-1 block text-sm font-medium text-charcoal">
                Full name
              </Label>
              <Input
                id="full_name"
                value={form.full_name}
                onChange={(e) => setForm((prev) => ({ ...prev, full_name: e.target.value }))}
                placeholder="Jane Doe"
                maxLength={100}
                autoComplete="name"
              />
            </div>

            <div>
              <Label
                htmlFor="display_name"
                className="mb-1 block text-sm font-medium text-charcoal"
              >
                Display name
              </Label>
              <Input
                id="display_name"
                value={form.display_name}
                onChange={(e) => setForm((prev) => ({ ...prev, display_name: e.target.value }))}
                placeholder="Jane"
                maxLength={50}
              />
              <p className="mt-1 text-xs text-slate-gray">Shown on your threads and comments.</p>
            </div>

            <div>
              <Label htmlFor="bio" className="mb-1 block text-sm font-medium text-charcoal">
                Bio
              </Label>
              <Textarea
                id="bio"
                value={form.bio}
                onChange={(e) => setForm((prev) => ({ ...prev, bio: e.target.value }))}
                placeholder="Tell learners what you're working towards..."
                rows={3}
                maxLength={500}
                className="border-hairline-gray bg-white focus:border-dusty-rose focus:ring-soft-blush"
              />
              <p className="mt-1 text-xs text-slate-gray">{form.bio.length}/500 characters</p>
            </div>

            <div>
              <Label
                htmlFor="current_study_topic"
                className="mb-1 block text-sm font-medium text-charcoal"
              >
                Current study topic
              </Label>
              <Input
                id="current_study_topic"
                value={form.current_study_topic}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, current_study_topic: e.target.value }))
                }
                placeholder="e.g. Algebra, Organic Chemistry, World History"
                maxLength={100}
              />
              <p className="mt-1 text-xs text-slate-gray">
                Shows beside your name in the online sidebar and on your profile.
              </p>
            </div>

            <fieldset>
              <legend className="mb-1 text-sm font-medium text-charcoal">
                Main study interests
              </legend>
              <p className="mb-2.5 text-xs text-slate-gray">
                These shape the topics you see most in your feed.
              </p>
              <InterestPicker value={interests} onChange={setInterests} max={MAX_INTERESTS} />
              <p className="mt-1.5 text-xs text-slate-gray">
                Choose up to {MAX_INTERESTS}. {interests.length} of {MAX_INTERESTS} selected.
              </p>
            </fieldset>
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
