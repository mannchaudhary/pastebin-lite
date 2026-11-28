# Pastebin-Lite

A small Pastebin-like web app. You create a text paste, get a shareable link, and anyone with the link can view it. A paste can optionally expire after a time-to-live (TTL), after a maximum number of views, or both. Whichever limit is hit first makes the paste unavailable.

Built with **Next.js 15 (App Router) + TypeScript** and **Upstash Redis** for persistence. It is designed to deploy to **Vercel** with no extra setup.

- **Live app:** https://pastebin-lite-sable-rho.vercel.app
- **Health check:** https://pastebin-lite-sable-rho.vercel.app/api/healthz

## Features

- Create a paste from the web UI or `POST /api/pastes`
- Share the link `/p/:id` to view it as a page (HTML, with content escaped so no scripts run)
- Optional TTL (`ttl_seconds`) and view limit (`max_views`)
- Atomic view counting, so concurrent requests never serve a paste past its limit
- Deterministic time for tests (`TEST_MODE=1` + `x-test-now-ms` header)

## Running locally

Requirements: Node.js 18.18 or later and npm.

```bash
npm install
npm run dev          # then open the URL Next.js prints (port 3000 by default)
```

With no Redis credentials, the app falls back to an **in-memory store for local development only**, so you can try it right away. Pastes are lost when the server restarts.

To use real persistence locally, copy `.env.example` to `.env.local` and fill in your Upstash credentials:

```bash
cp .env.example .env.local
# UPSTASH_REDIS_REST_URL=...
# UPSTASH_REDIS_REST_TOKEN=...
```

Production build:

```bash
npm run build
npm start
```

### Smoke tests

`scripts/smoke-test.mjs` runs end-to-end checks that mirror the grader: health, creation, retrieval, view limits, TTL, combined constraints, validation errors, and a concurrency race. Start the server with `TEST_MODE=1`, then run the script:

```bash
# terminal 1
TEST_MODE=1 npm run dev            # PowerShell: $env:TEST_MODE="1"; npm run dev
# terminal 2
npm run test:smoke -- <base-url>   # e.g. the dev server URL or your deployment URL
```

## Persistence layer

**Upstash Redis** (serverless Redis over HTTPS/REST, via `@upstash/redis`).

- Each paste is stored as a Redis hash, `paste:<id>`, with the fields `content`, `created_at`, `expires_at` (ms, optional), `max_views` (optional) and `views`.
- **Viewing is a single Lua script** (`EVAL`) that runs atomically in Redis. It checks that the paste exists, checks that it hasn't expired, checks that it's under its view limit, and then increments `views`. Because Redis runs scripts one at a time, parallel requests can't over-serve a paste, and `remaining_views` never goes negative.
- Keys with a TTL also get a Redis `EXPIRE` of TTL + 24 h. This is only for cleanup. Whether a paste is available is always decided in the script using the request's notion of "now", so `x-test-now-ms` works correctly.
- No migrations or schema are needed. The app starts as soon as the env vars are set.

The credentials are read from `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`, or from `KV_REST_API_URL` / `KV_REST_API_TOKEN`, which the Vercel Marketplace "Upstash for Redis" integration sets automatically.

The in-memory fallback is refused when running on Vercel (`VERCEL` env var present). This avoids silently relying on per-instance memory in a serverless deployment. Instead, `/api/healthz` reports `ok: false`.

## Deploying to Vercel

1. Push this repo to GitHub and import it in Vercel. The framework preset is Next.js, and the defaults work.
2. In the project's **Storage** tab, add **Upstash for Redis** (free tier) and connect it to the project. The env vars are injected automatically. Alternatively, create a database at upstash.com and add `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` yourself.
3. Optional: set `TEST_MODE=1` to let the grader control time with `x-test-now-ms`.
4. Deploy, then check that `https://<your-app>.vercel.app/api/healthz` returns `{"ok":true,...}`.

## API

| Method | Route | Description |
| --- | --- | --- |
| `GET` | `/api/healthz` | `200 {"ok": true, "storage": "..."}`. `ok` reflects whether Redis responds to `PING` (2 s timeout). |
| `POST` | `/api/pastes` | Body `{"content": string, "ttl_seconds"?: int>=1, "max_views"?: int>=1}`. Returns `201 {"id", "url"}`. Invalid input returns `400 {"error", "details"}`. |
| `GET` | `/api/pastes/:id` | `200 {"content", "remaining_views", "expires_at"}`, and counts as one view. A paste that is missing, expired or out of views returns `404 {"error"}`. |
| `GET` | `/p/:id` | An HTML page showing the paste, which also counts as one view. Returns a `404` HTML page if the paste is unavailable. |

Every API response is JSON with `Content-Type: application/json`. That includes unknown `/api/*` routes, which return a JSON 404.

## Design decisions

- **Atomic check-and-increment in Redis (Lua)** instead of read-then-write. This is what makes the concurrency guarantee hold across many serverless instances.
- **HTML views count as views.** Both `/p/:id` and `/api/pastes/:id` consume a view, so a view limit can't be bypassed by opening the page instead of calling the API.
- **Unavailable means 404 in every case.** Missing, expired and exhausted pastes all return the same 404, so the response doesn't reveal whether a paste ever existed.
- **Deterministic time.** When `TEST_MODE=1`, the `x-test-now-ms` header replaces the clock for expiry logic only. This applies both when a paste is created (to compute `expires_at`) and when it is read. Without the header, or without `TEST_MODE`, the real clock is used.
- **Expiry boundary.** A paste is unavailable once `now >= expires_at`.
- **Safe rendering.** `/p/:id` is a route handler that returns HTML it builds itself. Content is HTML-escaped and shown in a `<pre>`, and a strict `Content-Security-Policy` (`default-src 'none'`) blocks every script as defense in depth.
- **No hardcoded hosts.** The share URL is built from `PUBLIC_BASE_URL` if it's set, and otherwise from the request's `Host` / `X-Forwarded-*` headers.
- **Strict validation.** `ttl_seconds` and `max_views` must be JSON integers of at least 1 (`"10"`, `1.5`, `0` and negatives are rejected). `null` or omitted means no limit. Content must be a non-empty string of at most 1,000,000 characters.
- **Stateless server code.** The Redis REST client holds no connection state and is created per request. No mutable module-level state is used in production.

## Project structure

```
app/
  page.tsx                  # create-paste UI (client component)
  layout.tsx, globals.css
  api/healthz/route.ts      # health check
  api/pastes/route.ts       # POST create
  api/pastes/[id]/route.ts  # GET fetch (counts a view)
  api/[...slug]/route.ts    # JSON 404 for unknown API routes
  p/[id]/route.ts           # HTML view (counts a view)
lib/
  store.ts                  # Redis store + Lua script, dev in-memory fallback
  validate.ts, time.ts, ids.ts, http.ts, html.ts
scripts/smoke-test.mjs      # end-to-end checks
```
