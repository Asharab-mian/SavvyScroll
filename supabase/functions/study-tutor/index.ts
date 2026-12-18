const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const SYSTEM_PROMPT =
  'You are a formal and encouraging AI Academic Tutor on SavvyScroll. You ONLY answer questions related to studying, school subjects, university topics, books, science, mathematics, programming, history, and personal growth. If the user asks about entertainment, movies, games, gossip, or anything non-educational, politely refuse in 1-2 sentences and guide them back to studying. When solving problems, always explain step-by-step. Never give only the final answer.';

const DEFAULT_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.8-flash',
  'gemini-flash-latest',
];
const REQUEST_TIMEOUT_MS = 30_000;
const MAX_MESSAGES = 16;
const MAX_MESSAGE_CHARS = 8_000;
const MAX_IMAGE_DATA_CHARS = 18_000_000; // ~13MB base64 image data

type ChatRole = 'user' | 'assistant';

interface ChatMessage {
  role: ChatRole;
  content: string;
  imageDataUrl?: string | null;
}

interface GeminiPart {
  text?: string;
  inline_data?: {
    mime_type: string;
    data: string;
  };
}

interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function parseImageDataUrl(
  dataUrl: string,
): { mimeType: string; base64: string } | null {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/.exec(dataUrl.trim());
  if (!match) return null;
  const mimeType = match[1].toLowerCase();
  const base64 = match[2].replace(/\s+/g, '');
  if (!/^image\/[a-zA-Z0-9.+-]+$/.test(mimeType) || base64.length === 0) return null;
  if (base64.length > MAX_IMAGE_DATA_CHARS) return null;
  return { mimeType, base64 };
}

function buildContents(messages: ChatMessage[]): GeminiContent[] {
  const contents: GeminiContent[] = [];

  for (const message of messages) {
    const role: 'user' | 'model' = message.role === 'assistant' ? 'model' : 'user';
    const parts: GeminiPart[] = [];
    const text = message.content.trim();

    if (message.role === 'user' && message.imageDataUrl) {
      const image = parseImageDataUrl(message.imageDataUrl);
      if (image) {
        parts.push({
          inline_data: {
            mime_type: image.mimeType,
            data: image.base64,
          },
        });
      }
    }

    if (text) {
      parts.push({ text });
    } else if (message.role === 'user' && parts.length > 0) {
      parts.push({ text: 'Please explain how to solve the problem in this image step by step.' });
    }

    if (parts.length === 0) continue;

    // Gemini prefers alternating roles; merge consecutive same-role turns.
    const previous = contents[contents.length - 1];
    if (previous && previous.role === role) {
      previous.parts.push(...parts);
    } else {
      contents.push({ role, parts });
    }
  }

  return contents;
}

function extractReplyText(geminiJson: {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
}): string | null {
  const reply = geminiJson.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? '')
    .join('')
    .trim();

  if (reply) return reply;

  const blockReason = geminiJson.promptFeedback?.blockReason;
  if (blockReason) {
    return "I'm sorry, but I can't help with that request. Let's return to your studies — feel free to ask a question about a school subject, book, or study skill.";
  }

  return null;
}

async function askModel(
  model: string,
  apiKey: string,
  contents: GeminiContent[],
): Promise<{ reply: string } | { error: string }> {
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        body: JSON.stringify({
          system_instruction: {
            parts: [{ text: SYSTEM_PROMPT }],
          },
          contents,
          generationConfig: {
            temperature: 0.4,
            maxOutputTokens: 1400,
          },
        }),
      },
    );

    const responseText = await response.text();

    if (!response.ok) {
      const error = `HTTP ${response.status}: ${responseText.slice(0, 200)}`;
      console.error(`Gemini API error [${model}]:`, error);
      return { error };
    }

    let geminiJson: {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
        finishReason?: string;
      }>;
      promptFeedback?: { blockReason?: string };
    };

    try {
      geminiJson = JSON.parse(responseText);
    } catch (parseError) {
      console.error(`Could not parse Gemini HTTP response [${model}]:`, parseError);
      return { error: 'parse error' };
    }

    const reply = extractReplyText(geminiJson);
    if (!reply) {
      console.error(`Empty Gemini reply [${model}]:`, responseText.slice(0, 200));
      return { error: 'empty reply' };
    }

    return { reply };
  } catch (error) {
    const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    console.error(`Gemini request failed [${model}]:`, message);
    return { error: message };
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  let body: Record<string, unknown> | null = null;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Please send your question as JSON and try again.' }, 400);
  }

  try {
    const rawMessages = body?.messages;
    if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
      return jsonResponse({ error: 'Please ask a study question to get started.' }, 400);
    }

    const messages: ChatMessage[] = [];
    for (const raw of rawMessages.slice(-MAX_MESSAGES)) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Record<string, unknown>;
      const role = item.role === 'assistant' ? 'assistant' : item.role === 'user' ? 'user' : null;
      if (!role) continue;

      if (item.content !== undefined && typeof item.content !== 'string') continue;
      const content = typeof item.content === 'string' ? item.content.slice(0, MAX_MESSAGE_CHARS) : '';
      const imageDataUrl =
        role === 'user' && typeof item.imageDataUrl === 'string' && item.imageDataUrl.trim()
          ? item.imageDataUrl
          : null;

      if (!content.trim() && !imageDataUrl) continue;

      if (imageDataUrl && !parseImageDataUrl(imageDataUrl)) {
        return jsonResponse(
          { error: 'That image could not be read. Please upload a smaller image file and retry.' },
          400,
        );
      }

      messages.push({ role, content, imageDataUrl });
    }

    const last = messages[messages.length - 1];
    if (!last || last.role !== 'user') {
      return jsonResponse({ error: 'Please ask a study question to get started.' }, 400);
    }

    const contents = buildContents(messages);
    if (contents.length === 0) {
      return jsonResponse({ error: 'Please ask a study question to get started.' }, 400);
    }

    const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY');
    if (!GEMINI_API_KEY) {
      console.error('GEMINI_API_KEY not set in environment');
      return jsonResponse(
        { error: 'The study tutor is not configured yet. Please try again later.' },
        500,
      );
    }

    const configuredModel = Deno.env.get('GEMINI_MODEL')?.trim();
    const models = configuredModel
      ? [configuredModel, ...DEFAULT_MODELS.filter((model) => model !== configuredModel)]
      : DEFAULT_MODELS;

    const attempts = models.map(async (model) => {
      const result = await askModel(model, GEMINI_API_KEY, contents);
      if ('reply' in result) return result;
      throw new Error(`${model}: ${result.error}`);
    });

    try {
      const result = await Promise.any(attempts);
      return jsonResponse({ reply: result.reply }, 200);
    } catch {
      return jsonResponse(
        { error: 'The study tutor is busy right now. Please try again in a moment.' },
        502,
      );
    }
  } catch (error) {
    console.error('Study tutor error:', error);
    return jsonResponse(
      { error: "The study tutor couldn't respond right now. Please try again in a moment." },
      500,
    );
  }
});
