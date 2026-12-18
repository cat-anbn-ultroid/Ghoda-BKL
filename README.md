# Chess 360° AI

A separate full-stack chess improvement platform built around your own Chess.com archive. It includes a MongoDB-backed game archive, Gemini coach API, and an interactive Three.js 3D puzzle board. Puzzle positions are generated only from your own completed Stockfish mistake records.

## Features

- **Cloud archive:** import the existing 850-game Chess 360° archive into per-user MongoDB records.
- **Legacy analysis migration:** upload a backup from the old browser's `chess360-local` IndexedDB.
- **Mistake-derived puzzles:** create puzzle documents only from the user's own Blunder, Mistake or Inaccuracy moves where the saved Stockfish best move is legal in the saved pre-move FEN.
- **3D board:** perspective board built with Three.js, OrbitControls, click-to-move, legal-move validation and promotion to queen.
- **Gemini coach:** server-side Google Gen AI SDK integration. Gemini explains recorded Stockfish evidence; it does not replace engine analysis.
- **Per-user data:** email/password accounts, bcrypt password hashes and httpOnly signed session cookies.
- **Privacy-aware API:** authenticated archive and puzzle endpoints, rate-limited login and AI routes, Helmet security headers, no browser-side API key.
- **Export:** download your cloud games and engine scans as a JSON backup.

## Stack

- Node.js 22+
- Express 5
- MongoDB + Mongoose
- `chess.js` for legal move validation
- Three.js for the 3D board
- Google `@google/genai` SDK for Gemini
- Vite for frontend development/build

## Publish as a separate GitHub repository

Create a new **private** repository named `Chess360-AI` on GitHub, leave it empty (do not add a README or license), then from this folder run:

```bash
git init
git add .
git commit -m "Build Chess 360 AI platform"
git branch -M main
git remote add origin https://github.com/<your-username>/Chess360-AI.git
git push -u origin main
```

The archive and analysis backup are intentionally not committed into this source repository; they are imported into your own MongoDB account after deployment.

## Local development

```bash
cp .env.example .env
# Fill MONGODB_URI and JWT_SECRET. Add GEMINI_API_KEY for AI coaching.
npm install
npm run dev
```

Open `http://localhost:5173`.

## Production build

```bash
npm install
npm run build
npm start
```

The Express server serves `dist/` and `/api/*` from one origin. Set `NODE_ENV=production` in production so the session cookie is Secure.

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `MONGODB_URI` | Yes | Atlas connection string. Keep secret. |
| `JWT_SECRET` | Yes | Random secret, at least 32 characters. |
| `GEMINI_API_KEY` | For AI | Google AI Studio API key; server only. |
| `GEMINI_MODEL` | No | Defaults to `gemini-3.6-flash`; can be changed without a code edit. |
| `PORT` | No | Defaults to 3000. |
| `CLIENT_ORIGIN` | No | Reserved for a future split-origin deployment; the included deployment serves same-origin. |
| `ALLOW_SIGNUP` | No | Defaults to true. Set false after creating your account. |
| `COOKIE_NAME` | No | Defaults to `chess360_session`. |

## Render deployment

Create a **Web Service** from this repository (not a Static Site):

- Runtime: Node
- Build command: `npm install && npm run build`
- Start command: `npm start`
- Health check path: `/api/health`
- Node version: 22 or newer

Add `MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `NODE_ENV=production`, and `ALLOW_SIGNUP=true` as Render environment variables. After your account is registered, set `ALLOW_SIGNUP=false` and redeploy. Use MongoDB Atlas Network Access rules appropriate for your Render service; do not commit credentials.

## First-time data migration

Follow [`docs/LEGACY-MIGRATION.md`](docs/LEGACY-MIGRATION.md).

1. Sign in and import the 850 original games from the existing public Chess 360° archive.
2. On the old app's original website origin, export `chess360-local` IndexedDB analyses using the documented console snippet.
3. Upload the backup in this app.
4. Build the puzzle bank.

**Important:** the old PGNs contain game moves, not engine evaluations. Without the IndexedDB Stockfish backup (or a future fresh Stockfish scan), no valid mistake-derived puzzle can be generated. This project deliberately does not invent engine mistakes.

## Puzzle correctness rules

The puzzle generator:

- uses only `complete: true` analysis records;
- matches each analysis to its original game ID;
- filters by the user's own colour (`w`/`b`);
- requires one of the saved `Blunder`, `Mistake` or `Inaccuracy` classifications;
- requires `beforeFen`, `bestMove`, and a different played UCI move;
- validates the expected UCI against legal moves from the exact saved FEN;
- requires the FEN side-to-move to match the player's colour;
- deduplicates by user + original game ID + ply.

The current answer checker accepts the saved Stockfish best move, not every engine-equivalent move. This is explicit in the puzzle UI so the scoring limitation is visible.

## API overview

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Service/database and Gemini status |
| POST | `/api/auth/register` | Create account |
| POST | `/api/auth/login` | Sign in |
| POST | `/api/auth/logout` | Clear session cookie |
| GET | `/api/auth/me` | Current account |
| GET | `/api/archive/summary` | Per-user stats |
| GET | `/api/archive/games` | Paginated game archive |
| POST | `/api/archive/import-legacy` | Import original 850-game archive |
| POST | `/api/archive/import-backup` | Import old game + analysis backup |
| POST | `/api/archive/import-analyses` | Import engine scans only |
| GET | `/api/export` | Export games and analyses |
| POST | `/api/puzzles/generate` | Build puzzles from own mistakes |
| GET | `/api/puzzles` | List puzzle bank |
| GET | `/api/puzzles/:id` | Get puzzle position (without answer) |
| POST | `/api/puzzles/:id/attempt` | Submit legal UCI move |
| POST | `/api/puzzles/:id/explain` | Gemini explanation after solve |
| POST | `/api/ai/coach` | Ask Gemini about archive evidence |

## Free-tier notes

This code has no paid AI dependency: it uses the Gemini Developer API through a server-side key. The default model is `gemini-3.6-flash`, which Google currently lists with free-tier input and output pricing. Availability and request quotas still depend on Google's model access and project eligibility; do not assume unlimited access. The AI route also applies an application-level IP request limit. The app remains usable for cloud archive and puzzles when the Gemini key is absent, but AI calls show a clear configuration error.

**Free-tier privacy trade-off:** Google's current pricing page says free-tier content may be used to improve its products. This app sends a limited set of FEN positions, recorded best moves, and aggregated mistake statistics to Gemini—not the full PGN archive or account password. Do not put sensitive personal material into coach prompts. See [Google's Gemini API pricing and data-use terms](https://ai.google.dev/gemini-api/docs/pricing).

MongoDB Atlas Free clusters have finite storage and throughput. The 850-game archive is modest, but large engine backups still use database storage; monitor cluster usage and keep exports as backups.

## Security notes

- Never commit `.env`, API keys, database credentials or session secrets.
- The Gemini API key is read only by the server.
- Passwords are bcrypt-hashed; session cookies are httpOnly and SameSite=Lax.
- Disable public registration after creating your account.
- Use HTTPS in production.
- This is a personal first release; add email verification, password reset, CSRF protection for cross-origin integrations, account recovery and automated backups before opening it to the public.

## Known first-release limitations

- No automatic new Stockfish archive scan is bundled here; import existing scans from the old app. A server-side 850-game depth scan would be a poor fit for free hosting.
- The puzzle validator currently requires the exact stored Stockfish best move; it does not accept all equivalent engine moves.
- Puzzle engine continuation is the saved PV from the original scan and may be shorter than a full forced line.
- The 3D board supports click-to-select/click-to-move rather than drag-and-drop in this release.
- Gemini quota and model availability are controlled by Google, not this app.
