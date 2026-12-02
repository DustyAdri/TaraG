# Tara, G!

Group sinking funds and an AI trip budget planner for your barkada. Built with Bun + React. The AI Planner calls Google Gemini from the Bun server (`POST /api/plan`), so the API key never reaches the browser.

## Setup

Install [Bun](https://bun.sh), then:

```bash
bun install
cp .env.example .env   # then put your key in GEMINI_API_KEY (Bun loads .env automatically)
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
  server/               SQLite database, accounts (auth.ts) and funds API (funds.ts)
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

- Accounts, funds, members and contributions are saved in SQLite at `data/tarag.db` (created on first run, ignored by git). Set `TARAG_DB` to use another file, or `:memory:` for a throwaway database. Back up by copying the file.
- Host on something with a persistent disk (a VPS, Railway, Fly.io). Serverless hosts lose the database file.
- "Add contribution" records money already paid; no real payment is made.
- Roles: the Owner and Admins change the target date and quota, edit roles and remove members; the Treasurer can also record contributions for others. The group quota is split evenly between members.
- The planner checks the form before sending (blank destination, zero or negative weeks / people, negative savings or amounts) and the server checks again.
