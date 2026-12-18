import "@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.5";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-bot-setup-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const DEFAULT_POSTS_PER_CATEGORY = 2;
const MAX_POSTS_PER_CATEGORY = 5;
// Bots may publish at most 2 posts per category per hour. Re-running the
// function inside the same hour tops up missing posts instead of duplicating.
const RATE_WINDOW_MINUTES = 55;
const REQUEST_TIMEOUT_MS = 60_000;
const IMAGE_TIMEOUT_MS = 90_000;
const MAX_RECENT_TITLES = 12;

type Category = "news" | "articles" | "study" | "books";

interface BotConfig {
  category: Category;
  username: string;
  fullName: string;
  displayName: string;
  bio: string;
  legacyUsernames: string[];
  focus: string;
  fallbackTags: string[];
}

const BOT_CONFIGS: BotConfig[] = [
  {
    category: "news",
    username: "ai_news",
    fullName: "SavvyScroll AI News Desk",
    displayName: "AI News Desk",
    bio: "Specialized in verified educational world news, discoveries, research and learning policy.",
    legacyUsernames: [],
    focus:
      "real, recent, verifiable educational and world news: scientific discoveries, space, environment, health, technology, research breakthroughs, education policy and global learning stories. Explain what happened, why it matters, and how it affects students. Never invent fake headlines, fake studies, fake statistics or fake quotes. Avoid celebrity gossip, entertainment, politics-as-spectacle and clickbait.",
    fallbackTags: ["news", "education", "world"],
  },
  {
    category: "articles",
    username: "ai_articles",
    fullName: "SavvyScroll AI Article Desk",
    displayName: "AI Article Desk",
    bio: "Specialized in clear, thoughtful educational explainers and long-form learning articles.",
    legacyUsernames: [],
    focus:
      "in-depth educational explainers and article-style learning pieces: how things work, critical thinking, science, history, economics, digital literacy, communication and personal growth. Break complex ideas into clear, accurate, useful takeaways that a student can apply immediately.",
    fallbackTags: ["articles", "explainer", "learning"],
  },
  {
    category: "study",
    username: "ai_study",
    fullName: "SavvyScroll AI Study Desk",
    displayName: "AI Study Desk",
    bio: "Specialized in practical study techniques, exam prep, memory and learning science.",
    legacyUsernames: ["ai_tutor"],
    focus:
      "practical study skills and learning science: note-taking systems, active recall, spaced repetition, exam preparation, time management, focus, memory, reading techniques and healthy study routines. Give concrete, step-by-step, evidence-informed advice students can use today.",
    fallbackTags: ["study", "studytips", "learning"],
  },
  {
    category: "books",
    username: "ai_books",
    fullName: "SavvyScroll AI Book Guide",
    displayName: "AI Book Guide",
    bio: "Specialized in real book summaries, big ideas and reading guides for curious learners.",
    legacyUsernames: [],
    focus:
      "real, notable non-fiction and educational books: summarize the book's core ideas accurately, explain why it matters, and show how a student can apply its lessons. Only reference real published books and real authors. Do not invent books, chapters, quotes or claims.",
    fallbackTags: ["books", "reading", "booksummary"],
  },
];

const CATEGORY_MAP: Record<Category, BotConfig> = Object.fromEntries(
  BOT_CONFIGS.map((bot) => [bot.category, bot]),
) as Record<Category, BotConfig>;

const IMAGE_STYLE_INSTRUCTION =
  "Generate a realistic, colorful, attractive, vibrant, high-resolution editorial picture. " +
  "Use photorealistic lighting, rich saturated colors, depth of field, a clean eye-catching composition and an inspiring educational mood. " +
  "Wide 16:9 landscape framing. Absolutely no text, no words, no letters, no logos, no watermarks and no borders.";

const TITLE_STYLE_INSTRUCTION =
  "Create a cool, catchy, vivid, curiosity-sparking yet accurate editorial title (maximum 12 words). " +
  "It should feel fresh and engaging, never misleading clickbait, and must clearly match the post content.";

const DEFAULT_TEXT_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash",
  "gemini-flash-latest",
  "gemini-2.5-flash",
  "gemini-flash-lite-latest",
  "gemini-3.5-flash-lite",
];

interface BotProfile {
  id: string;
  username: string;
  full_name: string | null;
  display_name: string | null;
  bio: string | null;
}

interface GeneratedPost {
  title: string;
  takeaways: string[];
  tags: string[];
  image_prompt: string;
}

interface GeneratedImage {
  bytes: Uint8Array;
  mimeType: string;
  extension: string;
  source: string;
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getSupabaseEnv(): { url: string; serviceRoleKey: string } {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceRoleKey) {
    throw new Error("Supabase environment variables are not configured.");
  }
  return { url: url.replace(/\/+$/, ""), serviceRoleKey };
}

function serviceHeaders(serviceRoleKey: string, extra: Record<string, string> = {}) {
  return {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    ...extra,
  };
}

async function restJson<T>(
  url: string,
  serviceRoleKey: string,
  init: RequestInit & { headers?: Record<string, string> } = {},
): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: serviceHeaders(serviceRoleKey, {
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    }),
    signal: init.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`REST ${response.status}: ${text.slice(0, 300)}`);
  }
  if (!text.trim()) return undefined as T;
  return JSON.parse(text) as T;
}

function firstOf(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  return null;
}

async function loadProfiles(url: string, serviceRoleKey: string): Promise<BotProfile[]> {
  return restJson<BotProfile[]>(
    `${url}/rest/v1/profiles?select=id,username,full_name,display_name,bio&is_ai_bot=eq.true&limit=100`,
    serviceRoleKey,
  );
}

function resolveBotProfiles(profiles: BotProfile[]): Partial<Record<Category, BotProfile>> {
  const resolved: Partial<Record<Category, BotProfile>> = {};
  for (const config of BOT_CONFIGS) {
    const match =
      profiles.find((profile) => profile.username === config.username) ??
      profiles.find(
        (profile) =>
          profile.username !== null && config.legacyUsernames.includes(profile.username),
      );
    if (match) resolved[config.category] = match;
  }
  return resolved;
}

/**
 * Makes sure every category has its own specialized bot profile. The legacy
 * `ai_tutor` profile is converted into the Study Desk bot once, then left
 * alone on future runs.
 */
async function ensureBotProfiles(
  url: string,
  serviceRoleKey: string,
): Promise<Record<Category, BotProfile>> {
  let profiles = await loadProfiles(url, serviceRoleKey);

  for (const config of BOT_CONFIGS) {
    let existing = profiles.find((profile) => profile.username === config.username);

    if (!existing) {
      const legacy = profiles.find(
        (profile) =>
          profile.username !== null && config.legacyUsernames.includes(profile.username),
      );

      if (legacy) {
        const updated = await restJson<BotProfile[]>(
          `${url}/rest/v1/profiles?id=eq.${legacy.id}&select=id,username,full_name,display_name,bio`,
          serviceRoleKey,
          {
            method: "PATCH",
            headers: { Prefer: "return=representation" },
            body: JSON.stringify({
              username: config.username,
              full_name: config.fullName,
              display_name: config.displayName,
              bio: config.bio,
              is_ai_bot: true,
            }),
          },
        );
        existing = updated[0];
      }
    }

    if (!existing) {
      // Last-resort creation for a missing bot profile. Existing profiles have
      // matching auth users, but if a category bot was deleted we recreate a
      // minimal profile through the admin API so the publisher keeps working.
      const email = `${config.username}@savvyscroll.bot`;
      const created = await fetch(`${url}/auth/v1/admin/users`, {
        method: "POST",
        headers: serviceHeaders(serviceRoleKey, { "Content-Type": "application/json" }),
        body: JSON.stringify({
          email,
          password: crypto.randomUUID() + crypto.randomUUID(),
          email_confirm: true,
          user_metadata: {
            full_name: config.fullName,
            display_name: config.displayName,
            bio: config.bio,
          },
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!created.ok) {
        const message = await created.text();
        throw new Error(`Could not create ${config.username} bot user: ${message.slice(0, 200)}`);
      }

      const createdUser = (await created.json()) as { id: string };
      const updated = await restJson<BotProfile[]>(
        `${url}/rest/v1/profiles?id=eq.${createdUser.id}&select=id,username,full_name,display_name,bio`,
        serviceRoleKey,
        {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({
            username: config.username,
            full_name: config.fullName,
            display_name: config.displayName,
            bio: config.bio,
            is_ai_bot: true,
          }),
        },
      );
      existing = updated[0];
      profiles = await loadProfiles(url, serviceRoleKey);
    } else {
      const needsUpdate =
        existing.full_name !== config.fullName ||
        existing.display_name !== config.displayName ||
        existing.bio !== config.bio;
      if (needsUpdate) {
        const updated = await restJson<BotProfile[]>(
          `${url}/rest/v1/profiles?id=eq.${existing.id}&select=id,username,full_name,display_name,bio`,
          serviceRoleKey,
          {
            method: "PATCH",
            headers: { Prefer: "return=representation" },
            body: JSON.stringify({
              full_name: config.fullName,
              display_name: config.displayName,
              bio: config.bio,
              is_ai_bot: true,
            }),
          },
        );
        existing = updated[0] ?? existing;
      }
    }

    if (!existing) {
      throw new Error(`Bot profile missing for category: ${config.category}`);
    }
    const index = profiles.findIndex((p) => p.id === existing!.id);
    if (index >= 0) profiles[index] = existing;
    else profiles.push(existing);
  }

  const finalMap = resolveBotProfiles(profiles);
  for (const config of BOT_CONFIGS) {
    if (!finalMap[config.category]) {
      throw new Error(`Could not resolve bot profile for ${config.category}`);
    }
  }
  return finalMap as Record<Category, BotProfile>;
}

function buildPostPrompt(
  config: BotConfig,
  count: number,
  recentTitles: string[],
): string {
  const today = new Date().toISOString().slice(0, 10);
  const avoidList =
    recentTitles.length > 0
      ? recentTitles.map((title) => `- ${title}`).join("\n")
      : "- (no recent posts yet)";

  return [
    `You are ${config.displayName} (@${config.username}), the specialized "${config.category.toUpperCase()}" Knowledge Bot for SavvyScroll.`,
    "SavvyScroll is an education-only social learning platform for students. Every post must be genuinely educational, accurate, safe and useful.",
    "",
    `TODAY'S DATE: ${today}`,
    `CATEGORY SPECIALIZATION: You post ONLY in the "${config.category}" category.`,
    `YOUR BEAT: ${config.focus}`,
    "",
    "EVERY TIME YOU POST, YOU MUST FOLLOW THESE INSTRUCTIONS:",
    `1. COOL TITLE: ${TITLE_STYLE_INSTRUCTION}`,
    `2. REALISTIC, COLORFUL, ATTRACTIVE PICTURE: Every single post must include an image_prompt describing one specific scene that is realistic, colorful, vibrant and attractive. ${IMAGE_STYLE_INSTRUCTION} Make the scene clearly illustrate this post's exact topic (objects, setting, people, lighting, colors) and vary it for each post.`,
    "3. EDUCATIONAL VALUE: Share real, accurate, high-value knowledge with clear takeaways. No memes, gossip, entertainment news, hate, violence, NSFW content, spam, ads, medical or legal advice, or misleading claims.",
    `4. EXACTLY ${count} DISTINCT POST${count === 1 ? "" : "S"}: Each post must cover a different topic. Post 1 and Post 2 must not repeat the same subject, example, book or angle.`,
    "5. TAKEAWAYS: Write 4 to 5 concise, specific takeaways. Each takeaway is one complete sentence or two short sentences on its own line. Make them genuinely informative and useful to a student.",
    "6. TAGS: Provide 3 to 4 short lowercase tags with no '#' and no spaces (example: studytips).",
    "7. LANGUAGE: Clear, natural, engaging English. No markdown, no emojis inside takeaways.",
    "",
    "DO NOT REPEAT OR CLOSELY PARAPHRASE THESE RECENT TITLES:",
    avoidList,
    "",
    "Return ONLY one raw JSON object with this exact shape (no markdown, no code fences, no extra commentary):",
    '{"posts":[{"title":"Cool, catchy but accurate title","takeaways":["Takeaway one.","Takeaway two.","Takeaway three.","Takeaway four."],"tags":["tagone","tagtwo","tagthree"],"image_prompt":"Detailed scene description for a realistic, colorful, attractive picture."}]}',
  ].join("\n");
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const candidates = [trimmed];

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) candidates.push(fenced[1].trim());

  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try the next candidate.
    }
  }
  return null;
}

function extractGeminiText(geminiJson: unknown): string {
  const data = geminiJson as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string; thought?: boolean }> };
      finishReason?: string;
    }>;
    promptFeedback?: { blockReason?: string };
  };
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  return parts
    .filter((part) => !part.thought)
    .map((part) => part.text ?? "")
    .join("")
    .trim();
}

async function askTextModel(
  model: string,
  apiKey: string,
  prompt: string,
): Promise<{ text: string } | { error: string }> {
  try {
    const response = await fetch(
      `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.9,
            topP: 0.95,
            maxOutputTokens: 4096,
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                posts: {
                  type: "ARRAY",
                  items: {
                    type: "OBJECT",
                    properties: {
                      title: { type: "STRING" },
                      takeaways: { type: "ARRAY", items: { type: "STRING" } },
                      tags: { type: "ARRAY", items: { type: "STRING" } },
                      image_prompt: { type: "STRING" },
                    },
                    required: ["title", "takeaways", "tags", "image_prompt"],
                    propertyOrdering: ["title", "takeaways", "tags", "image_prompt"],
                  },
                },
              },
              required: ["posts"],
              propertyOrdering: ["posts"],
            },
          },
        }),
      },
    );

    const responseText = await response.text();
    if (!response.ok) {
      return { error: `HTTP ${response.status}: ${responseText.slice(0, 250)}` };
    }

    let json: unknown;
    try {
      json = JSON.parse(responseText);
    } catch {
      return { error: "Could not parse Gemini response" };
    }

    const text = extractGeminiText(json);
    if (!text) return { error: "Empty Gemini reply" };
    return { text };
  } catch (error) {
    return { error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) };
  }
}

function sanitizeTag(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^#+/, "")
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 24);
}

function cleanTakeaway(raw: string): string {
  return raw
    .replace(/^[\s•\-*]+/, "")
    .replace(/^\d+[.)]\s*/, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);
}

function normalizeGeneratedPosts(
  parsed: Record<string, unknown>,
  config: BotConfig,
  maxCount: number,
): GeneratedPost[] {
  const rawPosts = Array.isArray(parsed.posts) ? parsed.posts : [parsed];
  const results: GeneratedPost[] = [];

  for (const rawPost of rawPosts) {
    if (!rawPost || typeof rawPost !== "object") continue;
    const item = rawPost as Record<string, unknown>;
    const title = typeof item.title === "string" ? item.title.replace(/\s+/g, " ").trim() : "";
    const rawTakeaways = Array.isArray(item.takeaways)
      ? item.takeaways
      : typeof item.thread_content === "string"
        ? item.thread_content.split("\n")
        : [];
    const takeaways = rawTakeaways
      .filter((entry): entry is string => typeof entry === "string")
      .map(cleanTakeaway)
      .filter(Boolean)
      .slice(0, 6);

    const tags = Array.isArray(item.tags)
      ? item.tags
          .filter((tag): tag is string => typeof tag === "string")
          .map(sanitizeTag)
          .filter(Boolean)
      : [];

    const imagePrompt =
      typeof item.image_prompt === "string" ? item.image_prompt.replace(/\s+/g, " ").trim() : "";

    if (!title || takeaways.length === 0) continue;

    const uniqueTags = Array.from(new Set([...tags, ...config.fallbackTags])).slice(0, 4);

    results.push({
      title: title.slice(0, 160),
      takeaways,
      tags: uniqueTags,
      image_prompt:
        imagePrompt ||
        `A realistic, colorful, attractive educational scene that visually represents the topic "${title}" in the ${config.category} category.`,
    });
  }

  return results.slice(0, maxCount);
}

async function generatePostsForCategory(
  config: BotConfig,
  count: number,
  recentTitles: string[],
  geminiApiKey: string,
): Promise<GeneratedPost[]> {
  const configuredModel = Deno.env.get("GEMINI_TEXT_MODEL")?.trim();
  const models = configuredModel
    ? [configuredModel, ...DEFAULT_TEXT_MODELS.filter((model) => model !== configuredModel)]
    : DEFAULT_TEXT_MODELS;

  const collected: GeneratedPost[] = [];
  const titles = [...recentTitles];
  let lastError = "No text model succeeded";

  for (let attempt = 0; attempt < 2 && collected.length < count; attempt++) {
    const remaining = count - collected.length;
    const prompt = buildPostPrompt(config, remaining, titles);

    for (const model of models) {
      const result = await askTextModel(model, geminiApiKey, prompt);
      if ("error" in result) {
        lastError = `${model}: ${result.error}`;
        continue;
      }

      const parsed = extractJsonObject(result.text);
      if (!parsed) {
        lastError = `${model}: response was not valid JSON`;
        continue;
      }

      const posts = normalizeGeneratedPosts(parsed, config, remaining).filter(
        (post) => !titles.some((existing) => existing.toLowerCase() === post.title.toLowerCase()),
      );

      if (posts.length === 0) {
        lastError = `${model}: no usable posts returned`;
        continue;
      }

      collected.push(...posts);
      titles.push(...posts.map((post) => post.title));
      lastError = "";
      break;
    }
  }

  if (collected.length === 0) {
    throw new Error(`Could not generate ${config.category} posts (${lastError})`);
  }
  return collected.slice(0, count);
}

/** Models that can generate images, ordered from best-fit to fallback. */
async function discoverImageModels(apiKey: string): Promise<string[]> {
  const configured = Deno.env.get("GEMINI_IMAGE_MODEL")?.trim();
  const models: string[] = [];

  try {
    const response = await fetch(
      `${GEMINI_API_BASE}/models?key=${apiKey}&pageSize=1000`,
      { signal: AbortSignal.timeout(20_000) },
    );
    if (response.ok) {
      const data = (await response.json()) as {
        models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
      };
      for (const model of data.models ?? []) {
        const name = (model.name ?? "").replace(/^models\//, "");
        const methods = model.supportedGenerationMethods ?? [];
        if (!name) continue;
        const isImageModel = /image|imagen/i.test(name);
        const canGenerate =
          (methods.includes("generateContent") && !/imagen/i.test(name)) ||
          (methods.includes("predict") && /imagen/i.test(name));
        if (isImageModel && canGenerate) models.push(name);
      }
    }
  } catch {
    // Fall through to the static candidates below.
  }

  const staticCandidates = [
    "gemini-3-pro-image-preview",
    "gemini-3.1-flash-image-preview",
    "gemini-2.5-flash-image",
    "gemini-2.5-flash-image-preview",
    "imagen-4.0-generate-001",
    "imagen-4.0-fast-generate-001",
  ];

  const score = (name: string) => {
    let value = 100;
    if (/flash-image/i.test(name)) value -= 30;
    else if (/pro-image/i.test(name)) value -= 20;
    else if (/image/i.test(name)) value -= 10;
    if (/preview/i.test(name)) value += 2;
    if (/image/i.test(name)) value -= 5;
    const versionMatch = name.match(/(\d+)(?:\.(\d+))?/);
    if (versionMatch) {
      value -= Number(versionMatch[1]) * 2;
      value -= Number(versionMatch[2] ?? 0) * 0.2;
    }
    return value;
  };

  const all = Array.from(new Set([...(configured ? [configured] : []), ...models, ...staticCandidates]));
  all.sort((a, b) => {
    if (a === configured) return -1;
    if (b === configured) return 1;
    return score(a) - score(b);
  });
  return all.slice(0, 6);
}

function extensionForMime(mimeType: string): string {
  if (/jpeg|jpg/i.test(mimeType)) return "jpg";
  if (/webp/i.test(mimeType)) return "webp";
  if (/svg/i.test(mimeType)) return "svg";
  return "png";
}

function extractInlineImage(geminiJson: unknown): { data: string; mimeType: string } | null {
  const data = geminiJson as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          inlineData?: { data?: string; mimeType?: string };
          inline_data?: { data?: string; mime_type?: string };
        }>;
      };
    }>;
  };

  for (const candidate of data.candidates ?? []) {
    for (const part of candidate.content?.parts ?? []) {
      const inline = part.inlineData ?? part.inline_data;
      if (!inline) continue;
      const base64 = inline.data ?? "";
      const mime =
        ("mimeType" in inline ? inline.mimeType : undefined) ??
        ("mime_type" in inline ? inline.mime_type : undefined) ??
        "image/png";
      if (base64) return { data: base64, mimeType: mime };
    }
  }
  return null;
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function tryGeminiImageModel(
  model: string,
  prompt: string,
  apiKey: string,
): Promise<GeneratedImage | null> {
  const isImagen = /imagen/i.test(model);

  if (isImagen) {
    const response = await fetch(
      `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:predict?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
        body: JSON.stringify({
          instances: [{ prompt }],
          parameters: { sampleCount: 1, aspectRatio: "16:9" },
        }),
      },
    );
    if (!response.ok) return null;
    const json = (await response.json()) as {
      predictions?: Array<{ bytesBase64Encoded?: string; mimeType?: string }>;
    };
    const prediction = json.predictions?.[0];
    if (!prediction?.bytesBase64Encoded) return null;
    const mimeType = prediction.mimeType || "image/png";
    return {
      bytes: base64ToBytes(prediction.bytesBase64Encoded),
      mimeType,
      extension: extensionForMime(mimeType),
      source: model,
    };
  }

  const bodies: Array<Record<string, unknown>> = [
    {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        responseModalities: ["TEXT", "IMAGE"],
        imageConfig: { aspectRatio: "16:9" },
      },
    },
    {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseModalities: ["TEXT", "IMAGE"] },
    },
    {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
    },
  ];

  for (const body of bodies) {
    try {
      const response = await fetch(
        `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
          body: JSON.stringify(body),
        },
      );
      if (!response.ok) continue;
      const json = await response.json();
      const inline = extractInlineImage(json);
      if (!inline) continue;
      return {
        bytes: base64ToBytes(inline.data),
        mimeType: inline.mimeType,
        extension: extensionForMime(inline.mimeType),
        source: model,
      };
    } catch {
      // Try the next request shape / model.
    }
  }
  return null;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Attractive vector fallback used only if every image-generation model fails.
 * It keeps the bot posting instead of silently dropping a category.
 */
function buildFallbackPoster(post: GeneratedPost, config: BotConfig): GeneratedImage {
  const palettes: Record<Category, [string, string, string, string]> = {
    news: ["#0b3d91", "#1479c9", "#38bdf8", "#fef3c7"],
    articles: ["#3b1d8f", "#7c3aed", "#ec4899", "#fdf2f8"],
    study: ["#065f46", "#0d9488", "#84cc16", "#ecfccb"],
    books: ["#7c2d12", "#ea580c", "#f59e0b", "#fff7ed"],
  };
  const [deep, mid, bright, soft] = palettes[config.category];
  const words = post.title.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if ((current + " " + word).trim().length > 24) {
      lines.push(current.trim());
      current = word;
    } else {
      current = `${current} ${word}`;
    }
  }
  if (current.trim()) lines.push(current.trim());
  const titleLines = lines.slice(0, 3);
  const titleSvg = titleLines
    .map(
      (line, index) =>
        `<text x="86" y="${250 + index * 88}" font-family="Georgia, serif" font-size="74" font-weight="700" fill="#ffffff">${escapeXml(line)}</text>`,
    )
    .join("\n");

  const initials = config.displayName
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${deep}"/>
      <stop offset="55%" stop-color="${mid}"/>
      <stop offset="100%" stop-color="${bright}"/>
    </linearGradient>
    <radialGradient id="glow" cx="82%" cy="30%" r="55%">
      <stop offset="0%" stop-color="${soft}" stop-opacity="0.85"/>
      <stop offset="100%" stop-color="${bright}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#bg)"/>
  <rect width="1280" height="720" fill="url(#glow)"/>
  <circle cx="1020" cy="250" r="170" fill="${soft}" fill-opacity="0.24"/>
  <circle cx="1120" cy="430" r="110" fill="${bright}" fill-opacity="0.45"/>
  <circle cx="910" cy="120" r="42" fill="${soft}" fill-opacity="0.55"/>
  <rect x="86" y="82" width="${140 + config.category.length * 22}" height="52" rx="26" fill="#111111" fill-opacity="0.72"/>
  <text x="114" y="116" font-family="Arial, sans-serif" font-size="25" font-weight="700" letter-spacing="3" fill="#ffffff">${config.category.toUpperCase()}</text>
  ${titleSvg}
  <text x="90" y="560" font-family="Arial, sans-serif" font-size="34" font-weight="700" fill="${soft}">${escapeXml(config.displayName)}</text>
  <text x="90" y="614" font-family="Arial, sans-serif" font-size="24" fill="#ffffff" fill-opacity="0.86">${post.tags.map((tag) => `#${escapeXml(tag)}`).join("   ")}</text>
  <circle cx="1130" cy="590" r="76" fill="#111111" fill-opacity="0.45"/>
  <text x="1130" y="611" text-anchor="middle" font-family="Arial, sans-serif" font-size="54" font-weight="800" fill="#ffffff">${escapeXml(initials)}</text>
</svg>`;

  return {
    bytes: new TextEncoder().encode(svg),
    mimeType: "image/svg+xml",
    extension: "svg",
    source: "fallback-poster",
  };
}

function buildImagePrompt(post: GeneratedPost, config: BotConfig): string {
  return [
    `Create one realistic, colorful, attractive, high-resolution editorial picture for a ${config.category} knowledge post on SavvyScroll.`,
    `Post title: "${post.title}".`,
    `Scene to depict: ${post.image_prompt}`,
    IMAGE_STYLE_INSTRUCTION,
  ].join(" ");
}

async function generateImage(
  post: GeneratedPost,
  config: BotConfig,
  geminiApiKey: string,
  imageModels: string[],
): Promise<GeneratedImage> {
  const prompt = buildImagePrompt(post, config);
  for (const model of imageModels) {
    try {
      const image = await tryGeminiImageModel(model, prompt, geminiApiKey);
      if (image) return image;
    } catch {
      // Try the next model.
    }
  }
  return buildFallbackPoster(post, config);
}

async function uploadImage(
  url: string,
  serviceRoleKey: string,
  authorId: string,
  category: Category,
  index: number,
  image: GeneratedImage,
): Promise<string> {
  const random = crypto.randomUUID().slice(0, 8);
  const path = `${authorId}/bot-${Date.now()}-${category}-${index}-${random}.${image.extension}`;
  const response = await fetch(
    `${url}/storage/v1/object/knowledge-images/${encodeURIComponent(path).replace(/%2F/g, "/")}`,
    {
      method: "POST",
      headers: serviceHeaders(serviceRoleKey, {
        "Content-Type": image.mimeType,
        "x-upsert": "true",
        "cache-control": "3600",
      }),
      body: image.bytes as unknown as BodyInit,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    },
  );

  if (!response.ok) {
    const message = await response.text();
    throw new Error(`Image upload failed (${response.status}): ${message.slice(0, 200)}`);
  }

  return `${url}/storage/v1/object/public/knowledge-images/${path}`;
}

async function createPost(
  url: string,
  serviceRoleKey: string,
  bot: BotProfile,
  config: BotConfig,
  post: GeneratedPost,
  index: number,
  geminiApiKey: string,
  imageModels: string[],
): Promise<{ id: string; title: string; imageSource: string; category: Category }> {
  const image = await generateImage(post, config, geminiApiKey, imageModels);
  const imageUrl = await uploadImage(url, serviceRoleKey, bot.id, config.category, index, image);

  const inserted = await restJson<Array<{ id: string }>>(
    `${url}/rest/v1/posts?select=id`,
    serviceRoleKey,
    {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        author_id: bot.id,
        title: post.title,
        thread_content: post.takeaways.join("\n"),
        category: config.category,
        subject_tag: config.category,
        tags: post.tags,
        image_url: imageUrl,
        image_urls: [imageUrl],
        is_approved: true,
      }),
    },
  );

  return {
    id: inserted[0]?.id ?? "",
    title: post.title,
    imageSource: image.source,
    category: config.category,
  };
}

async function getRecentTitles(
  url: string,
  serviceRoleKey: string,
  botId: string,
  category: Category,
): Promise<{ recentTitles: string[]; recentCount: number }> {
  const since = new Date(Date.now() - RATE_WINDOW_MINUTES * 60 * 1000).toISOString();
  const recentRows = await restJson<Array<{ id: string; title: string; created_at: string }>>(
    `${url}/rest/v1/posts?select=id,title,created_at&author_id=eq.${botId}&category=eq.${category}&created_at=gte.${encodeURIComponent(since)}&order=created_at.desc&limit=20`,
    serviceRoleKey,
  );

  const historyParams = new URLSearchParams({
    select: "title",
    category: `eq.${category}`,
    order: "created_at.desc",
    limit: String(MAX_RECENT_TITLES),
  });
  const historyRows = await restJson<Array<{ title: string }>>(
    `${url}/rest/v1/posts?${historyParams.toString()}`,
    serviceRoleKey,
  );

  return {
    recentTitles: Array.from(
      new Set([...recentRows, ...historyRows].map((row) => row.title).filter(Boolean)),
    ).slice(0, MAX_RECENT_TITLES),
    recentCount: recentRows.length,
  };
}

async function publishPosts(
  url: string,
  serviceRoleKey: string,
  geminiApiKey: string,
  postsPerCategory: number,
  force: boolean,
  onlyCategory: Category | null,
) {
  const bots = await ensureBotProfiles(url, serviceRoleKey);
  const imageModels = await discoverImageModels(geminiApiKey);
  const categories = onlyCategory ? [onlyCategory] : BOT_CONFIGS.map((bot) => bot.category);

  const results: Array<Record<string, unknown>> = [];
  await Promise.all(
    categories.map(async (category) => {
      const config = CATEGORY_MAP[category];
      const bot = bots[category];
      try {
        const { recentTitles, recentCount } = await getRecentTitles(
          url,
          serviceRoleKey,
          bot.id,
          category,
        );
        const remaining = force ? postsPerCategory : Math.max(0, postsPerCategory - recentCount);
        if (remaining === 0) {
          results.push({
            category,
            bot: bot.username,
            status: "skipped",
            reason: `Already has ${recentCount} post(s) in the last ${RATE_WINDOW_MINUTES} minutes.`,
          });
          return;
        }

        const posts = await generatePostsForCategory(
          config,
          remaining,
          recentTitles,
          geminiApiKey,
        );
        const created = await Promise.all(
          posts.map((post, index) =>
            createPost(
              url,
              serviceRoleKey,
              bot,
              config,
              post,
              index,
              geminiApiKey,
              imageModels,
            ),
          ),
        );
        results.push({
          category,
          bot: bot.username,
          status: "published",
          count: created.length,
          posts: created,
          imageModelsTried: imageModels.slice(0, 3),
        });
      } catch (error) {
        results.push({
          category,
          bot: bot.username,
          status: "error",
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }),
  );

  const ordered = categories.map(
    (category) => results.find((result) => result.category === category) ?? { category },
  );
  const totalPublished = ordered.reduce(
    (sum, result) => sum + (typeof result.count === "number" ? result.count : 0),
    0,
  );

  return { totalPublished, results: ordered };
}

async function reassignLegacyBotPosts(
  url: string,
  serviceRoleKey: string,
  bots: Record<Category, BotProfile>,
): Promise<{ reassigned: number }> {
  const botIds = Object.values(bots).map((bot) => bot.id);
  const allBotPosts = await restJson<
    Array<{ id: string; author_id: string; category: string | null; subject_tag: string | null }>
  >(
    `${url}/rest/v1/posts?select=id,author_id,category,subject_tag&author_id=in.(${botIds.join(",")})&limit=1000`,
    serviceRoleKey,
  );

  const grouped = new Map<string, string[]>();
  for (const post of allBotPosts) {
    const rawCategory = (post.category || post.subject_tag || "").trim().toLowerCase();
    if (!(rawCategory in bots)) continue;
    const target = bots[rawCategory as Category];
    if (post.author_id === target.id) continue;
    const current = grouped.get(target.id) ?? [];
    current.push(post.id);
    grouped.set(target.id, current);
  }

  let reassigned = 0;
  for (const [targetId, postIds] of grouped) {
    for (let i = 0; i < postIds.length; i += 50) {
      const chunk = postIds.slice(i, i + 50);
      await restJson(
        `${url}/rest/v1/posts?id=in.(${chunk.join(",")})`,
        serviceRoleKey,
        {
          method: "PATCH",
          body: JSON.stringify({ author_id: targetId }),
        },
      );
      reassigned += chunk.length;
    }
  }
  return { reassigned };
}

function buildCronSql(functionUrl: string, anonKey: string): string {
  const authKey = anonKey.replace(/'/g, "''");
  const requestUrl = functionUrl.replace(/'/g, "''");
  const command = `
select net.http_post(
  url := '${requestUrl}',
  headers := jsonb_build_object(
    'Content-Type', 'application/json',
    'Authorization', 'Bearer ${authKey}',
    'apikey', '${authKey}'
  ),
  body := '{"source":"cron"}'::jsonb,
  timeout_milliseconds := 120000
);
`.trim();

  return `
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'savvyscroll-bot-posts-hourly') then
    perform cron.unschedule('savvyscroll-bot-posts-hourly');
  end if;
end $$;

select cron.schedule(
  'savvyscroll-bot-posts-hourly',
  '5 * * * *',
  $cron$
${command}
$cron$;
`.trim();
}

async function installCronSchedule(
  functionUrl: string,
  anonKey: string,
): Promise<{ scheduled: boolean; command: string; error?: string }> {
  const dbUrl = Deno.env.get("SUPABASE_DB_URL");
  if (!dbUrl) {
    return {
      scheduled: false,
      command: "create extension if not exists pg_cron;",
      error: "SUPABASE_DB_URL is not available in this environment.",
    };
  }

  const sql = postgres(dbUrl, {
    ssl: "require",
    max: 1,
    prepare: false,
    connect_timeout: 20,
    idle_timeout: 5,
  });

  try {
    const command = buildCronSql(functionUrl, anonKey);
    await sql.unsafe(command);
    return { scheduled: true, command: "cron.schedule('savvyscroll-bot-posts-hourly', '5 * * * *')" };
  } catch (error) {
    return {
      scheduled: false,
      command: "create extension if not exists pg_cron;",
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    await sql.end({ timeout: 5 }).catch(() => undefined);
  }
}

async function diagnose(apiKey: string, url: string, serviceRoleKey: string) {
  const models = await fetch(`${GEMINI_API_BASE}/models?key=${apiKey}&pageSize=1000`, {
    signal: AbortSignal.timeout(20_000),
  })
    .then(async (response) => {
      if (!response.ok) return { error: `HTTP ${response.status}` };
      const data = (await response.json()) as {
        models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
      };
      return {
        imageGenerationModels: (data.models ?? [])
          .filter((model) => /image|imagen/i.test(model.name ?? ""))
          .map((model) => ({
            name: (model.name ?? "").replace(/^models\//, ""),
            methods: model.supportedGenerationMethods ?? [],
          })),
        textModels: (data.models ?? [])
          .filter((model) => /flash|pro/i.test(model.name ?? "") && !/image|imagen|tts|audio/i.test(model.name ?? ""))
          .map((model) => (model.name ?? "").replace(/^models\//, ""))
          .slice(0, 30),
      };
    })
    .catch((error) => ({ error: error instanceof Error ? error.message : String(error) }));

  const bots = await loadProfiles(url, serviceRoleKey);
  return {
    dbUrlPresent: Boolean(Deno.env.get("SUPABASE_DB_URL")),
    anonKeyPresent: Boolean(Deno.env.get("SUPABASE_ANON_KEY")),
    discoveredImageModels: await discoverImageModels(apiKey),
    models,
    botProfiles: bots.map((bot) => ({ id: bot.id, username: bot.username })),
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed. Use POST." }, 405);
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Please send a JSON body." }, 400);
  }

  const action = typeof body.action === "string" ? body.action : "publish";

  try {
    const { url, serviceRoleKey } = getSupabaseEnv();
    const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
    if (!geminiApiKey) {
      return jsonResponse({ error: "GEMINI_API_KEY is not configured." }, 500);
    }

    if (action === "diagnose") {
      return jsonResponse(await diagnose(geminiApiKey, url, serviceRoleKey));
    }

    if (action === "setup") {
      const setupSecret = Deno.env.get("BOT_SETUP_SECRET");
      const providedSecret = req.headers.get("x-bot-setup-secret") ?? "";
      if (!setupSecret || providedSecret !== setupSecret) {
        return jsonResponse({ error: "Setup secret is missing or invalid." }, 403);
      }

      const bots = await ensureBotProfiles(url, serviceRoleKey);
      const legacy = await reassignLegacyBotPosts(url, serviceRoleKey, bots);
      const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
      const functionUrl = `${url}/functions/v1/publish-bot-posts`;
      const cron = anonKey
        ? await installCronSchedule(functionUrl, anonKey)
        : { scheduled: false, command: "", error: "SUPABASE_ANON_KEY is not available." };

      return jsonResponse({
        ok: true,
        bots: Object.fromEntries(
          Object.entries(bots).map(([category, bot]) => [category, bot.username]),
        ),
        reassignedLegacyPosts: legacy.reassigned,
        cron,
      });
    }

    if (action === "setup-sql-only") {
      // Useful on hosted projects where installing pg_cron requires SQL editor.
      return jsonResponse({
        sql: buildCronSql(
          `${url}/functions/v1/publish-bot-posts`,
          Deno.env.get("SUPABASE_ANON_KEY") ?? "",
        ),
      });
    }

    const rawCount = typeof body.postsPerCategory === "number" ? body.postsPerCategory : DEFAULT_POSTS_PER_CATEGORY;
    const postsPerCategory = Math.min(
      MAX_POSTS_PER_CATEGORY,
      Math.max(1, Math.floor(rawCount)),
    );
    const force = body.force === true;
    const rawCategory =
      typeof body.category === "string" ? body.category.trim().toLowerCase() : "";
    if (rawCategory && !(rawCategory in CATEGORY_MAP)) {
      return jsonResponse(
        { error: `Unknown category "${rawCategory}". Use news, articles, study or books.` },
        400,
      );
    }
    const onlyCategory = rawCategory ? (rawCategory as Category) : null;

    const summary = await publishPosts(
      url,
      serviceRoleKey,
      geminiApiKey,
      postsPerCategory,
      force,
      onlyCategory,
    );
    return jsonResponse({ ok: true, ...summary });
  } catch (error) {
    console.error("publish-bot-posts error:", error);
    return jsonResponse(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Unexpected error",
      },
      500,
    );
  }
});
