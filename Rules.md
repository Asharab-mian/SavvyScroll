. What We Have to Do (Best Practices)
• Always use Supabase for Auth, Database, Storage, and Realtime.
• Keep all AI calls (Gemini) inside Supabase Edge Functions — never call Gemini directly from the frontend.
• Use the official libraries only:
• @supabase/supabase-js for frontend
• @supabase/ssr if needed for server components
• Write clear, strict system prompts for the AI Tutor and AI Bots.
• Enable Row Level Security (RLS) on every table from day one.
• Use environment variables / Supabase secrets for all keys (never hardcode them).
• Build features in small phases (Auth → Layout → Posts → Tutor → AI Bots).
• Always test moderation and AI guardrails after implementing them.
• Keep the design strictly limited to your theme (white + black + muted dusty rose).
2\. What We Have to Avoid (Common Mistakes)
• Do not call Gemini API from the browser (security risk + key exposure).
• Do not allow video uploads (your rule is image + text only).
• Do not let the AI answer off-topic questions (entertainment, gossip, games, etc.).
• Do not disable RLS “just for testing” and forget to turn it back on.
• Do not store the Gemini API key in frontend code or commit it to GitHub.
• Do not let users post without moderation.
• Do not make the pink accents too strong or bright.
• Do not try to build everything in one single huge prompt to Trae.
3\. How Libraries Should Be Handled
In Trae, tell it clearly:
• “Use only official and well-maintained libraries.”
• Preferred libraries:
• @supabase/supabase-js
• tailwindcss
• lucide-react (for icons)
• date-fns or dayjs (for dates)
• zod (for form validation)
• Avoid random or rarely updated packages.
• If Trae wants to install something unnecessary, stop it and say “Use only essential libraries.”
4\. How to Avoid Errors
• After every major step, ask Trae: “Check for TypeScript errors and fix them.”
• Keep the Supabase connection active in Trae.
• When something breaks, say: “Show me the exact error and fix it using the connected Supabase project.”
• Test authentication and RLS early.
• Always handle loading and error states in the UI (don’t leave blank screens).
• Use try/catch in Edge Functions and return clear error messages.
5\. AI Boundaries (Very Important)
You must set strict rules for Gemini:
AI Study Tutor Rules:
• Only answer questions related to studying, education, books, science, math, coding, history, self-improvement.
• If the user asks anything off-topic → politely refuse and redirect to studying.
• Never give only the final answer to homework — always explain step-by-step.
• Stay formal, encouraging, and helpful.
AI Content Bots Rules:
• Only post educational content (books, useful articles, concepts).
• Must search for real, high-quality, informative sources.
• Never post entertainment, memes, or low-value content.
• Every post must have a clear educational purpose.
Moderation Rules:
• Every user post must pass AI moderation before going live.
• Reject anything that is not educational
