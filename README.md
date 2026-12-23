# JobEXE Web

A Next.js dashboard (App Router + React Server Components) for the JobEXE
pipeline, built with **vinext** and deployed to **Cloudflare Workers**.

The API token lives **only on the server**. The browser calls this app's own
route handlers, and they add `Authorization: Bearer <API_TOKEN>` when they talk
to the Render API. The token never ships to the client.

## What it shows

- **Totals** - raw jobs, scored matches, strong matches, open drafts.
- **Matches** - filter by verdict and minimum score, search, draft a job with
  one click, and open the reasoning behind a score.
- **Drafts** - filter by status, search, copy the subject / recipient / full
  cover letter, and download the tailored CV (`.docx`).

## How it works

```
Browser  ->  /api/*  (this Worker, route handlers)  ->  Render API  ->  Google Sheets
                    |  adds the bearer token server-side
```

| Path | Purpose |
|---|---|
| `app/page.tsx` | Server-rendered dashboard shell (stats fetched with a 4s timeout) |
| `components/dashboard.tsx` | The interactive UI (client component) |
| `lib/render.ts` | Server-only fetch helper that attaches the token |
| `app/api/stats`, `matches`, `drafts`, `draft`, `discover`, `rescore`, `cv/[id]` | Thin proxies to Render |
| `app/api/health` | Fast liveness probe used by the dashboard wake-wait loop (503 while Render sleeps) |
| `cloudflare.config.ts` | Worker config: `API_URL` (text var) and `API_TOKEN` (secret) |

## Waking the free Render API

Render's free tier sleeps when idle. When the dashboard loads or you press
Refresh, it first probes `/api/health`; while Render boots the page shows a
live "Waking API... Ns" timer and keeps polling for up to 3 minutes. As soon as
the API answers, data loads automatically. Transient `502/503/504` responses
are also retried in the Worker and browser.

## Local development

1. Copy the example env and fill in your token:

   ```powershell
   Copy-Item .dev.vars.example .dev.vars
   # then edit .dev.vars and paste your API_TOKEN
   ```

2. Run it:

   ```powershell
   npm run dev      # http://localhost:5173
   npm run build    # production build (vinext)
   npm run start    # preview the built Worker
   ```

`.dev.vars` is gitignored and supplies the secret locally.

## Deploy to Cloudflare Workers

You need a Cloudflare account. First deploy, then set the secret.

1. Authenticate once:

   ```powershell
   npx wrangler login
   ```

2. Deploy:

   ```powershell
   npm run deploy
   ```

   That builds and deploys the Worker (`jobexe-web`). The first deploy creates
   `https://jobexe-web.<your-subdomain>.workers.dev`.

3. Set the API token as a Worker secret, either in the dashboard
   (**Workers & Pages -> jobexe-web -> Settings -> Variables and Secrets ->
   Add -> Secret**, name `API_TOKEN`) or with the CLI:

   ```powershell
   npx wrangler secret put API_TOKEN --name jobexe-web
   ```

4. Reload the site. If `/api/stats` was returning a 503 before, it now returns
   your sheet counts.

### CI (optional) - Cloudflare Workers Builds

Connect the GitHub repo and use:

- Build command: `npm run build`
- Deploy command: `npm run deploy`
- Environment: add `CLOUDFLARE_API_TOKEN` (Edit Cloudflare Workers template)

## Privacy

The Worker proxies your data, so anyone who knows the URL and loads the page can
read it. To lock it down, put **Cloudflare Access** (free email OTP) in front of
the Worker: **Cloudflare dashboard -> Zero Trust -> Access -> Applications ->
Add self-hosted application** and protect the `jobexe-web` hostname.

## Notes

- The free Render service sleeps after ~15 minutes idle. The page renders
  immediately and shows a short "waking" delay on the first request.
- Sending stays manual. This app never sends email; it only helps you review and
  copy drafts.
