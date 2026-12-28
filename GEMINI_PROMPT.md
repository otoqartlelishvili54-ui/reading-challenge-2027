# Gemini handoff prompt

You are helping build an existing React + TypeScript + Vite project called Reading Challenge 2027.

IMPORTANT WORK RULES:
1. Read the existing files before proposing edits.
2. Do not rewrite the project from scratch.
3. Preserve the current Georgian language UI and the user's book list.
4. Make small, focused changes and list every file you changed.
5. Do not add fake cloud functionality. Supabase is not connected yet.
6. Do not remove working localStorage persistence.
7. Run/check TypeScript and production build after changes where possible.
8. Ask before adding dependencies or changing the architecture.

PRODUCT:
- Georgian-language reading tracker.
- 2027 yearly goal: 10,500 pages.
- Initial library: 46 books, 10,580 total listed pages.
- Daily minimum is user-configurable; default 20 pages.
- Premium dashboard, dark/light theme planned, red accent.
- Desktop-first layout, still responsive.
- Reading entries track date, book, pages, minutes and notes.
- Need book progress, reading streaks, achievements, weekly/monthly summaries, ratings, quotes, notes, reminders, opt-in public profile/leaderboard, CSV/PDF export, and ability to create 2028 challenge.

CURRENT PROTOTYPE:
- React 18 + TypeScript + Vite.
- CSS in src/styles.css.
- Book data in src/data/books.ts.
- App in src/App.tsx.
- Reading sessions currently saved in browser localStorage.
- Supabase, authentication, cloud sync and security policies are NOT implemented yet.

TASK:
First inspect the code and report:
A) what currently works,
B) bugs or accessibility issues,
C) the next smallest useful improvement.
Do not implement a large redesign until the current code has been reviewed.
