# Tara, G!

Group sinking funds and an AI trip budget planner for your barkada. Built with Bun + React. The AI Planner calls Google Gemini from the Bun server (`POST /api/plan`), so the API key never reaches the browser.

## Setup

Install [Bun](https://bun.sh), then:

```bash
bun install
cp .env.example .env   # then fill in GEMINI_API_KEY and FIREBASE_SERVICE_ACCOUNT (Bun loads .env automatically)
```

## Run

```bash
bun dev            # development server with hot reload
bun start          # production mode
bun run build      # static bundle in dist/
bun run typecheck  # TypeScript check
```

## Project layout

```
src/
  index.ts              Bun server: serves the app, the accounts/funds API and POST /api/plan
  server/               Firestore setup, accounts (auth.ts) and funds API (funds.ts)
  planRoute.ts          validates the trip and streams the plan as server-sent events
  geminiService.js      Gemini call + server-side math check
  index.html, main.tsx  React entry
  App.tsx               routing (#/dashboard, #/groups, #/funds/<id>, #/calendar, #/planner) and sign-in state
  components/           sidebar, layout, donut, icons
  components/planner/   trip form, live stream panel, results, error card
  pages/                Login, Dashboard, Groups, Funds, Calendar, AI Planner
  lib/                  API clients, shared types, payment schedule, validation, formatting
  styles/               theme tokens (default / light / dark) and page styles
tests/                  edge-case request bodies (TC-01 … TC-06)
```

## Notes

- Accounts, funds, members and contributions are stored in Firebase Cloud Firestore through the Admin SDK on the Bun server (`src/server/db.ts` lists the collections). Create a Firebase project, enable Firestore (Native mode), then generate a service-account key and point `FIREBASE_SERVICE_ACCOUNT` at the JSON file (or paste the JSON). The browser never talks to Firestore; keep Firestore's security rules locked down (`allow read, write: if false;`) since only the server's Admin SDK needs access. For local testing against the Firestore emulator, set `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`.
- The old SQLite file `data/tarag.db` is no longer used and its data is not migrated.
- Ids are now Firestore strings instead of numbers.
- "Add contribution" records money already paid; no real payment is made.
- Roles: the Owner and Admins change the target date and quota, edit roles and remove members; the Treasurer can also record contributions for others. The group quota is split evenly between members.
- The planner checks the form before sending (blank destination, zero or negative weeks / people, negative savings or amounts) and the server checks again.
