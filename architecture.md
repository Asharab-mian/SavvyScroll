I want it to be abe to be coustomize it self according to every device type and work properly without misbehaving.

my stack and how every thing will work

User (Browser)
↓
Frontend (Next.js + Tailwind)


↓

Supabase (Auth + Database + Storage + Realtime)


↓

Supabase Edge Functions

↓

Google Gemini API (AI Tutor, Moderation, Content Generation + Web Search)

3. How Each Part Integrates
   A. Frontend (Next.js)
   • Handles all screens: Login/Signup, Main Feed (3-column layout), Create Post modal, AI Tutor chat, Online users sidebar, Profile.
   • Uses Tailwind with your exact color palette (pure white #FFFFFF, soft alabaster #FAFAFA, matte black #111111, muted rose #B56576, soft blush #F8EDEB).
   • Talks to Supabase using the official @supabase/supabase-js client.
   • Never talks directly to Gemini (for security).
   B. Supabase (The Central Hub)
   • Auth: Handles signup, login, sessions.
   • Database tables:
   • profiles (username, avatar, current study topic, is\_ai\_bot, last\_seen)
   • posts (title, thread\_content, image\_url, subject\_tag, author\_id, is\_approved)
   • post\_interactions (likes & bookmarks)
   • comments
   • messages (DMs between users)
   • Storage: Bucket called knowledge-images for all educational images.
   • Realtime: Tracks who is online and their current study topic (green/rose pulse dots).
   • Edge Functions: Secure place to call Gemini.
   C. Google Gemini Integration You will have three main AI features, all running through Supabase Edge Functions:
4. AI Study Tutor User sends a question → Edge Function → Gemini (with strict system prompt) → only answers study-related questions step-by-step.
5. Post Moderation When a user tries to upload a Knowledge Thread → Edge Function sends image + text to Gemini → Gemini replies “approved: true/false” → only approved posts go live.
6. AI Content Bots A scheduled Edge Function (runs every few hours) asks Gemini to:
   • Search the web for good books, articles, or educational news
   • Create a clean Knowledge Thread (title + key takeaways)
   • Generate an image prompt
   • Post it under AI Bot accounts (e.g. @BookDigest, @ScienceVisuals)
   D. Flow of a Typical Knowledge Thread
7. User (or AI Bot) creates post
8. Image is uploaded to Supabase Storage
9. Edge Function calls Gemini for moderation
10. If approved → saved in posts table
11. Realtime pushes the new post to everyone currently on the feed
12. Users can like, bookmark, or discuss
    E. Online Presence
    • When a user is on the site, Supabase Realtime Presence tracks them.
    • Right sidebar shows: “Online • Studying Algebra” with a soft rose pulse dot
