export const MAX_TAGS = 10;
export const MAX_TAG_LENGTH = 30;

export const IMAGE_ACCEPT = "image/*";
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_POST_IMAGES = 8;

const IMAGE_EXTENSIONS = /\.(jpe?g|jfif|png|apng|webp|gif|bmp|avif|heic|heif|tiff?|svg|ico|jxl|raw)$/i;

export function parseTags(input: string): string[] {
  return Array.from(
    new Set(
      input
        .split(/[\s,]+/)
        .map((t) => t.trim().replace(/^#+/, "").toLowerCase())
        .filter(
          (t) =>
            t.length > 0 &&
            t.length <= MAX_TAG_LENGTH &&
            /^[a-z0-9][a-z0-9_-]*$/.test(t),
        ),
    ),
  ).slice(0, MAX_TAGS);
}

export function formatTags(tags: string[]): string {
  return tags.map((t) => `#${t}`).join(" ");
}

export function normalizeTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  return tags
    .filter((tag): tag is string => typeof tag === "string")
    .map((tag) => tag.trim().replace(/^#+/, "").toLowerCase())
    .filter(Boolean);
}

export function normalizeImageUrls(imageUrl: unknown, imageUrls: unknown): string[] {
  const urls = Array.isArray(imageUrls)
    ? imageUrls.filter((url): url is string => typeof url === "string" && url.trim().length > 0)
    : [];
  if (urls.length > 0) return urls;
  return typeof imageUrl === "string" && imageUrl.trim().length > 0 ? [imageUrl] : [];
}

export function validatePostImage(file: File): string | null {
  const isImageMime = file.type.toLowerCase().startsWith("image/");
  const isImageExtension = IMAGE_EXTENSIONS.test(file.name);

  if (!isImageMime && !isImageExtension) {
    return "Only image files are allowed (JPEG, PNG, WebP, GIF, BMP, AVIF, HEIC and more). Videos and other files can't be posted.";
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return `Each picture must be smaller than ${Math.round(MAX_IMAGE_BYTES / (1024 * 1024))}MB.`;
  }
  if (file.size === 0) {
    return "That picture file looks empty. Please choose another one.";
  }
  return null;
}

export function imageExtension(file: File): string {
  const fromName = file.name.split(".").pop()?.toLowerCase();
  if (fromName && /^[a-z0-9]{1,10}$/.test(fromName)) {
    return fromName === "jpeg" ? "jpg" : fromName;
  }
  const subtype = file.type.split("/")[1]?.split("+")[0]?.toLowerCase();
  switch (subtype) {
    case "jpeg":
    case "jpg":
      return "jpg";
    case "svg+xml":
      return "svg";
    case "x-icon":
    case "vnd.microsoft.icon":
      return "ico";
    case "tiff":
      return "tif";
    case undefined:
    case "":
      return "jpg";
    default:
      return subtype.replace(/[^a-z0-9]/g, "") || "jpg";
  }
}
