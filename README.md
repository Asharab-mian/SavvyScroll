# SavvyScroll

1. Concept & Vision
   Platform Type: Educational Social Media & Collaborative Learning Web App ("Knowledge-First Social Feed").

Core Purpose: Transform passive scrolling into active learning. Users create accounts, connect with peers currently online studying, share visual "Knowledge Threads" (diagrams, book summaries, notes, infographics), read automated daily insights from built-in Knowledge Bots, and use an integrated, strictly study-focused Virtual Tutor.

Content Rule: Strict education-only policy. Every uploaded post must be an informative image paired with structured study takeaways. Non-educational posts are automatically filtered out before publishing.

2. UI/UX & Color Theme Specification
   Design Philosophy: Formal, decent, modern, and editorial—combining the familiar 3-column layout of modern social networks with the clean typography of digital publications.

Color Palette (Low-Contrast Blush, White & Matte Black):

Canvas & Card Backgrounds: Pure White (#FFFFFF) and Soft Alabaster (#FAFAFA) for clean visual breathing room.

Primary Ink & High-Contrast Elements: Matte Black (#111111) for headings, navigation icons, and primary action buttons; Charcoal (#1E1E1E) for readable body text.

Subtle Borders & Secondary Text: Slate Gray (#666666) for timestamps/metadata and Hairline Gray (#EAEAEA) for card dividers.

Muted Blush Pink Accents (Blended & Low-Contrast):

Soft Blush Tint (#F8EDEB) for subject tags, active chat bubbles, and subtle highlight backgrounds.

Dusty Rose Border (#E8C5C8) for card hover states and active input outlines.

Muted Rose Accent (#B56576) for active navigation indicators, bookmark icons, and "Online Now" status dots.

Typography: Clean modern sans-serif (Inter or Plus Jakarta Sans) for navigation, buttons, and threads, paired with a classic editorial serif (Lora or Merriweather) for book summaries and lesson headlines.

3. Screen-by-Screen Layout Architecture
   Authentication & Onboarding Screen:

Minimalist split-screen layout. Left side features the platform mission statement; right side handles Sign Up / Log In and lets new users select their favorite study topics (e.g., Mathematics, Science, Literature, Programming, History) and set their current study status.

Left Navigation Sidebar:

Brand mark, Home Feed, Explore Topics, Virtual Study Tutor, Create Knowledge Post (+), Saved Library, and User Profile.

Center Main Feed (The Knowledge Stream):

Top horizontal filter bar to switch between All Topics, Book Summaries, Visual Diagrams, and Study Notes.

Knowledge Thread Cards: Each card features the author's name, verified badge (for automated Knowledge Bots), a soft blush subject pill, a high-resolution educational image/infographic, a structured bullet-point summary thread, and interactive Like, Discuss, and Save to Library buttons.

Right Live Study Sidebar:

Online Learners Panel: Real-time list of active students with a muted rose-pink pulse dot showing what they are currently studying (e.g., "Online • Studying Algebra"). Clicking a user opens a direct study chat.

Featured Knowledge Bots: Automated educational profiles (e.g., @BookDigest, @ScienceVisuals, @DailyConcepts) that regularly publish visual book breakdowns and key concepts so the feed stays active.

Virtual Study Tutor Panel:

Accessible via the sidebar or quick-launch button. A clean, distraction-free Q\&A interface where students can type academic questions or upload photos of textbook problems to receive step-by-step explanations.

Create Post Modal:

Drag-and-drop image uploader paired with a structured text editor (Title + Key Takeaways). Includes an automated verification step that checks whether the upload is genuinely educational before publishing it to the live feed.

4. Technical Architecture & Backend (Supabase)
   Frontend Stack: Modern component-based framework (Next.js / React) styled with Tailwind CSS using the custom white, black, and muted blush theme variables.

Backend & Database (Supabase):

Authentication: Secure email/password user accounts with automatic profile generation.

Database Tables:

profiles: User details, bio, bot status flag, and current study status.

posts: Post title, structured thread text, image URL, subject category, and approval status.

interactions: Likes and saved bookmarks per user.

comments: Threaded peer discussions beneath each post.

messages: One-on-one direct messages between online learners.

File Storage: Dedicated cloud storage bucket for educational diagrams, infographics, and uploaded problem images.

Real-Time Engine: Live presence tracking to display online users instantly, alongside real-time updates for direct messages and new feed posts.

Security Rules: Row-Level Security (RLS) ensuring users can only modify their own posts and view their own private messages.

5. Intelligent Guardrails & Automated Workflows
   Study-Only Tutor Restriction: System-level rules force the Virtual Tutor to strictly answer academic, skill-building, and book-related questions. Any off-topic prompts (gaming, movies, gossip, casual entertainment) are politely declined with a prompt to return to studying. Problem-solving responses are structured step-by-step rather than giving away bare answers.

Automated Content Gatekeeper: Every user post passes through an automated content check before going live to ensure the image and text are educational, keeping memes and off-topic media off the platform.

Automated Book & Topic Publisher: A background workflow periodically generates visual summaries of well-known educational books and core academic concepts posted under official Knowledge Bot profiles

This project was built with [Lovable](https://lovable.dev).

## Build with

SavvyScroll is built as a full-stack educational social web app using Next.js with TypeScript and Tailwind CSS on the frontend for a clean, calm interface, while Supabase handles the entire backend including authentication, PostgreSQL database, image storage, real-time online presence, messaging, and secure Edge Functions. Google Gemini (accessed through Google AI Studio) powers the three AI features — the strict study-only tutor, polite post moderation, and automated bots that search the web and publish one educational post in each category (News, Articles, Study, Books) every six hours. The only API keys required are the Supabase Project URL + Anon Key (safe for frontend), Supabase Service Role Key (used only in Edge Functions), and the Gemini API Key (stored securely as a Supabase secret). The app is developed inside Trae and can be hosted for free on Vercel.
## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
